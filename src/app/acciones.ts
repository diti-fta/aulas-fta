"use server";

import { avisarCambio, avisarSiFallo } from "@/lib/cache";
import { redirect } from "next/navigation";
import { sql, transaccion, esSuperposicion, type Consulta } from "@/lib/db";
import { ensureSchema } from "@/lib/schema";
import { cerrarSesion, esEmail, exigir, exigirUsuario, iniciarSesion, normalizarEmail } from "@/lib/auth";
import { puedeArea, puedeCuentas, type Usuario } from "@/lib/permisos";
import { registrar } from "@/lib/registro";
import { feriadosEntre, titulo } from "@/lib/datos";
import {
  DIAS_PLURAL,
  diaSemana,
  esFecha,
  fechaConDia,
  fechaCorta,
  fechaLarga,
  fechasDelDia,
  hoy,
  sumarDias,
} from "@/lib/fechas";
import {
  avisoDeCompartida,
  buscarChoques,
  describirChoque,
  examenRepetido,
  problemaDeHorario,
  repartirChoques,
  type Choque,
  type Franja,
} from "@/lib/reglas";
import { Aviso, entero, mensajeDeError, rutaSegura, texto } from "@/lib/formularios";
import { conAtencion, ejecutar } from "@/lib/ejecutar";
import { avisoSinPublicar, llamadoEn } from "@/lib/turnos";
import { MAX_INVITADOS, borrarEventoSuelto, eventoDe, leerInvitados, sincronizar } from "@/lib/google";

/* ====================================================================== */
/* Sesión                                                                  */
/* ====================================================================== */

export type ResultadoIngreso = { error: string } | null;

export async function ingresar(_prev: ResultadoIngreso, fd: FormData): Promise<ResultadoIngreso> {
  const clave = typeof fd.get("clave") === "string" ? (fd.get("clave") as string) : "";
  const siguiente = rutaSegura(fd.get("siguiente"), "/asignar");

  const resultado = await iniciarSesion(fd.get("email"), clave, fd.get("embebida") === "1");
  if (resultado) return resultado;
  redirect(siguiente);
}

export async function salir(): Promise<void> {
  await cerrarSesion();
  redirect("/agenda");
}

export type ResultadoPedidoClave = { ok: true; email: string } | { ok: false; mensaje: string } | null;

/**
 * «¿Olvidaste tu contraseña?». Mientras la app no pueda mandar correos, el
 * pedido queda anotado en la cuenta y les aparece a las cuentas totales en
 * Usuarios, que le pasan a la persona una provisoria por otro medio.
 *
 * La respuesta es la misma haya cuenta o no, para no revelar qué correos
 * están registrados. Solo marca cuentas que ya existen: no crea nada, y
 * pedirlo varias veces no suma pedidos (queda la fecha del primero).
 */
export async function pedirClaveNueva(_prev: ResultadoPedidoClave, fd: FormData): Promise<ResultadoPedidoClave> {
  const email = normalizarEmail(fd.get("email"));
  if (!email) return { ok: false, mensaje: "Escribí tu correo." };
  if (!esEmail(email)) return { ok: false, mensaje: "El correo no parece válido." };
  try {
    await ensureSchema();
    await sql`
      UPDATE usuarios SET pidio_clave_at = COALESCE(pidio_clave_at, NOW())
       WHERE email = ${email} AND activo
    `;
  } catch (error) {
    console.error("No se pudo anotar el pedido de contraseña", error);
    return { ok: false, mensaje: "No se pudo enviar el pedido. Probá de nuevo en un rato." };
  }
  return { ok: true, email };
}

/* ====================================================================== */
/* Permisos sobre clases                                                   */
/* ====================================================================== */

function sinPermisoSobre(area: string): string {
  return `Esta clase es de ${area}, que no está entre tus carreras o áreas. Solo la puede cambiar quien la tiene a cargo.`;
}

/** Cómo se nombra una asignación en el registro: «Bebidas» (com. A). */
function nombreParaRegistro(x: {
  materia: string | null;
  actividad: string | null;
  comision?: string | null;
  examen?: boolean;
}) {
  return `«${titulo(x)}»${x.comision ? ` (com. ${x.comision})` : ""}`;
}

/* ====================================================================== */
/* Crear asignaciones                                                      */
/* ====================================================================== */

export type ResultadoAsignar = {
  ok: boolean;
  mensaje: string;
  /** Se guardó, pero algo de Google Calendar falló. */
  atencion?: string;
  /** Es un examen y quedó en la misma aula que otros a esa hora: con cuáles. */
  comparte?: string;
  detalles?: string[];
  creadas?: { id: number; etiqueta: string }[];
  envio: number;
} | null;

/**
 * Lo descriptivo de una asignación, validado. Lo comparten crear y editar.
 * También controla que la cuenta pueda cargar clases de esa carrera o área.
 */
