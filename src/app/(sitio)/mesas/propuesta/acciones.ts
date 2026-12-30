"use server";

import { exigir, esEmail, normalizarEmail } from "@/lib/auth";
import { nombreCorto } from "@/lib/clases";
import { estadoCorreo } from "@/lib/correo";
import { sql, transaccion } from "@/lib/db";
import type { Docente } from "@/lib/docentes";
import { conAtencion, ejecutar } from "@/lib/ejecutar";
import { esFecha, fechaCorta, hoy } from "@/lib/fechas";
import { Aviso, entero, texto } from "@/lib/formularios";
import { puedeCuentas, type Usuario } from "@/lib/permisos";
import {
  cambioParaResponder,
  faltaResponder,
  mandarPropuesta,
  mandarVarias,
  propuestaPorId,
  verConvocatoria,
  type Propuesta,
} from "@/lib/propuestas";
import { registrar } from "@/lib/registro";
import { turnoYCarrera } from "@/lib/turnos";

/** El turno, la carrera y si esta cuenta puede usar la propuesta (ver la página). */
async function leer(fd: FormData, u: Usuario) {
  const { turno, area } = await turnoYCarrera(fd, u);
  const correo = await estadoCorreo();
  exigir(correo.habilitado || puedeCuentas(u), "La propuesta a los docentes todavía no está habilitada.");
  return { turno, area, correo, ctx: { carrera: nombreCorto(area.nombre), turno: turno.nombre } };
}

const cuantosDocentes = (n: number) => `${n} ${n === 1 ? "docente" : "docentes"}`;

/* ---------- quién es cada nombre ---------- */

/** Cada `n:<nombre>` dice un docente, «externo» o nada (que lo reconozca la app). */
export async function aclararNombres(fd: FormData): Promise<void> {
  await ejecutar(fd, "/mesas", async (u) => {
    const { area } = await leer(fd, u);
    const elegidos = [...fd.entries()].flatMap(([k, valor]) =>
      k.startsWith("n:") && typeof valor === "string" ? [{ escrito: k.slice(2), valor }] : []
    );
    if (elegidos.length === 0) throw new Aviso("No hay nombres para guardar.");
    await transaccion(
      elegidos.map(({ escrito, valor }) =>
        valor === ""
          ? { text: "DELETE FROM docente_nombres WHERE area_id = $1::int AND escrito = $2", params: [area.id, escrito] }
          : {
              text: `INSERT INTO docente_nombres (area_id, escrito, docente_id) VALUES ($1::int, $2, $3::int)
                     ON CONFLICT (area_id, escrito) DO UPDATE SET docente_id = EXCLUDED.docente_id`,
              params: [area.id, escrito, valor === "externo" ? null : Number(valor)],
            }
      )
    );
    return "Listo: quedó guardado quién es cada uno.";
  });
}

/* ---------- plazo ---------- */

export async function guardarPlazo(fd: FormData): Promise<void> {
  await ejecutar(fd, "/mesas", async (u) => {
    const { turno, area } = await leer(fd, u);
    const plazo = texto(fd, "plazo");
    if (!esFecha(plazo)) throw new Aviso("Elegí hasta qué día pueden responder.");
    if (plazo < hoy()) throw new Aviso("El plazo tiene que ser hoy o más adelante.");
    await sql`
      INSERT INTO turno_areas (turno_id, area_id, plazo_docentes) VALUES (${turno.id}, ${area.id}, ${plazo}::date)
      ON CONFLICT (turno_id, area_id) DO UPDATE SET plazo_docentes = EXCLUDED.plazo_docentes
    `;
    await registrar(u, {
      accion: "modificar",
      objeto: "examen",
      objetoId: turno.id,
      areaId: area.id,
      detalle: `Fijó el ${fechaCorta(plazo)} como plazo para que respondan los docentes de ${area.nombre} (${turno.nombre}).`,
    });
    return `Listo: los docentes pueden responder hasta el ${fechaCorta(plazo)} inclusive.`;
  });
}

/* ---------- mandar ---------- */

async function crearPropuesta(
  turnoId: number,
  areaId: number,
  docente: Docente,
  datos: { email: string; responderA: string | null; prueba: boolean }
): Promise<Propuesta> {
  const [fila] = (await sql`
    INSERT INTO propuestas (turno_id, area_id, docente_id, nombre, email, prueba, responder_a)
    VALUES (${turnoId}, ${areaId}, ${docente.id}, ${docente.nombre}, ${datos.email}, ${datos.prueba}, ${datos.responderA})
    ON CONFLICT (turno_id, area_id, docente_id, prueba)
    DO UPDATE SET nombre = EXCLUDED.nombre, email = EXCLUDED.email, responder_a = EXCLUDED.responder_a
    RETURNING id
  `) as { id: number }[];
  return (await propuestaPorId(fila.id))!;
}

