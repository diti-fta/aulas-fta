"use server";

import { avisarCambio } from "@/lib/cache";
import { esSuperposicion, sql, transaccion, type Consulta } from "@/lib/db";
import { ensureSchema } from "@/lib/schema";
import { exigir, exigirUsuario } from "@/lib/auth";
import { puedeArea, puedeAulasYFeriados, type Usuario } from "@/lib/permisos";
import { registrar } from "@/lib/registro";
import { feriadosEntre, listarAulas, listarMaterias, mesasDeTurno, ocurrenciasEntre } from "@/lib/datos";
import { esFecha, fechaCorta, hoy } from "@/lib/fechas";
import { Aviso, entero, mensajeDeError, texto } from "@/lib/formularios";
import { conAtencion, ejecutar } from "@/lib/ejecutar";
import { borrarEventoSuelto } from "@/lib/google";
import { cuantasMesas, filasDeMesas, ordinal, revisarMesas, type MesaRevisada } from "@/lib/mesas";
import { listarTurnos, publicacionesDe, ultimaFecha, type Turno } from "@/lib/turnos";
import { ErrorPlanilla, leerXlsx } from "@/lib/xlsx";
import { MAX_ARCHIVO } from "@/lib/limites";

/** El turno y la carrera de un formulario, si existen y la cuenta puede tocarla. */
async function leerDestino(fd: FormData, u: Usuario): Promise<{ turno: Turno; area: { id: number; nombre: string } }> {
  const turnoId = entero(fd, "turno_id");
  const turno = (await listarTurnos()).find((t) => t.id === turnoId);
  if (!turno) throw new Aviso("Ese turno de examen ya no existe.");
  const [area] = (await sql`
    SELECT id, nombre FROM areas WHERE id = ${entero(fd, "area_id")} AND tipo = 'carrera'
  `) as { id: number; nombre: string }[];
  if (!area) throw new Aviso("Elegí la carrera.");
  exigir(puedeArea(u, area.id), `Las mesas de ${area.nombre} las maneja quien tiene a cargo esa carrera.`);
  return { turno, area };
}

/* ====================================================================== */
/* Publicar                                                                */
/* ====================================================================== */

export async function publicarMesas(fd: FormData): Promise<void> {
  await ejecutar(fd, "/mesas", async (u) => {
    const { turno, area } = await leerDestino(fd, u);
    if (turno.especial) throw new Aviso("Las mesas de un turno especial no se publican.");
    const mesas = await mesasDeTurno(turno.id, area.id);
    if (mesas.length === 0) throw new Aviso("Todavía no hay mesas cargadas para publicar.");
    await sql`
      INSERT INTO turno_areas (turno_id, area_id, publicado_at) VALUES (${turno.id}, ${area.id}, NOW())
      ON CONFLICT (turno_id, area_id) DO UPDATE SET publicado_at = NOW()
    `;
    await registrar(u, {
      accion: "publicar",
      objeto: "examen",
      objetoId: turno.id,
      areaId: area.id,
      detalle: `Publicó ${cuantasMesas(mesas.length)} de ${area.nombre} del turno «${turno.nombre}».`,
    });
    return `Listo: los estudiantes ya ven ${cuantasMesas(mesas.length)}. Lo que se cambie desde ahora se actualiza en el momento.`;
  });
}

export async function ocultarMesas(fd: FormData): Promise<void> {
  await ejecutar(fd, "/mesas", async (u) => {
    const { turno, area } = await leerDestino(fd, u);
    await sql`UPDATE turno_areas SET publicado_at = NULL WHERE turno_id = ${turno.id} AND area_id = ${area.id}`;
    await registrar(u, {
      accion: "ocultar",
      objeto: "examen",
      objetoId: turno.id,
      areaId: area.id,
      detalle: `Dejó de publicar las mesas de ${area.nombre} del turno «${turno.nombre}».`,
    });
    return "Los estudiantes ya no ven las mesas. Las aulas siguen reservadas.";
  });
}

const MAX_NOTAS = 6000;

export async function guardarNotas(fd: FormData): Promise<void> {
  await ejecutar(fd, "/mesas", async (u) => {
    const { turno, area } = await leerDestino(fd, u);
    const notas = texto(fd, "notas")?.replace(/\r\n?/g, "\n") ?? null;
    if (notas && notas.length > MAX_NOTAS) throw new Aviso(`La información no puede pasar de ${MAX_NOTAS} caracteres.`);
    await sql`
      INSERT INTO turno_areas (turno_id, area_id, notas) VALUES (${turno.id}, ${area.id}, ${notas})
      ON CONFLICT (turno_id, area_id) DO UPDATE SET notas = EXCLUDED.notas
    `;
    await registrar(u, {
      accion: "modificar",
      objeto: "examen",
      objetoId: turno.id,
      areaId: area.id,
      detalle: `${notas ? "Cambió" : "Borró"} la información para estudiantes de ${area.nombre}, turno «${turno.nombre}».`,
    });
    return "Se guardó la información para estudiantes.";
  });
}