async function leerDescripcion(fd: FormData, u: Usuario) {
  const areaId = entero(fd, "area_id");
  const materiaId = entero(fd, "materia_id");
  const actividad = texto(fd, "actividad");

  if (!areaId) throw new Aviso("Elegí la carrera o el área.");
  const [area] = (await sql`SELECT nombre, tipo, activa FROM areas WHERE id = ${areaId}`) as {
    nombre: string;
    tipo: "carrera" | "secretaria";
    activa: boolean;
  }[];
  if (!area) throw new Aviso("Esa carrera o área no existe.");
  exigir(
    puedeArea(u, areaId),
    `No podés cargar clases de ${area.nombre}: no está entre tus carreras o áreas.`
  );

  let materia: string | null = null;
  if (materiaId) {
    const [fila] = (await sql`
      SELECT area_id, nombre FROM materias WHERE id = ${materiaId}
    `) as { area_id: number; nombre: string }[];
    if (!fila || fila.area_id !== areaId) {
      throw new Aviso("La materia elegida no es de esa carrera.");
    }
    materia = fila.nombre;
  } else if (!actividad) {
    throw new Aviso("Elegí una materia o escribí qué actividad es.");
  }

  return {
    areaId,
    area: area.nombre,
    areaTipo: area.tipo,
    materiaId,
    materia,
    actividad,
    comision: texto(fd, "comision"),
    docente: texto(fd, "docente"),
    // Solo lo tienen los exámenes. Sin el campo en el formulario, no se toca.
    acompanantes: fd.has("acompanantes") ? texto(fd, "acompanantes") : undefined,
    observaciones: texto(fd, "observaciones"),
    // Los formularios mandan «publica_enviada» junto a la casilla, porque una
    // casilla sin marcar no viaja. Sin esa marca queda NULL: lo del área.
    publica: fd.has("publica_enviada") ? fd.get("publica") === "1" : null,
  };
}

/**
 * «Crear evento en el calendario de la facultad» e «Invitados». Viajan con la
 * marca «calendario_enviado», como la casilla de visible: sin ella, el
 * formulario no los tenía y no se tocan. Solo para reservas de una fecha.
 */
function leerCalendario(fd: FormData, tipo: "especifica" | "recurrente") {
  if (!fd.has("calendario_enviado")) return null;
  const pedido = fd.get("en_calendario") === "1";
  const leidos = leerInvitados(texto(fd, "invitados"));
  if ("invalido" in leidos) throw new Aviso(`«${leidos.invalido}» no parece un correo. Separá los invitados con comas.`);
  if (leidos.correos.length > MAX_INVITADOS) throw new Aviso(`Como máximo ${MAX_INVITADOS} invitados.`);
  return {
    enCalendario: pedido && tipo === "especifica",
    invitados: leidos.correos.length > 0 ? leidos.correos.join(", ") : null,
  };
}

async function leerAula(fd: FormData): Promise<{ id: number; nombre: string }> {
  const aulaId = entero(fd, "aula_id");
  if (!aulaId) throw new Aviso("Elegí el aula.");
  const [aula] = (await sql`
    SELECT id, nombre, activa FROM aulas WHERE id = ${aulaId}
  `) as { id: number; nombre: string; activa: boolean }[];
  if (!aula) throw new Aviso("Esa aula no existe.");
  if (!aula.activa) throw new Aviso(`${aula.nombre} está desactivada y no se puede asignar.`);
  return aula;
}

function leerHorario(fd: FormData, examen: boolean): { inicio: string; fin: string } {
  const inicio = texto(fd, "hora_inicio");
  const fin = texto(fd, "hora_fin");
  const problema = problemaDeHorario(inicio, fin, examen);
  if (problema) throw new Aviso(problema);
  return { inicio: inicio!, fin: fin! };
}

/**
 * «Examen final». Solo para reservas de una fecha. Si el formulario no traía
 * la casilla, queda como estaba.
 */
function leerExamen(fd: FormData, tipo: "especifica" | "recurrente", actual = false): boolean {
  if (tipo !== "especifica") return false;
  return fd.has("examen_enviado") ? fd.get("examen") === "1" : actual;
}

function avisoDeChoques(cantidadFechas: number, choques: Choque[]) {
  const fechas = new Set(choques.map((c) => c.fecha)).size;
  const lineas = choques.slice(0, 15).map(describirChoque);
  if (choques.length > 15) lineas.push(`…y ${choques.length - 15} choques más.`);
  const mensaje =
    cantidadFechas === 1
      ? "El aula ya está ocupada en ese horario. No se cargó nada."
      : `El aula ya está ocupada en ${fechas} de las ${cantidadFechas} fechas pedidas. No se cargó nada: elegí otra aula u otro horario.`;
  return { mensaje, detalles: lineas };
}