/** El resultado de una tanda, con el aviso si algo no salió. */
const resultado = (hecho: string, { salieron, fallaron }: { salieron: number; fallaron: number }) => {
  if (salieron === 0) throw new Aviso("No salió ningún correo. El motivo está al lado de cada docente.");
  return conAtencion(
    `Listo: ${hecho} a ${cuantosDocentes(salieron)}.`,
    fallaron > 0 ? `A ${cuantosDocentes(fallaron)} no le${fallaron === 1 ? "" : "s"} salió: el motivo está al lado de cada nombre.` : null
  );
};

/** A todos los que todavía no la recibieron. */
export async function mandarATodos(fd: FormData): Promise<void> {
  await ejecutar(fd, "/mesas", async (u) => {
    const { turno, area, correo, ctx } = await leer(fd, u);
    if (!correo.habilitado) throw new Aviso("Los envíos a docentes todavía no están habilitados.");
    if (fd.get("confirmar") !== "si") throw new Aviso("Para mandar los correos, marcá la casilla de confirmación.");
    const responderA = normalizarEmail(fd.get("responder_a"));
    if (!esEmail(responderA)) throw new Aviso("Completá el correo de la coordinación, para que le lleguen las respuestas.");
    const c = await verConvocatoria(turno.id, area.id);
    if (!c.plazo || c.plazo < hoy()) throw new Aviso("Antes de mandar, elegí hasta qué día pueden responder.");

    const lista = [];
    for (const x of c.citados.filter((x) => !x.propuesta?.enviado_ms)) {
      lista.push({
        propuesta: await crearPropuesta(turno.id, area.id, x.docente, { email: x.docente.email, responderA, prueba: false }),
        mesas: x.mesas,
      });
    }
    if (lista.length === 0) throw new Aviso("Ya la recibieron todos.");
    const envio = await mandarVarias(lista, { ...ctx, plazo: c.plazo }, "propuesta");
    if (envio.salieron > 0) {
      await registrar(u, {
        accion: "enviar",
        objeto: "examen",
        objetoId: turno.id,
        areaId: area.id,
        detalle: `Mandó la propuesta de mesas de ${area.nombre} (${turno.nombre}) a ${cuantosDocentes(envio.salieron)}.`,
      });
    }
    return resultado("la propuesta salió", envio);
  });
}

/** Otro correo a quienes les falta responder algo: a uno (`propuesta_id`) o a todos. */
export async function recordar(fd: FormData): Promise<void> {
  await ejecutar(fd, "/mesas", (u) => volverAEscribir(fd, u, "recordatorio"));
}

/**
 * Los cambios en sus mesas después del último correo: otro día u horario, otros
 * integrantes, una mesa que se suma o una que ya no toman. Se les escribe a uno (`propuesta_id`), a los de una mesa (`asignacion_id`) o a todos.
 */
export async function avisarCambios(fd: FormData): Promise<void> {
  await ejecutar(fd, "/mesas", (u) => volverAEscribir(fd, u, "cambio"));
}

async function volverAEscribir(fd: FormData, u: Usuario, motivo: "recordatorio" | "cambio") {
  const { turno, area, correo, ctx } = await leer(fd, u);
  const uno = entero(fd, "propuesta_id");
  const mesa = entero(fd, "asignacion_id");
  const c = await verConvocatoria(turno.id, area.id);
  const elegidos = [
    ...c.citados,
    // «A todos» son los docentes. Una prueba entra si se la pide a ella o, mientras
    // los envíos no estén habilitados, desde su mesa.
    ...((uno !== null || (mesa !== null && !correo.habilitado)) && puedeCuentas(u) ? c.pruebas.map((x) => ({ ...x, docente: null })) : []),
  ]
    .map((x) => ({
      ...x,
      mesas: x.mesas.filter((m) => (motivo === "cambio" ? m.novedad !== null : faltaResponder(m))),
      salidas: motivo === "cambio" ? x.salidas : [],
    }))
    .filter(
      (x) =>
        x.propuesta?.enviado_ms &&
        x.mesas.length + x.salidas.length > 0 &&
        (uno === null || x.propuesta.id === uno) &&
        (mesa === null || x.mesas.some((m) => m.mesa.asignacion_id === mesa) || x.salidas.some((s) => s.asignacion_id === mesa))
    );
  const aEscribir = elegidos.filter((x) => correo.habilitado || x.propuesta!.prueba);
  if (elegidos.length > 0 && aEscribir.length === 0) throw new Aviso("Los envíos a docentes no están habilitados.");
  if (aEscribir.length === 0) throw new Aviso(motivo === "cambio" ? "No hay cambios para avisar." : "No le falta responder a nadie.");
  // Avisar que cambió un vocal se puede siempre; pedir una respuesta, solo dentro del plazo.
  const responden = aEscribir.some((x) => x.mesas.some(motivo === "cambio" ? cambioParaResponder : faltaResponder));
  if (responden && (c.plazo ? c.plazo < hoy() : aEscribir.some((x) => !x.propuesta!.prueba))) {
    throw new Aviso("El plazo ya terminó. Para volver a escribirles, primero corré el plazo.");
  }

  const lista = [];
  for (const { docente, propuesta, mesas, salidas } of aEscribir) {
    // Por si en el medio se corrigió el correo del docente.
    const alDia = docente
      ? await crearPropuesta(turno.id, area.id, docente, { email: docente.email, responderA: propuesta!.responder_a, prueba: false })
      : propuesta!;
    lista.push({ propuesta: alDia, mesas, salidas });
  }
  const envio = await mandarVarias(lista, { ...ctx, plazo: c.plazo }, motivo);
  if (envio.salieron > 0 && lista.some((x) => !x.propuesta.prueba)) {
    await registrar(u, {
      accion: "enviar",
      objeto: "examen",
      objetoId: turno.id,
      areaId: area.id,
      detalle:
        motivo === "cambio"
          ? `Informó los cambios en sus mesas a ${cuantosDocentes(envio.salieron)} de ${area.nombre} (${turno.nombre}).`
          : `Volvió a escribir a ${cuantosDocentes(envio.salieron)} de ${area.nombre} que no habían respondido (${turno.nombre}).`,
    });
  }
  return resultado(motivo === "cambio" ? "se informaron los cambios" : "el recordatorio salió", envio);
}