/* ====================================================================== */
/* Cargar desde Excel                                                      */
/* ====================================================================== */

export type ResultadoCarga = {
  /** «revision»: qué se cargaría, sin tocar nada todavía. */
  paso: "revision" | "cargada" | "error";
  mensaje: string;
  /** Qué archivo se revisó, para no cargar otro sin haberlo mirado. */
  archivo: string;
  filas: MesaRevisada[];
  sinCompletar: number;
} | null;

/**
 * Revisa el Excel y, con «paso = cargar», carga las mesas que están bien. El
 * archivo se vuelve a leer y a revisar en los dos pasos: lo que se carga no
 * depende de lo que haya quedado en la pantalla.
 *
 * Las que ya están cargadas se saltean, así que se puede corregir el Excel y
 * volver a subirlo entero.
 */
export async function importarMesas(_prev: ResultadoCarga, fd: FormData): Promise<ResultadoCarga> {
  const clave = texto(fd, "clave_archivo") ?? "";
  const fallo = (mensaje: string): ResultadoCarga => ({ paso: "error", mensaje, archivo: clave, filas: [], sinCompletar: 0 });
  try {
    const u = await exigirUsuario();
    await ensureSchema();
    const { turno, area } = await leerDestino(fd, u);

    const archivo = fd.get("archivo");
    if (!(archivo instanceof File) || archivo.size === 0) return fallo("Elegí el archivo de Excel.");
    if (archivo.size > MAX_ARCHIVO) return fallo("El archivo es demasiado grande para ser una lista de mesas.");
    const leido = filasDeMesas(leerXlsx(Buffer.from(await archivo.arrayBuffer())));
    if (!leido) return fallo("No se encontraron los títulos «Materia» y «Fecha». Usá el modelo de Excel que se descarga acá.");
    if (leido.filas.length === 0) return fallo("El Excel no tiene ninguna mesa con fecha, hora o aula.");

    const [materias, aulas, feriados, usos, mesas] = await Promise.all([
      listarMaterias(true),
      listarAulas(true),
      feriadosEntre(turno.llamados[0].mesas_desde, ultimaFecha(turno)),
      ocurrenciasEntre({ desde: turno.llamados[0].mesas_desde, hasta: ultimaFecha(turno), soloActivas: true }),
      mesasDeTurno(turno.id),
    ]);
    const filas = revisarMesas(leido.filas, {
      turno,
      areaId: area.id,
      hoy: hoy(),
      materias: materias.filter((m) => m.area_id === area.id),
      aulas,
      feriados,
      usos,
      mesas,
    });
    const nuevas = filas.filter((f) => f.estado === "nueva");
    const resultado = { archivo: clave, filas, sinCompletar: leido.sinCompletar };
    if (fd.get("paso") !== "cargar") return { ...resultado, paso: "revision", mensaje: "" };
    if (nuevas.length === 0) return { ...resultado, paso: "error", mensaje: "No quedó ninguna mesa nueva para cargar." };

    const cargadas = await sql(
      `WITH nuevas AS (
         INSERT INTO asignaciones
           (tipo, area_id, materia_id, actividad, comision, docente, acompanantes, observaciones,
            aula_id, fecha_inicio, fecha_fin, hora_inicio, hora_fin, examen, llamado_id)
         SELECT 'especifica', $2::int, m.materia_id, m.actividad, m.comision, m.docente, m.acompanantes,
                m.observaciones, m.aula_id, m.fecha, m.fecha, m.hora_inicio, m.hora_fin, TRUE, m.llamado_id
           FROM jsonb_to_recordset($1::jsonb)
                AS m(materia_id int, actividad text, comision text, docente text, acompanantes text,
                     observaciones text, aula_id int, fecha date, hora_inicio time, hora_fin time, llamado_id int)
          -- Por si llegan dos pedidos iguales casi a la vez.
          WHERE NOT EXISTS (
            SELECT 1 FROM asignaciones a
             WHERE a.area_id = $2::int AND a.llamado_id = m.llamado_id
               AND a.materia_id IS NOT DISTINCT FROM m.materia_id
               AND a.actividad IS NOT DISTINCT FROM m.actividad
               AND a.comision IS NOT DISTINCT FROM m.comision)
         RETURNING id, fecha_inicio, aula_id, hora_inicio, hora_fin
       )
       INSERT INTO ocurrencias (asignacion_id, fecha, aula_id, hora_inicio, hora_fin, examen)
       SELECT id, fecha_inicio, aula_id, hora_inicio, hora_fin, TRUE FROM nuevas
       RETURNING id`,
      [
        JSON.stringify(
          nuevas.map((n) => ({
            materia_id: n.materiaId, actividad: n.actividad, comision: n.comision, docente: n.presidente,
            acompanantes: n.acompanantes, observaciones: n.observaciones, aula_id: n.aulaId, fecha: n.fecha,
            hora_inicio: n.inicio, hora_fin: n.fin, llamado_id: n.llamadoId,
          }))
        ),
        area.id,
      ]
    );
    // El año de una mesa es el de su materia: si en el catálogo falta, lo da el Excel.
    const sinAnio = new Set(materias.filter((m) => m.anio === null).map((m) => m.id));
    const anios = new Map(
      nuevas.flatMap((n) => (n.materiaId && n.anio && sinAnio.has(n.materiaId) ? [[n.materiaId, n.anio] as const] : []))
    );
    if (anios.size > 0) {
      await sql(
        `UPDATE materias m SET anio = v.anio
           FROM jsonb_to_recordset($1::jsonb) AS v(id int, anio int)
          WHERE m.id = v.id AND m.area_id = $2::int AND m.anio IS NULL`,
        [JSON.stringify([...anios].map(([id, anio]) => ({ id, anio }))), area.id]
      );
    }
    const completadas =
      anios.size === 0 ? "" : anios.size === 1 ? " Se completó el año de 1 materia que no lo tenía." : ` Se completó el año de ${anios.size} materias que no lo tenían.`;
    await registrar(u, {
      accion: "cargar",
      objeto: "examen",
      objetoId: turno.id,
      areaId: area.id,
      detalle: `Cargó ${cuantasMesas(cargadas.length)} de ${area.nombre} desde un Excel, turno «${turno.nombre}».${completadas}`,
    });
    avisarCambio();

    const quedaron = filas.filter((f) => f.estado === "error").length;
    const publicado = (await publicacionesDe(turno.id)).get(area.id)?.publicado_ms;
    return {
      ...resultado,
      paso: "cargada",
      // Las que se cargaron ya están en la lista: quedan a la vista las que no.
      filas: filas.filter((f) => f.estado === "error"),
      mensaje: [
        cargadas.length === 1
          ? "Listo: se cargó 1 mesa y su aula quedó reservada."
          : `Listo: se cargaron ${cargadas.length} mesas y sus aulas quedaron reservadas.`,
        quedaron > 0 ? `${quedaron} no se ${quedaron === 1 ? "cargó: corregila" : "cargaron: corregilas"} en el Excel y volvé a subirlo entero, que las demás no se repiten.` : null,
        turno.especial
          ? null
          : publicado
            ? "Como la carrera ya había publicado este turno, los estudiantes ya las ven."
            : "Los estudiantes las van a ver cuando las publiques.",
      ]
        .filter(Boolean)
        .join(" "),
    };
  } catch (error) {
    if (error instanceof ErrorPlanilla) {
      return fallo("Ese archivo no es un Excel (.xlsx). Si lo tenés en otro formato o en Google Sheets, guardalo o descargalo como .xlsx.");
    }
    if (esSuperposicion(error)) return fallo("Alguien ocupó una de esas aulas mientras cargabas. No se cargó nada: volvé a revisar el archivo.");
    return fallo(mensajeDeError(error));
  }
}