export async function crearAsignacion(
  _prev: ResultadoAsignar,
  fd: FormData
): Promise<ResultadoAsignar> {
  const envio = Date.now();
  try {
    const u = await exigirUsuario();
    await ensureSchema();

    const tipo = fd.get("tipo") === "recurrente" ? "recurrente" : "especifica";
    const d = { ...(await leerDescripcion(fd, u)), examen: leerExamen(fd, tipo) };
    const cal = leerCalendario(fd, tipo) ?? { enCalendario: false, invitados: null };
    const aula = await leerAula(fd);
    const horario = leerHorario(fd, d.examen);
    const hoyStr = hoy();

    type Plan = { dia: number | null; desde: string; hasta: string; fechas: string[] };
    const planes: Plan[] = [];
    const salteadas: string[] = [];

    if (tipo === "especifica") {
      const fecha = texto(fd, "fecha");
      if (!esFecha(fecha)) throw new Aviso("Falta la fecha.");
      if (fecha < hoyStr) throw new Aviso("No se puede asignar en una fecha que ya pasó.");
      if (diaSemana(fecha) === 7) throw new Aviso("Los domingos no se asignan aulas.");
      const feriado = (await feriadosEntre(fecha, fecha)).get(fecha);
      if (feriado) throw new Aviso(`El ${fechaLarga(fecha)} es feriado (${feriado}).`);
      planes.push({ dia: null, desde: fecha, hasta: fecha, fechas: [fecha] });
    } else {
      const desdePedido = texto(fd, "desde");
      const hasta = texto(fd, "hasta");
      if (!esFecha(desdePedido) || !esFecha(hasta)) throw new Aviso("Faltan las fechas de inicio y fin de la serie.");
      if (hasta < desdePedido) throw new Aviso("La fecha de fin es anterior a la de inicio.");
      if (hasta < hoyStr) throw new Aviso("La serie termina antes de hoy: no hay fechas para cargar.");
      if (hasta > sumarDias(desdePedido, 400)) throw new Aviso("La serie no puede durar más de un año.");
      // Si el cuatrimestre ya empezó, se carga desde hoy: el pasado no se asigna.
      const desde = desdePedido < hoyStr ? hoyStr : desdePedido;

      const dias = [...new Set(fd.getAll("dias").map(Number))]
        .filter((n) => Number.isInteger(n) && n >= 1 && n <= 6)
        .sort();
      if (dias.length === 0) throw new Aviso("Marcá al menos un día de la semana.");

      const feriados = await feriadosEntre(desde, hasta);
      for (const dia of dias) {
        const fechas: string[] = [];
        for (const f of fechasDelDia(desde, hasta, dia)) {
          if (feriados.has(f)) salteadas.push(`${fechaConDia(f)}: feriado (${feriados.get(f)})`);
          else fechas.push(f);
        }
        if (fechas.length > 0) planes.push({ dia, desde, hasta, fechas });
      }
      if (planes.length === 0) {
        throw new Aviso("En ese rango no cae ningún día hábil de los marcados.");
      }
    }

    const franjas: Franja[] = planes.flatMap((p) =>
      p.fechas.map((fecha) => ({
        fecha,
        aula_id: aula.id,
        hora_inicio: horario.inicio,
        hora_fin: horario.fin,
      }))
    );
    const { impiden, comparten } = repartirChoques(await buscarChoques(franjas), d.examen);
    if (impiden.length > 0) {
      return { ok: false, envio, ...avisoDeChoques(franjas.length, impiden) };
    }
    if (examenRepetido(comparten, { ...d, inicio: horario.inicio })) {
      throw new Aviso("Ese examen ya está cargado en esa aula y a esa hora.");
    }

    // Un examen de carrera es del llamado en el que cae su fecha, si hay uno.
    const llamado = d.examen && d.areaTipo === "carrera" ? await llamadoEn(planes[0].desde, d.areaId) : null;

    // Una sentencia por serie, todas en la misma transacción: o se carga todo
    // o nada. La base vuelve a revisar los choques al insertar.
    const consultas: Consulta[] = planes.map((p) => ({
      text: `WITH nueva AS (
               INSERT INTO asignaciones
                 (tipo, area_id, materia_id, actividad, comision, docente, observaciones,
                  aula_id, dia_semana, fecha_inicio, fecha_fin, hora_inicio, hora_fin, publica,
                  en_calendario, invitados, examen, acompanantes, llamado_id)
               VALUES ($1, $2::int, $3::int, $4, $5, $6, $7, $8::int, $9::int,
                       $10::date, $11::date, $12::time, $13::time, $15::boolean,
                       $16::boolean, $17, $18::boolean, $19, $20::int)
               RETURNING id
             )
             INSERT INTO ocurrencias (asignacion_id, fecha, aula_id, hora_inicio, hora_fin, examen)
             SELECT nueva.id, f::date, $8::int, $12::time, $13::time, $18::boolean
               FROM nueva, jsonb_array_elements_text($14::jsonb) AS f
             RETURNING asignacion_id`,
      params: [
        tipo, d.areaId, d.materiaId, d.actividad, d.comision, d.docente, d.observaciones,
        aula.id, p.dia, p.desde, p.hasta, horario.inicio, horario.fin, JSON.stringify(p.fechas),
        d.publica, cal.enCalendario, cal.invitados, d.examen,
        d.examen ? d.acompanantes ?? null : null, llamado?.id ?? null,
      ],
    }));

    let resultados;
    try {
      resultados = await transaccion(consultas);
    } catch (error) {
      if (esSuperposicion(error)) {
        const nuevos = repartirChoques(await buscarChoques(franjas), d.examen);
        return { ok: false, envio, ...avisoDeChoques(franjas.length, nuevos.impiden) };
      }
      throw error;
    }

    const creadas = planes.map((p, i) => ({
      id: Number(resultados[i][0].asignacion_id),
      etiqueta:
        p.dia === null
          ? `${fechaLarga(p.desde, true)}, ${horario.inicio} a ${horario.fin}`
          : `${DIAS_PLURAL[p.dia]} de ${horario.inicio} a ${horario.fin} (${p.fechas.length} fechas)`,
    }));

    for (const c of creadas) {
      await registrar(u, {
        accion: "crear",
        objeto: "asignacion",
        objetoId: c.id,
        areaId: d.areaId,
        detalle: `Creó ${nombreParaRegistro(d)} de ${d.area}: ${c.etiqueta.toLowerCase()}, en ${aula.nombre}${(d.publica ?? d.areaTipo === "carrera") ? "" : " (interna: no la ven los estudiantes)"}.`,
      });
    }

    // La reserva ya quedó: si Google falla, se avisa y se puede reintentar.
    const atencion = cal.enCalendario ? await sincronizar(creadas[0].id) : null;

    avisarCambio();

    const mensaje =
      tipo === "especifica"
        ? `Listo: ${aula.nombre} quedó asignada el ${fechaLarga(planes[0].desde)} de ${horario.inicio} a ${horario.fin}.`
        : `Listo: se cargaron ${franjas.length} fechas en ${aula.nombre}.`;
    return {
      ok: true,
      envio,
      mensaje: cal.enCalendario && !atencion ? `${mensaje} Se creó el evento en el calendario de la facultad.` : mensaje,
      atencion: atencion ?? undefined,
      comparte: [avisoDeCompartida(comparten), llamado && avisoSinPublicar(llamado)].filter(Boolean).join(" ") || undefined,
      creadas,
      detalles: salteadas.length > 0 ? ["No se cargaron por feriado:", ...salteadas] : undefined,
    };
  } catch (error) {
    avisarSiFallo(error);
    return { ok: false, envio, mensaje: mensajeDeError(error) };
  }
}