/* ---------- probar ---------- */

/** Las mesas de un docente, al correo de prueba. Al docente no le llega nada. */
export async function probar(fd: FormData): Promise<void> {
  await ejecutar(fd, "/mesas", async (u) => {
    const { turno, area, correo, ctx } = await leer(fd, u);
    exigir(puedeCuentas(u), "Las pruebas las hace la administración total.");
    if (!correo.prueba) throw new Aviso("Falta el correo de prueba: se carga en Administración → Docentes.");
    const c = await verConvocatoria(turno.id, area.id);
    const elegido = c.citados.find((x) => x.docente.id === entero(fd, "docente_id"));
    if (!elegido?.mesas.length) throw new Aviso("Elegí un docente.");
    // Cada prueba arranca de cero.
    await sql`
      DELETE FROM propuestas WHERE turno_id = ${turno.id} AND area_id = ${area.id} AND docente_id = ${elegido.docente.id} AND prueba
    `;
    const p = await crearPropuesta(turno.id, area.id, elegido.docente, { email: correo.prueba, responderA: correo.prueba, prueba: true });
    const mesas = elegido.mesas.map((m) => ({ ...m, estado: "pendiente" as const, respuesta: null, novedad: null }));
    if (!(await mandarPropuesta(p, mesas, { ...ctx, plazo: c.plazo }, "propuesta"))) {
      throw new Aviso((await propuestaPorId(p.id))?.error ?? "No se pudo mandar el correo.");
    }
    return `Listo: el correo que recibiría ${elegido.docente.nombre} salió a ${correo.prueba}.`;
  });
}

export async function borrarPruebas(fd: FormData): Promise<void> {
  await ejecutar(fd, "/mesas", async (u) => {
    const { turno, area } = await leer(fd, u);
    exigir(puedeCuentas(u), "Las pruebas las maneja la administración total.");
    await sql`DELETE FROM propuestas WHERE turno_id = ${turno.id} AND area_id = ${area.id} AND prueba`;
    return "Listo: se borraron las pruebas con sus respuestas.";
  });
}

/* ---------- pedidos de cambio ---------- */

/** La coordinación mantiene la fecha y le explica por qué. El docente tiene que responder de nuevo. */
export async function mantenerFecha(fd: FormData): Promise<void> {
  await ejecutar(fd, "/mesas", async (u) => {
    const { turno, area, ctx } = await leer(fd, u);
    const resolucion = texto(fd, "resolucion")?.slice(0, 1000);
    if (!resolucion) throw new Aviso("Escribí qué le contestás.");
    const c = await verConvocatoria(turno.id, area.id);
    const id = entero(fd, "respuesta_id");
    const de = [...c.citados, ...c.pruebas].find((x) => x.mesas.some((m) => m.estado === "cambio" && m.respuesta?.id === id));
    const mesa = de?.mesas.find((m) => m.respuesta?.id === id);
    if (!de?.propuesta || !mesa?.respuesta) throw new Aviso("Ese pedido ya no está pendiente.");
    await sql`
      UPDATE propuesta_respuestas SET resuelto_at = NOW(), resuelto_por = ${`${u.nombre} (${u.email})`}, resolucion = ${resolucion}
       WHERE id = ${mesa.respuesta.id} AND resuelto_at IS NULL
    `;
    if (!de.propuesta.prueba) {
      await registrar(u, {
        accion: "responder",
        objeto: "examen",
        objetoId: turno.id,
        areaId: area.id,
        detalle: `Contestó el pedido de cambio de ${de.propuesta.nombre}: ${mesa.respuesta.mesa}. Se mantiene la fecha.`,
      });
    }
    const salio = await mandarPropuesta(
      de.propuesta,
      [{ ...mesa, estado: "pendiente", respuesta: { ...mesa.respuesta, resolucion } }],
      { ...ctx, plazo: c.plazo },
      "resolucion"
    );
    return conAtencion(
      `Listo: quedó registrado que se mantiene la fecha.${salio ? " Le escribimos para que responda de nuevo." : ""}`,
      salio ? null : "El correo no salió: el motivo está al lado de su nombre."
    );
  });
}
