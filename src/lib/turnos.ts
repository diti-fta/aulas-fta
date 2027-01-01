import { exigir } from "@/lib/auth";
import { sql } from "@/lib/db";
import { Aviso, entero } from "@/lib/formularios";
import { puedeArea, type Usuario } from "@/lib/permisos";
import { ensureSchema } from "@/lib/schema";

/** Los turnos de examen, sus llamados y lo que cada carrera publicó. */

export type Llamado = {
  id: number;
  turno_id: number;
  numero: number;
  inscripcion_desde: string | null;
  inscripcion_hasta: string | null;
  mesas_desde: string;
  mesas_hasta: string;
};

export type Turno = {
  id: number;
  nombre: string;
  /** Mayo y septiembre: reservan aulas, pero sus mesas no se publican. */
  especial: boolean;
  /** Siempre hay al menos uno, en orden. */
  llamados: Llamado[];
  /** Cuántas mesas tiene, de todas las carreras. */
  mesas: number;
};

/** Los turnos, del más viejo al más nuevo. */
export async function listarTurnos(): Promise<Turno[]> {
  await ensureSchema();
  const filas = (await sql`
    SELECT t.nombre, t.especial, l.id, l.turno_id, l.numero,
           to_char(l.inscripcion_desde, 'YYYY-MM-DD') AS inscripcion_desde,
           to_char(l.inscripcion_hasta, 'YYYY-MM-DD') AS inscripcion_hasta,
           to_char(l.mesas_desde, 'YYYY-MM-DD') AS mesas_desde,
           to_char(l.mesas_hasta, 'YYYY-MM-DD') AS mesas_hasta,
           (SELECT COUNT(*)::int FROM asignaciones a WHERE a.llamado_id = l.id) AS mesas
      FROM llamados l
      JOIN turnos t ON t.id = l.turno_id
     ORDER BY l.mesas_desde
  `) as (Llamado & { nombre: string; especial: boolean; mesas: number })[];

  const turnos = new Map<number, Turno>();
  for (const { nombre, especial, mesas, ...llamado } of filas) {
    const turno = turnos.get(llamado.turno_id);
    if (turno) {
      turno.llamados.push(llamado);
      turno.mesas += mesas;
    } else {
      turnos.set(llamado.turno_id, { id: llamado.turno_id, nombre, especial, llamados: [llamado], mesas });
    }
  }
  return [...turnos.values()];
}

export const ultimaFecha = (t: Pick<Turno, "llamados">) => t.llamados[t.llamados.length - 1].mesas_hasta;

/** El turno que toca: el que está en curso, el próximo o, si no hay más, el último. */
export function turnoActual(turnos: Turno[], hoy: string): Turno | null {
  return turnos.find((t) => ultimaFecha(t) >= hoy) ?? turnos[turnos.length - 1] ?? null;
}

export type Publicacion = { area_id: number; publicado_ms: number | null; notas: string | null };

/** Qué publicó y qué escribió cada carrera para un turno. */
export async function publicacionesDe(turnoId: number): Promise<Map<number, Publicacion>> {
  await ensureSchema();
  const filas = (await sql`
    SELECT area_id, (EXTRACT(EPOCH FROM publicado_at) * 1000)::float8 AS publicado_ms, notas
      FROM turno_areas WHERE turno_id = ${turnoId}
  `) as Publicacion[];
  return new Map(filas.map((f) => [f.area_id, f]));
}

/** El llamado en el que cae una fecha, y si esa carrera ya publicó sus mesas. */
export async function llamadoEn(fecha: string, areaId: number) {
  await ensureSchema();
  const [fila] = (await sql`
    SELECT l.id, l.numero, t.nombre AS turno, t.especial, (ta.publicado_at IS NOT NULL) AS publicado
      FROM llamados l
      JOIN turnos t ON t.id = l.turno_id
      LEFT JOIN turno_areas ta ON ta.turno_id = t.id AND ta.area_id = ${areaId}
     WHERE ${fecha}::date BETWEEN l.mesas_desde AND l.mesas_hasta
     ORDER BY l.id LIMIT 1
  `) as { id: number; numero: number; turno: string; especial: boolean; publicado: boolean }[];
  return fila ?? null;
}

/** Que no sorprenda que una mesa recién cargada no aparezca en la vista de estudiantes. */
export function avisoSinPublicar(l: { especial: boolean; publicado: boolean; turno: string }): string | null {
  if (l.especial) return `Es del turno especial «${l.turno}»: no se publica para estudiantes.`;
  if (l.publicado) return null;
  return `Los estudiantes la van a ver cuando la carrera publique sus mesas de «${l.turno}», en la pestaña Exámenes.`;
}

/** El turno y la carrera de un formulario, si existen y la cuenta puede tocarla. */
export async function turnoYCarrera(
  fd: FormData,
  u: Usuario
): Promise<{ turno: Turno; area: { id: number; nombre: string; examen_minutos: number } }> {
  const turnoId = entero(fd, "turno_id");
  const turno = (await listarTurnos()).find((t) => t.id === turnoId);
  if (!turno) throw new Aviso("Ese turno de examen ya no existe.");
  const [area] = (await sql`
    SELECT id, nombre, examen_minutos FROM areas WHERE id = ${entero(fd, "area_id")} AND tipo = 'carrera'
  `) as { id: number; nombre: string; examen_minutos: number }[];
  if (!area) throw new Aviso("Elegí la carrera.");
  exigir(puedeArea(u, area.id), `Las mesas de ${area.nombre} las maneja quien tiene a cargo esa carrera.`);
  return { turno, area };
}