/* ====================================================================== */
/* Cambios sobre lo ya cargado (vuelven a la pantalla con un aviso)        */
/* ====================================================================== */

type FilaOcurrencia = {
  id: number;
  asignacion_id: number;
  fecha: string;
  estado: string;
  aula_id: number;
  aula: string;
  hora_inicio: string;
  hora_fin: string;
  examen: boolean;
  area_id: number;
  area: string;
  materia: string | null;
  actividad: string | null;
  comision: string | null;
};

/** Una fecha de una asignación, si existe, no pasó y la cuenta puede tocarla. */
async function leerOcurrencia(fd: FormData, u: Usuario): Promise<FilaOcurrencia> {
  const id = entero(fd, "ocurrencia_id");
  const [fila] = (await sql`
    SELECT o.id, o.asignacion_id, to_char(o.fecha, 'YYYY-MM-DD') AS fecha, o.estado,
           o.aula_id, au.nombre AS aula,
           to_char(o.hora_inicio, 'HH24:MI') AS hora_inicio,
           to_char(o.hora_fin, 'HH24:MI') AS hora_fin, o.examen,
           a.area_id, ar.nombre AS area, m.nombre AS materia, a.actividad, a.comision
      FROM ocurrencias o
      JOIN asignaciones a ON a.id = o.asignacion_id
      JOIN areas ar ON ar.id = a.area_id
      JOIN aulas au ON au.id = o.aula_id
      LEFT JOIN materias m ON m.id = a.materia_id
     WHERE o.id = ${id}
  `) as FilaOcurrencia[];
  if (!fila) throw new Aviso("Esa fecha ya no existe.");
  exigir(puedeArea(u, fila.area_id), sinPermisoSobre(fila.area));
  if (fila.fecha < hoy()) throw new Aviso("Las fechas que ya pasaron no se modifican.");
  return fila;
}

/** Suspende una sola fecha de una serie (o la fecha de una específica). */
export async function cancelarFecha(fd: FormData): Promise<void> {
  await ejecutar(fd, "/agenda", async (u) => {
    const o = await leerOcurrencia(fd, u);
    const motivo = texto(fd, "motivo");
    await sql`
      UPDATE ocurrencias
         SET estado = 'cancelada', motivo = ${motivo}, updated_at = NOW()
       WHERE id = ${o.id}
    `;
    await registrar(u, {
      accion: "suspender",
      objeto: "asignacion",
      objetoId: o.asignacion_id,
      areaId: o.area_id,
      detalle: `Suspendió la fecha del ${fechaLarga(o.fecha, true)} de ${nombreParaRegistro(o)}${motivo ? ` (motivo: ${motivo})` : ""}.`,
    });
    return conAtencion(
      `Se suspendió la fecha del ${fechaLarga(o.fecha)}. El aula quedó libre en ese horario.`,
      await sincronizar(o.asignacion_id)
    );
  });
}

/** Vuelve a habilitar una fecha suspendida, si el aula sigue libre. */
export async function reactivarFecha(fd: FormData): Promise<void> {
  await ejecutar(fd, "/agenda", async (u) => {
    const o = await leerOcurrencia(fd, u);
    const feriado = (await feriadosEntre(o.fecha, o.fecha)).get(o.fecha);
    if (feriado) throw new Aviso(`El ${fechaLarga(o.fecha)} es feriado (${feriado}).`);
    const { impiden, comparten } = repartirChoques(
      await buscarChoques(
        [{ fecha: o.fecha, aula_id: o.aula_id, hora_inicio: o.hora_inicio, hora_fin: o.hora_fin }],
        [o.id]
      ),
      o.examen
    );
    if (impiden.length > 0) {
      throw new Aviso(`No se puede reactivar: ${describirChoque(impiden[0])}. Movela a otra aula u otro horario.`);
    }
    await sql`
      UPDATE ocurrencias
         SET estado = 'activa', motivo = NULL, feriado_id = NULL, updated_at = NOW()
       WHERE id = ${o.id}
    `;
    await registrar(u, {
      accion: "reactivar",
      objeto: "asignacion",
      objetoId: o.asignacion_id,
      areaId: o.area_id,
      detalle: `Reactivó la fecha del ${fechaLarga(o.fecha, true)} de ${nombreParaRegistro(o)}.`,
    });
    return conAtencion(
      `Se reactivó la fecha del ${fechaLarga(o.fecha)}.`,
      avisoDeCompartida(comparten),
      await sincronizar(o.asignacion_id)
    );
  });
}