/** Para deshacer una carga equivocada. Solo lo que no se publicó y todavía no pasó. */
export async function borrarMesas(fd: FormData): Promise<void> {
  await ejecutar(fd, "/mesas", async (u) => {
    const { turno, area } = await leerDestino(fd, u);
    if (fd.get("confirmar") !== "si") throw new Aviso("Para borrar, marcá la casilla de confirmación.");
    if ((await publicacionesDe(turno.id)).get(area.id)?.publicado_ms) {
      throw new Aviso("Las mesas están publicadas. Primero dejá de publicarlas.");
    }
    const borradas = (await sql`
      DELETE FROM asignaciones
       WHERE area_id = ${area.id} AND examen AND fecha_inicio >= ${hoy()}::date
         AND llamado_id IN (SELECT id FROM llamados WHERE turno_id = ${turno.id})
      RETURNING google_calendario, google_evento_id
    `) as { google_calendario: string | null; google_evento_id: string | null }[];
    if (borradas.length === 0) throw new Aviso("No hay mesas para borrar.");
    await registrar(u, {
      accion: "eliminar",
      objeto: "examen",
      objetoId: turno.id,
      areaId: area.id,
      detalle: `Eliminó ${cuantasMesas(borradas.length)} de ${area.nombre} del turno «${turno.nombre}».`,
    });
    const avisos: (string | null)[] = [];
    for (const b of borradas) {
      if (b.google_calendario && b.google_evento_id) {
        avisos.push(await borrarEventoSuelto({ calendario: b.google_calendario, eventoId: b.google_evento_id }));
      }
    }
    return conAtencion(`Listo: ${cuantasMesas(borradas.length)} menos, con las aulas libres.`, ...new Set(avisos));
  });
}

