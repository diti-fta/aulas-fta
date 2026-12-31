"use server";

import { exigirUsuario } from "@/lib/auth";
import { leerClaveDeVocales, paraRevisar } from "@/lib/avisos";
import { avisarCambio } from "@/lib/cache";
import { mesasDeTurno } from "@/lib/datos";
import { sql } from "@/lib/db";
import { Aviso, entero, mensajeDeError } from "@/lib/formularios";
import { nombreDeMesa } from "@/lib/mesas";
import { puedeArea, type Usuario } from "@/lib/permisos";
import { registrar } from "@/lib/registro";
import { ensureSchema } from "@/lib/schema";
import { listarTurnos } from "@/lib/turnos";

/**
 * Dejar así una mesa con un aviso que ya se tuvo en cuenta, o volver a
 * mostrarlo. No cambia nada de la mesa.
 */

export type ResultadoAviso = { error: string } | null;

type Elegido = {
  asignacion_id: number;
  area_id: number;
  nombre: string;
  texto: string;
  /** Una por carrera a cargo de la cuenta. */
  filas: { clave: string; area_id: number; asignacion_id: number; con_id: number | null }[];
};

/**
 * Los avisos de un formulario. Se vuelven a buscar en el momento: solo cuentan
 * los que siguen estando, y por las carreras que maneja la cuenta.
 */
async function leerAvisos(fd: FormData, u: Usuario): Promise<Elegido[]> {
  const turnoId = entero(fd, "turno_id");
  const turno = (await listarTurnos()).find((t) => t.id === turnoId);
  if (!turno) throw new Aviso("Ese turno de examen ya no existe.");
  const todas = await mesasDeTurno(turno.id);
  const mias = new Map(todas.filter((m) => puedeArea(u, m.area_id)).map((m) => [m.asignacion_id, m]));

  const claves = new Set(fd.getAll("clave").filter((c): c is string => typeof c === "string"));
  const observaciones = paraRevisar([...mias.values()], todas, turno, { vistos: new Map() });
  // Las mesas que se toman juntas repiten el aviso: con decidirlo una vez alcanza.
  const grupos = new Set(observaciones.flatMap((o) => o.pares).filter((p) => claves.has(p.clave)).map((p) => p.grupo));

  const elegidos: Elegido[] = observaciones.flatMap(({ asignacion_id, area_id, texto, pares }) => {
    const suyos = pares.filter((p) => grupos.has(p.grupo));
    if (suyos.length === 0) return [];
    const filas = suyos.flatMap(({ clave, con }) =>
      [...new Set([area_id, con?.area_id ?? area_id])]
        .filter((id) => puedeArea(u, id))
        .map((id) => ({ clave, area_id: id, asignacion_id, con_id: con?.asignacion_id ?? null }))
    );
    return [{ asignacion_id, area_id, nombre: nombreDeMesa(mias.get(asignacion_id)!), texto, filas }];
  });
  for (const clave of claves) {
    const v = leerClaveDeVocales(clave);
    const mesa = v && mias.get(v.asignacion_id);
    if (!v || !mesa) continue;
    const { asignacion_id, area_id } = mesa;
    elegidos.push({
      asignacion_id, area_id, nombre: nombreDeMesa(mesa),
      texto: v.tiene === 0 ? "No tiene vocales." : `Tiene ${v.tiene} de ${v.lleva} vocales.`,
      filas: [{ clave, area_id, asignacion_id, con_id: null }],
    });
  }
  if (elegidos.length === 0) throw new Aviso("Ese aviso ya no está: algo de esas mesas cambió. Actualizá la página.");
  return elegidos;
}

async function cambiar(
  fd: FormData,
  accion: string,
  detalle: (e: Elegido) => string,
  guardar: (u: Usuario, filas: string) => Promise<unknown[]>
): Promise<ResultadoAviso> {
  try {
    const u = await exigirUsuario();
    await ensureSchema();
    const elegidos = await leerAvisos(fd, u);
    const filas = [...new Map(elegidos.flatMap((e) => e.filas).map((f) => [`${f.area_id} ${f.clave}`, f])).values()];
    const cambiadas = new Set(((await guardar(u, JSON.stringify(filas))) as { clave: string }[]).map((f) => f.clave));
    await Promise.all(
      elegidos
        .filter((e) => e.filas.some((f) => cambiadas.has(f.clave)))
        .map((e) => registrar(u, { accion, objeto: "asignacion", objetoId: e.asignacion_id, areaId: e.area_id, detalle: detalle(e) }))
    );
    avisarCambio();
    return null;
  } catch (error) {
    return { error: mensajeDeError(error) };
  }
}

export async function dejarAsi(_prev: ResultadoAviso, fd: FormData): Promise<ResultadoAviso> {
  return cambiar(
    fd,
    "dejar_asi",
    (e) => `Decidió dejar así «${e.nombre}», con este aviso: ${e.texto}`,
    (u, filas) => sql`
      INSERT INTO avisos_vistos (clave, area_id, asignacion_id, con_id, usuario)
      SELECT n.clave, n.area_id, n.asignacion_id, n.con_id, ${u.nombre}
        FROM jsonb_to_recordset(${filas}::jsonb) AS n(clave text, area_id int, asignacion_id int, con_id int)
      ON CONFLICT DO NOTHING
      RETURNING clave
    ` as Promise<unknown[]>
  );
}

export async function volverAMostrar(_prev: ResultadoAviso, fd: FormData): Promise<ResultadoAviso> {
  return cambiar(
    fd,
    "volver_a_mostrar",
    (e) => `Volvió a mostrar un aviso de «${e.nombre}»: ${e.texto}`,
    (_u, filas) => sql`
      DELETE FROM avisos_vistos v
       USING jsonb_to_recordset(${filas}::jsonb) AS n(clave text, area_id int)
       WHERE v.clave = n.clave AND v.area_id = n.area_id
      RETURNING v.clave
    ` as Promise<unknown[]>
  );
}