/** Cambia el aula o el horario de una sola fecha, sin tocar el resto de la serie. */
export async function moverFecha(fd: FormData): Promise<void> {
  await ejecutar(fd, "/agenda", async (u) => {
    const o = await leerOcurrencia(fd, u);
    const aula = await leerAula(fd);
    const horario = leerHorario(fd, o.examen);
    const nota = texto(fd, "motivo");

    const feriado = (await feriadosEntre(o.fecha, o.fecha)).get(o.fecha);
    if (feriado) throw new Aviso(`El ${fechaLarga(o.fecha)} es feriado (${feriado}).`);

    const { impiden, comparten } = repartirChoques(
      await buscarChoques(
        [{ fecha: o.fecha, aula_id: aula.id, hora_inicio: horario.inicio, hora_fin: horario.fin }],
        [o.id]
      ),
      o.examen
    );
    if (impiden.length > 0) throw new Aviso(`No se puede: ${describirChoque(impiden[0])}.`);

    await sql`
      UPDATE ocurrencias o
         SET aula_id = ${aula.id}::int,
             hora_inicio = ${horario.inicio}::time,
             hora_fin = ${horario.fin}::time,
             estado = 'activa',
             feriado_id = NULL,
             motivo = ${nota},
             modificada = (${aula.id}::int <> a.aula_id
                           OR ${horario.inicio}::time <> a.hora_inicio
                           OR ${horario.fin}::time <> a.hora_fin),
             updated_at = NOW()
        FROM asignaciones a
       WHERE a.id = o.asignacion_id AND o.id = ${o.id}
    `;
    await registrar(u, {
      accion: "mover",
      objeto: "asignacion",
      objetoId: o.asignacion_id,
      areaId: o.area_id,
      detalle:
        `Cambió la fecha del ${fechaLarga(o.fecha, true)} de ${nombreParaRegistro(o)}: ` +
        `de ${o.aula}, ${o.hora_inicio}–${o.hora_fin}${o.estado === "cancelada" ? " (suspendida)" : ""} ` +
        `a ${aula.nombre}, ${horario.inicio}–${horario.fin}.`,
    });
    return conAtencion(
      `Listo: el ${fechaLarga(o.fecha)} se usa ${aula.nombre}, de ${horario.inicio} a ${horario.fin}.`,
      avisoDeCompartida(comparten),
      await sincronizar(o.asignacion_id)
    );
  });
}

type FilaAsignacion = {
  id: number;
  tipo: "especifica" | "recurrente";
  en_calendario: boolean;
  invitados: string | null;
  area_id: number;
  area: string;
  materia_id: number | null;
  materia: string | null;
  actividad: string | null;
  comision: string | null;
  docente: string | null;
  acompanantes: string | null;
  llamado_id: number | null;
  observaciones: string | null;
  publica: boolean;
  examen: boolean;
  aula_id: number;
  aula: string;
  dia_semana: number | null;
  fecha_inicio: string;
  fecha_fin: string;
  hora_inicio: string;
  hora_fin: string;
  total: number;
};

/** Una asignación, si existe y la cuenta puede tocarla. */
async function leerAsignacion(id: number | null, u: Usuario): Promise<FilaAsignacion> {
  const [fila] = (await sql`
    SELECT a.id, a.tipo, a.en_calendario, a.invitados, a.area_id, ar.nombre AS area, a.materia_id, m.nombre AS materia,
           a.actividad, a.comision, a.docente, a.acompanantes, a.llamado_id, a.observaciones,
           a.aula_id, au.nombre AS aula,
           COALESCE(a.publica, ar.tipo = 'carrera') AS publica, a.examen, a.dia_semana,
           to_char(a.fecha_inicio, 'YYYY-MM-DD') AS fecha_inicio,
           to_char(a.fecha_fin, 'YYYY-MM-DD') AS fecha_fin,
           to_char(a.hora_inicio, 'HH24:MI') AS hora_inicio,
           to_char(a.hora_fin, 'HH24:MI') AS hora_fin,
           (SELECT COUNT(*)::int FROM ocurrencias o WHERE o.asignacion_id = a.id) AS total
      FROM asignaciones a
      JOIN areas ar ON ar.id = a.area_id
      JOIN aulas au ON au.id = a.aula_id
      LEFT JOIN materias m ON m.id = a.materia_id
     WHERE a.id = ${id}
  `) as FilaAsignacion[];
  if (!fila) throw new Aviso("Esa asignación ya no existe.");
  exigir(puedeArea(u, fila.area_id), sinPermisoSobre(fila.area));
  return fila;
}

/**
 * Las fechas pedidas en Editar, ya revisadas: la de una reserva suelta (las
 * dos iguales) o la primera y la última de una serie. Lo que ya pasó no se
 * toca: de una serie que empezó solo se puede cambiar el final.
 */
async function leerPeriodo(fd: FormData, a: FilaAsignacion, hoyStr: string) {
  const igual = { inicio: a.fecha_inicio, fin: a.fecha_fin, cambia: false };

  if (a.tipo === "especifica") {
    if (!fd.has("fecha")) return igual;
    const fecha = texto(fd, "fecha");
    if (!esFecha(fecha)) throw new Aviso("Falta la fecha.");
    if (fecha === a.fecha_inicio) return igual;
    if (a.fecha_inicio < hoyStr) throw new Aviso("Esa fecha ya pasó y no se modifica. Cargá una asignación nueva.");
    if (fecha < hoyStr) throw new Aviso("No se puede pasar a una fecha que ya pasó.");
    if (diaSemana(fecha) === 7) throw new Aviso("Los domingos no se asignan aulas.");
    const feriado = (await feriadosEntre(fecha, fecha)).get(fecha);
    if (feriado) throw new Aviso(`El ${fechaLarga(fecha)} es feriado (${feriado}).`);
    return { inicio: fecha, fin: fecha, cambia: true };
  }

  if (!fd.has("serie_desde") && !fd.has("serie_hasta")) return igual;
  const inicio = fd.has("serie_desde") ? texto(fd, "serie_desde") : a.fecha_inicio;
  const fin = fd.has("serie_hasta") ? texto(fd, "serie_hasta") : a.fecha_fin;
  if (!esFecha(inicio) || !esFecha(fin)) throw new Aviso("Faltan las fechas de inicio y fin de la serie.");
  if (inicio === a.fecha_inicio && fin === a.fecha_fin) return igual;
  if (inicio !== a.fecha_inicio && a.fecha_inicio < hoyStr) {
    throw new Aviso("La serie ya empezó: se puede cambiar la última fecha, pero no la primera.");
  }
  if ((inicio !== a.fecha_inicio && inicio < hoyStr) || (fin !== a.fecha_fin && fin < hoyStr)) {
    throw new Aviso("Las fechas que ya pasaron no se modifican: elegí una de hoy en adelante.");
  }
  if (fin < inicio) throw new Aviso("La fecha de fin es anterior a la de inicio.");
  if (fin > sumarDias(inicio, 400)) throw new Aviso("La serie no puede durar más de un año.");
  return { inicio, fin, cambia: true };
}