/* ====================================================================== */
/* Turnos y llamados                                                       */
/* ====================================================================== */

const SIN_PERMISO_TURNOS = "Los turnos de examen los carga la Secretaría Académica o la administración total.";

type LlamadoPedido = { numero: number; insDesde: string | null; insHasta: string | null; desde: string; hasta: string };

async function leerTurno(fd: FormData, propio: number | null) {
  const nombre = texto(fd, "nombre");
  if (!nombre) throw new Aviso("Falta el nombre del turno.");
  const especial = fd.get("especial") === "on";

  const llamados: LlamadoPedido[] = [];
  for (const numero of [1, 2]) {
    const campo = (c: string) => texto(fd, `${c}_${numero}`);
    const [insDesde, insHasta, desde, hasta] = ["ins_desde", "ins_hasta", "mesas_desde", "mesas_hasta"].map(campo);
    if (numero > 1 && !insDesde && !insHasta && !desde && !hasta) continue;
    const cual = `${ordinal(numero)} llamado`;
    if (!esFecha(desde) || !esFecha(hasta)) throw new Aviso(`Faltan las fechas de las mesas del ${cual}.`);
    if (hasta < desde) throw new Aviso(`En el ${cual}, las mesas terminan antes de empezar.`);
    if (especial ? Boolean(insDesde) !== Boolean(insHasta) : !insDesde || !insHasta) {
      throw new Aviso(`Faltan las fechas de inscripción del ${cual}.`);
    }
    if (insDesde && insHasta && (!esFecha(insDesde) || !esFecha(insHasta) || insHasta < insDesde)) {
      throw new Aviso(`En el ${cual}, la inscripción termina antes de empezar.`);
    }
    if (insDesde && insDesde > hasta) throw new Aviso(`En el ${cual}, la inscripción empieza después de las mesas.`);
    llamados.push({ numero, insDesde, insHasta, desde, hasta });
  }

  // Cada fecha es de un solo llamado, también entre turnos distintos.
  const pisan = (a: { desde: string; hasta: string }, b: { desde: string; hasta: string }) => a.desde <= b.hasta && b.desde <= a.hasta;
  if (llamados.length === 2 && (pisan(llamados[0], llamados[1]) || llamados[1].desde < llamados[0].desde)) {
    throw new Aviso("El segundo llamado tiene que empezar después de que termine el primero.");
  }
  for (const otro of await listarTurnos()) {
    if (otro.id === propio) continue;
    for (const l of otro.llamados) {
      if (llamados.some((n) => pisan(n, { desde: l.mesas_desde, hasta: l.mesas_hasta }))) {
        throw new Aviso(`Esas fechas se superponen con las de «${otro.nombre}» (${fechaCorta(l.mesas_desde)} al ${fechaCorta(l.mesas_hasta)}).`);
      }
    }
  }
  return { nombre, especial, llamados };
}

/** Deja los llamados como se pidieron y acomoda los exámenes ya cargados en esas fechas. */
function consultasDeLlamados(nombre: string, llamados: LlamadoPedido[]): Consulta[] {
  return [
    {
      text: `DELETE FROM llamados WHERE turno_id = (SELECT id FROM turnos WHERE nombre = $1) AND numero > $2::int`,
      params: [nombre, llamados.length],
    },
    ...llamados.map((l) => ({
      text: `INSERT INTO llamados (turno_id, numero, inscripcion_desde, inscripcion_hasta, mesas_desde, mesas_hasta)
             SELECT id, $2::int, $3::date, $4::date, $5::date, $6::date FROM turnos WHERE nombre = $1
             ON CONFLICT (turno_id, numero) DO UPDATE
                SET inscripcion_desde = EXCLUDED.inscripcion_desde, inscripcion_hasta = EXCLUDED.inscripcion_hasta,
                    mesas_desde = EXCLUDED.mesas_desde, mesas_hasta = EXCLUDED.mesas_hasta`,
      params: [nombre, l.numero, l.insDesde, l.insHasta, l.desde, l.hasta],
    })),
    {
      text: `UPDATE asignaciones a SET llamado_id = l.id
               FROM llamados l, areas ar
              WHERE l.turno_id = (SELECT id FROM turnos WHERE nombre = $1)
                AND a.examen AND ar.id = a.area_id AND ar.tipo = 'carrera'
                AND a.fecha_inicio BETWEEN l.mesas_desde AND l.mesas_hasta
                AND a.llamado_id IS DISTINCT FROM l.id
             RETURNING a.id`,
      params: [nombre],
    },
  ];
}

