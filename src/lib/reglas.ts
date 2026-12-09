import { sql } from "@/lib/db";
import { ensureSchema } from "@/lib/schema";
import {
  DURACION_MINIMA_MIN,
  HORA_APERTURA,
  HORA_CIERRE,
  esHora,
  fechaConDia,
  minutos,
} from "@/lib/fechas";

/**
 * Las reglas del sistema, en un solo lugar:
 *
 * - Dos usos del mismo aula no se pueden pisar. Nunca. (La base también lo
 *   impide: ver la restricción de `ocurrencias` en schema-statements.mjs.)
 * - Se usa de lunes a sábado, entre HORA_APERTURA y HORA_CIERRE.
 * - Cada uso dura por lo menos DURACION_MINIMA_MIN minutos.
 * - No se asigna en feriados ni en fechas que ya pasaron.
 */

/** Un pedido de aula: qué aula, qué día y de qué hora a qué hora. */
export type Franja = {
  fecha: string;
  aula_id: number;
  hora_inicio: string;
  hora_fin: string;
};

/** Lo que ya ocupa el aula en una franja pedida. */
export type Choque = {
  ocurrencia_id: number;
  asignacion_id: number;
  fecha: string;
  hora_inicio: string;
  hora_fin: string;
  aula: string;
  materia: string | null;
  actividad: string | null;
  comision: string | null;
  area: string;
  responsable: string | null;
};

/** Devuelve el problema con el horario, o null si está bien. */
export function problemaDeHorario(inicio: unknown, fin: unknown): string | null {
  if (!esHora(inicio) || !esHora(fin)) return "Falta el horario de inicio o de fin.";
  if (minutos(inicio) < minutos(HORA_APERTURA) || minutos(fin) > minutos(HORA_CIERRE)) {
    return `El edificio se usa de ${HORA_APERTURA} a ${HORA_CIERRE}.`;
  }
  if (minutos(fin) <= minutos(inicio)) return "La hora de fin tiene que ser posterior a la de inicio.";
  if (minutos(fin) - minutos(inicio) < DURACION_MINIMA_MIN) {
    return `Cada uso dura por lo menos ${DURACION_MINIMA_MIN} minutos.`;
  }
  return null;
}

/**
 * Lo que choca con alguna de las franjas pedidas. `ignorar` son ocurrencias
 * que no cuentan: las que se están moviendo, que no chocan consigo mismas.
 */
export async function buscarChoques(franjas: Franja[], ignorar: number[] = []): Promise<Choque[]> {
  if (franjas.length === 0) return [];
  await ensureSchema();
  return (await sql(
    `SELECT DISTINCT ON (o.fecha, o.hora_inicio, o.id)
            o.id AS ocurrencia_id, o.asignacion_id,
            to_char(o.fecha, 'YYYY-MM-DD') AS fecha,
            to_char(o.hora_inicio, 'HH24:MI') AS hora_inicio,
            to_char(o.hora_fin, 'HH24:MI') AS hora_fin,
            au.nombre AS aula, m.nombre AS materia, a.actividad, a.comision,
            ar.nombre AS area, ar.responsable
       FROM jsonb_to_recordset($1::jsonb)
            AS p(fecha date, aula_id int, hora_inicio time, hora_fin time)
       JOIN ocurrencias o
         ON o.aula_id = p.aula_id
        AND o.fecha = p.fecha
        AND o.estado = 'activa'
        AND o.hora_inicio < p.hora_fin
        AND o.hora_fin > p.hora_inicio
       JOIN asignaciones a ON a.id = o.asignacion_id
       JOIN aulas au ON au.id = o.aula_id
       JOIN areas ar ON ar.id = a.area_id
       LEFT JOIN materias m ON m.id = a.materia_id
      WHERE o.id NOT IN (SELECT (x)::int FROM jsonb_array_elements_text($2::jsonb) AS x)
      ORDER BY o.fecha, o.hora_inicio, o.id`,
    [JSON.stringify(franjas), JSON.stringify(ignorar)]
  )) as Choque[];
}

/** Una línea legible por choque, para los mensajes de error. */
export function describirChoque(c: Choque): string {
  const que = c.materia && c.actividad ? `${c.materia} — ${c.actividad}` : c.materia ?? c.actividad;
  const comision = c.comision ? ` (com. ${c.comision})` : "";
  return `${fechaConDia(c.fecha)} ${c.hora_inicio}–${c.hora_fin}: ${c.aula} ya está ocupada por ${que}${comision}, de ${c.area}`;
}