/**
 * Edita una asignación. Lo descriptivo (materia, comisión, docente…) cambia
 * para todas las fechas. El aula y el horario cambian desde la fecha elegida
 * en adelante, salvo en las fechas que se cambiaron una por una, que quedan
 * como estaban. Al cambiar el período de una serie se agregan las fechas que
 * faltan (sin los feriados) y se quitan las que quedan afuera.
 */
export async function editarAsignacion(fd: FormData): Promise<void> {
  await ejecutar(fd, "/agenda", async (u) => {
    const actual = await leerAsignacion(entero(fd, "asignacion_id"), u);

    // También tiene que poder la carrera o el área de destino.
    const d = await leerDescripcion(fd, u);
    const cal = leerCalendario(fd, actual.tipo);
    const aula = await leerAula(fd);
    const hoyStr = hoy();
    // Lo que ya pasó queda como fue, también si era un examen.
    const examen = actual.fecha_fin < hoyStr ? actual.examen : leerExamen(fd, actual.tipo, actual.examen);
    const horario = leerHorario(fd, examen);
    const periodo = await leerPeriodo(fd, actual, hoyStr);
    const desdePedido = texto(fd, "aplicar_desde");
    const desde = esFecha(desdePedido) && desdePedido > hoyStr ? desdePedido : hoyStr;

    const cambiaLugar =
      aula.id !== actual.aula_id ||
      horario.inicio !== actual.hora_inicio ||
      horario.fin !== actual.hora_fin;
    const cambiaFecha = periodo.cambia && actual.tipo === "especifica";

    type Fila = Franja & { id: number; estado: string; modificada: boolean };
    const porVenir = (await sql`
      SELECT id, to_char(fecha, 'YYYY-MM-DD') AS fecha, estado, modificada, aula_id,
             to_char(hora_inicio, 'HH24:MI') AS hora_inicio, to_char(hora_fin, 'HH24:MI') AS hora_fin
        FROM ocurrencias
       WHERE asignacion_id = ${actual.id} AND fecha >= ${hoyStr}::date
       ORDER BY fecha
    `) as Fila[];

    // Las fechas que quedan afuera del período nuevo, y las que se suman.
    const quitar = cambiaFecha ? [] : porVenir.filter((o) => o.fecha < periodo.inicio || o.fecha > periodo.fin);
    const quedan = porVenir.filter((o) => !quitar.includes(o));
    const agregar: Franja[] = [];
    const salteadas: string[] = [];
    if (periodo.cambia && !cambiaFecha) {
      const tramos: [string, string][] = [
        [periodo.inicio, sumarDias(actual.fecha_inicio, -1)],
        [sumarDias(actual.fecha_fin, 1), periodo.fin],
      ];
      for (const [a, b] of tramos) {
        // Si no hay nada que extender de ese lado, el tramo queda al revés.
        const inicio = [a, hoyStr, periodo.inicio].sort()[2];
        const fin = b < periodo.fin ? b : periodo.fin;
        if (inicio > fin) continue;
        const feriados = await feriadosEntre(inicio, fin);
        for (const fecha of fechasDelDia(inicio, fin, actual.dia_semana ?? 1)) {
          if (feriados.has(fecha)) {
            salteadas.push(`${fechaConDia(fecha)} (${feriados.get(fecha)})`);
            continue;
          }
          const nuevoLugar = fecha >= desde;
          agregar.push({
            fecha,
            aula_id: nuevoLugar ? aula.id : actual.aula_id,
            hora_inicio: nuevoLugar ? horario.inicio : actual.hora_inicio,
            hora_fin: nuevoLugar ? horario.fin : actual.hora_fin,
          });
        }
      }
      if (actual.total - quitar.length + agregar.length === 0) {
        throw new Aviso("En ese período no queda ninguna fecha. Para borrar toda la serie, usá «Eliminar».");
      }
    }

    // Las fechas que cambian de aula, de horario o (en una reserva suelta) de día.
    const objetivo = cambiaFecha
      ? quedan
      : cambiaLugar
        ? quedan.filter((o) => o.fecha >= desde && !o.modificada)
        : [];
    const enObjetivo = new Set(objetivo.map((o) => o.id));
    const destinos: Franja[] = objetivo
      .filter((o) => cambiaFecha || o.estado === "activa")
      .map((o) => ({
        fecha: cambiaFecha ? periodo.inicio : o.fecha,
        aula_id: aula.id,
        hora_inicio: horario.inicio,
        hora_fin: horario.fin,
      }));
    // Si deja de ser un examen, ya no puede compartir el aula: se revisa donde está.
    if (examen !== actual.examen) {
      destinos.push(...quedan.filter((o) => o.estado === "activa" && !enObjetivo.has(o.id)));
    }

    // El llamado sale de la fecha. Una mesa que se pasa a un día fuera de las
    // fechas (el docente se enfermó) sigue siendo del llamado que era.
    const deCarrera = examen && d.areaTipo === "carrera";
    const enFecha = deCarrera ? await llamadoEn(periodo.inicio, d.areaId) : null;
    const llamadoId = deCarrera ? enFecha?.id ?? actual.llamado_id : null;
    const acompanantes = examen ? (d.acompanantes === undefined ? actual.acompanantes : d.acompanantes) : null;

    const revisar = [...destinos, ...agregar];
    const { impiden, comparten } = repartirChoques(
      await buscarChoques(revisar, porVenir.map((o) => o.id)),
      examen
    );
    if (impiden.length > 0) {
      const lineas = impiden.slice(0, 3).map(describirChoque).join("; ");
      const fechas = new Set(impiden.map((c) => c.fecha)).size;
      throw new Aviso(
        `No se guardó: el aula está ocupada en ${fechas === 1 ? "una fecha" : `${fechas} fechas`}. ${lineas}${impiden.length > 3 ? "…" : "."}`
      );
    }

    const consultas: Consulta[] = [
      {
        text: `UPDATE asignaciones
                  SET area_id = $2::int, materia_id = $3::int, actividad = $4, comision = $5,
                      docente = $6, observaciones = $7, aula_id = $8::int,
                      hora_inicio = $9::time, hora_fin = $10::time,
                      publica = COALESCE($11::boolean, publica),
                      en_calendario = CASE WHEN $12::boolean THEN $13::boolean ELSE en_calendario END,
                      invitados = CASE WHEN $12::boolean THEN $14 ELSE invitados END,
                      fecha_inicio = $15::date, fecha_fin = $16::date, examen = $17::boolean,
                      acompanantes = $18, llamado_id = $19::int,
                      updated_at = NOW()
                WHERE id = $1::int`,
        params: [
          actual.id, d.areaId, d.materiaId, d.actividad, d.comision, d.docente,
          d.observaciones, aula.id, horario.inicio, horario.fin, d.publica,
          cal !== null, cal?.enCalendario ?? false, cal?.invitados ?? null,
          periodo.inicio, periodo.fin, examen, acompanantes, llamadoId,
        ],
      },
    ];
    if (quitar.length > 0) {
      consultas.push({
        text: "DELETE FROM ocurrencias WHERE id IN (SELECT (x)::int FROM jsonb_array_elements_text($1::jsonb) AS x)",
        params: [JSON.stringify(quitar.map((o) => o.id))],
      });
    }
    if (objetivo.length > 0) {
      // De paso cambia si es examen: en una sola sentencia, para que la base
      // no lo revise a mitad de camino en el lugar viejo.
      consultas.push({
        text: `UPDATE ocurrencias
                  SET aula_id = $2::int, hora_inicio = $3::time, hora_fin = $4::time, examen = $5::boolean,
                      fecha = COALESCE($6::date, fecha),
                      estado = CASE WHEN $6::date IS NULL THEN estado ELSE 'activa' END,
                      motivo = CASE WHEN $6::date IS NULL THEN motivo END,
                      feriado_id = CASE WHEN $6::date IS NULL THEN feriado_id END,
                      modificada = CASE WHEN $6::date IS NULL THEN modificada ELSE FALSE END,
                      updated_at = NOW()
                WHERE id IN (SELECT (x)::int FROM jsonb_array_elements_text($1::jsonb) AS x)`,
        params: [
          JSON.stringify(objetivo.map((o) => o.id)), aula.id, horario.inicio, horario.fin, examen,
          cambiaFecha ? periodo.inicio : null,
        ],
      });
    }
    if (examen !== actual.examen) {
      consultas.push({
        text: "UPDATE ocurrencias SET examen = $2::boolean, updated_at = NOW() WHERE asignacion_id = $1::int AND examen <> $2::boolean",
        params: [actual.id, examen],
      });
    }
    if (agregar.length > 0) {
      consultas.push({
        text: `INSERT INTO ocurrencias (asignacion_id, fecha, aula_id, hora_inicio, hora_fin)
               SELECT $1::int, n.fecha, n.aula_id, n.hora_inicio, n.hora_fin
                 FROM jsonb_to_recordset($2::jsonb)
                      AS n(fecha date, aula_id int, hora_inicio time, hora_fin time)`,
        params: [actual.id, JSON.stringify(agregar)],
      });
    }

    await transaccion(consultas);

    // Las que ya estaban y las recién agregadas que van al aula y horario nuevos.
    const enLugarNuevo = objetivo.length + agregar.filter((f) => f.fecha >= desde).length;

    // Qué cambió, para el registro.
    const cambios: string[] = [];
    const distinto = (a: unknown, b: unknown) => (a ?? null) !== (b ?? null);
    if (d.areaId !== actual.area_id) cambios.push(`carrera o área: ${actual.area} → ${d.area}`);
    if (distinto(d.materiaId, actual.materia_id)) cambios.push(`materia: ${actual.materia ?? "ninguna"} → ${d.materia ?? "ninguna"}`);
    if (examen !== actual.examen) cambios.push(examen ? "ahora es un examen final" : "ya no es un examen final");
    if (distinto(d.actividad, actual.actividad)) cambios.push(`actividad: ${actual.actividad ?? "—"} → ${d.actividad ?? "—"}`);
    if (distinto(d.comision, actual.comision)) cambios.push(`comisión: ${actual.comision ?? "—"} → ${d.comision ?? "—"}`);
    if (distinto(d.docente, actual.docente)) cambios.push(`${examen ? "presidente" : "docente"}: ${actual.docente ?? "—"} → ${d.docente ?? "—"}`);
    if (distinto(acompanantes, actual.acompanantes)) cambios.push(`acompañantes: ${actual.acompanantes ?? "—"} → ${acompanantes ?? "—"}`);
    if (distinto(d.observaciones, actual.observaciones)) cambios.push("observaciones");
    if (d.publica !== null && d.publica !== actual.publica) {
      cambios.push(d.publica ? "ahora la ven los estudiantes" : "ahora es interna: no la ven los estudiantes");
    }
    if (cambiaFecha) {
      cambios.push(`fecha: ${fechaLarga(actual.fecha_inicio, true)} → ${fechaLarga(periodo.inicio, true)}`);
    } else if (periodo.cambia) {
      cambios.push(
        `período: ${fechaCorta(actual.fecha_inicio)} al ${fechaCorta(actual.fecha_fin)} → ${fechaCorta(periodo.inicio)} al ${fechaCorta(periodo.fin)} (${agregar.length} fecha(s) agregadas, ${quitar.length} quitadas)`
      );
    }
    if (aula.id !== actual.aula_id) cambios.push(`aula: ${actual.aula} → ${aula.nombre}`);
    if (horario.inicio !== actual.hora_inicio || horario.fin !== actual.hora_fin) {
      cambios.push(`horario: ${actual.hora_inicio}–${actual.hora_fin} → ${horario.inicio}–${horario.fin}`);
    }
    if (cal && cal.enCalendario !== actual.en_calendario) {
      cambios.push(cal.enCalendario ? "con evento en el calendario de la facultad" : "sin evento en el calendario");
    }
    if (cal && (cal.invitados ?? null) !== (actual.invitados ?? null)) {
      cambios.push(`invitados: ${actual.invitados ?? "—"} → ${cal.invitados ?? "—"}`);
    }
    if (cambiaLugar && !cambiaFecha) {
      cambios.push(`aula y horario aplicados a ${enLugarNuevo} fecha(s) desde el ${fechaLarga(desde, true)}`);
    }

    await registrar(u, {
      accion: "modificar",
      objeto: "asignacion",
      objetoId: actual.id,
      areaId: d.areaId,
      detalle:
        cambios.length > 0
          ? `Modificó ${nombreParaRegistro(actual)}: ${cambios.join("; ")}.`
          : `Guardó ${nombreParaRegistro(actual)} sin cambios.`,
    });

    const partes: string[] = [];
    if (cambiaFecha) partes.push(`Ahora es el ${fechaLarga(periodo.inicio, true)}, de ${horario.inicio} a ${horario.fin}, en ${aula.nombre}.`);
    else if (periodo.cambia) {
      partes.push(`La serie va del ${fechaCorta(periodo.inicio)} al ${fechaCorta(periodo.fin)}.`);
      if (agregar.length > 0) partes.push(`Fechas agregadas: ${agregar.length}.`);
      if (quitar.length > 0) partes.push(`Fechas quitadas: ${quitar.length}.`);
      if (salteadas.length > 0) partes.push(`Sin cargar por feriado: ${salteadas.join(", ")}.`);
    }
    if (cambiaLugar && !cambiaFecha) {
      partes.push(
        enLugarNuevo > 0
          ? `Aula y horario nuevos en ${enLugarNuevo} fecha(s) desde el ${fechaLarga(desde)}.`
          : "No quedaba ninguna fecha por delante a la que cambiarle el aula o el horario."
      );
    }
    return conAtencion(
      ["Se guardaron los cambios.", ...partes].join(" "),
      avisoDeCompartida(comparten),
      // Solo cuando pasa a ser una mesa sin publicar, no en cada cambio.
      enFecha && enFecha.id !== actual.llamado_id ? avisoSinPublicar(enFecha) : null,
      await sincronizar(actual.id)
    );
  });
}