const sumadas = (filas: unknown[]) =>
  filas.length > 0 ? ` ${filas.length === 1 ? "Se sumó 1 examen que ya estaba cargado" : `Se sumaron ${filas.length} exámenes que ya estaban cargados`} en esas fechas.` : "";

export async function crearTurno(fd: FormData): Promise<void> {
  await ejecutar(fd, "/admin/turnos", async (u) => {
    exigir(puedeAulasYFeriados(u), SIN_PERMISO_TURNOS);
    const t = await leerTurno(fd, null);
    const resultados = await transaccion([
      { text: "INSERT INTO turnos (nombre, especial) VALUES ($1, $2::boolean) RETURNING id", params: [t.nombre, t.especial] },
      ...consultasDeLlamados(t.nombre, t.llamados),
    ]);
    await registrar(u, {
      accion: "crear",
      objeto: "examen",
      objetoId: Number(resultados[0][0].id),
      detalle: `Agregó el turno de examen «${t.nombre}»${t.especial ? " (especial)" : ""}, con ${t.llamados.length} llamado(s).`,
    });
    return `Se agregó «${t.nombre}».${sumadas(resultados[resultados.length - 1])}`;
  });
}

export async function actualizarTurno(fd: FormData): Promise<void> {
  await ejecutar(fd, "/admin/turnos", async (u) => {
    exigir(puedeAulasYFeriados(u), SIN_PERMISO_TURNOS);
    const id = entero(fd, "id");
    const antes = (await listarTurnos()).find((t) => t.id === id);
    if (!antes) throw new Aviso("Ese turno ya no existe.");
    const t = await leerTurno(fd, antes.id);
    if (t.llamados.length < antes.llamados.length) {
      const sobra = antes.llamados[antes.llamados.length - 1];
      const [{ n }] = (await sql`SELECT COUNT(*)::int AS n FROM asignaciones WHERE llamado_id = ${sobra.id}`) as { n: number }[];
      if (n > 0) throw new Aviso(`El ${ordinal(sobra.numero)} llamado tiene ${cuantasMesas(n)}: no se puede quitar.`);
    }
    const resultados = await transaccion([
      { text: "UPDATE turnos SET nombre = $2, especial = $3::boolean WHERE id = $1::int", params: [antes.id, t.nombre, t.especial] },
      ...consultasDeLlamados(t.nombre, t.llamados),
    ]);
    await registrar(u, {
      accion: "modificar",
      objeto: "examen",
      objetoId: antes.id,
      detalle: `Modificó el turno de examen «${antes.nombre}»${antes.nombre !== t.nombre ? ` (ahora «${t.nombre}»)` : ""}: ${t.llamados
        .map((l) => `${ordinal(l.numero)} llamado, mesas del ${fechaCorta(l.desde)} al ${fechaCorta(l.hasta)}`)
        .join("; ")}.`,
    });
    return `Se guardó «${t.nombre}».${sumadas(resultados[resultados.length - 1])}`;
  });
}

export async function eliminarTurno(fd: FormData): Promise<void> {
  await ejecutar(fd, "/admin/turnos", async (u) => {
    exigir(puedeAulasYFeriados(u), SIN_PERMISO_TURNOS);
    const id = entero(fd, "id");
    const turno = (await listarTurnos()).find((t) => t.id === id);
    if (!turno) throw new Aviso("Ese turno ya no existe.");
    if (turno.mesas > 0) throw new Aviso(`«${turno.nombre}» tiene ${cuantasMesas(turno.mesas)}: no se puede borrar.`);
    await sql`DELETE FROM turnos WHERE id = ${turno.id}`;
    await registrar(u, {
      accion: "eliminar",
      objeto: "examen",
      objetoId: turno.id,
      detalle: `Eliminó el turno de examen «${turno.nombre}».`,
    });
    return `Se borró «${turno.nombre}».`;
  });
}