export async function eliminarAsignacion(fd: FormData): Promise<void> {
  await ejecutar(fd, "/agenda?vista=lista", async (u) => {
    const actual = await leerAsignacion(entero(fd, "asignacion_id"), u);
    if (fd.get("confirmar") !== "si") {
      throw new Aviso("Para eliminar, marcá la casilla de confirmación.");
    }
    const evento = await eventoDe(actual.id);
    // Los docentes que la tienen en la propuesta que recibieron: van a creer que sigue en pie.
    const enPropuestas = await sql`
      SELECT 1 FROM propuestas WHERE enviado_at IS NOT NULL AND avisadas ? ${String(actual.id)} AND (NOT prueba OR ${puedeCuentas(u)}::boolean) LIMIT 1
    `;
    const filas = await sql`DELETE FROM asignaciones WHERE id = ${actual.id} RETURNING id`;
    if (filas.length === 0) throw new Aviso("Esa asignación ya no existe.");
    await registrar(u, {
      accion: "eliminar",
      objeto: "asignacion",
      objetoId: actual.id,
      areaId: actual.area_id,
      detalle: `Eliminó ${nombreParaRegistro(actual)} de ${actual.area} (${actual.aula}, ${actual.hora_inicio}–${actual.hora_fin}), con sus ${actual.total} fecha(s).`,
    });
    return {
      mensaje: evento
        ? "Se eliminó la asignación y su evento del calendario. El aula quedó libre."
        : "Se eliminó la asignación con todas sus fechas. Las aulas quedaron libres.",
      destino: rutaSegura(fd.get("al_terminar") || null, "/agenda?vista=lista"),
      atencion:
        [
          evento && (await borrarEventoSuelto(evento)),
          enPropuestas.length > 0 &&
            "Sus docentes todavía no lo saben: avisales en Exámenes → Propuesta a los docentes, con «Informar cambios realizados».",
        ]
          .filter(Boolean)
          .join(" ") || null,
    };
  });
}

/** Vuelve a intentar dejar el evento del calendario como tiene que estar. */
export async function reintentarCalendario(fd: FormData): Promise<void> {
  await ejecutar(fd, "/agenda", async (u) => {
    const actual = await leerAsignacion(entero(fd, "asignacion_id"), u);
    const atencion = await sincronizar(actual.id);
    if (atencion) throw new Aviso(atencion);
    return "Listo: el evento del calendario quedó al día.";
  });
}
