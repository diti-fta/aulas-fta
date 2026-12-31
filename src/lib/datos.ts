import { sql } from "@/lib/db";
import { ensureSchema } from "@/lib/schema";

/**
 * Lecturas de la base. Las fechas y horas se piden ya convertidas a texto
 * (to_char) para no pasar nunca por objetos Date: ver lib/fechas.ts.
 */

export type Aula = {
  id: number;
  nombre: string;
  capacidad: number;
  equipamiento: string | null;
  orden: number;
  activa: boolean;
  usos: number;
};

export type Area = {
  id: number;
  nombre: string;
  tipo: "carrera" | "secretaria";
  responsable: string | null;
  email: string | null;
  activa: boolean;
  /** Cuánto dura un examen final de la carrera si no se dice otra cosa. */
  examen_minutos: number;
  /** Cuántos vocales lleva cada mesa de examen, además de quien preside. */
  vocales: number;
  usos: number;
};

export type Materia = {
  id: number;
  area_id: number;
  area: string;
  nombre: string;
  anio: number | null;
  activa: boolean;
  usos: number;
};

export type Feriado = {
  id: number;
  fecha: string;
  nombre: string;
  tipo: "nacional" | "local" | "academico";
};

/** Un uso concreto de un aula en una fecha. */
export type Ocurrencia = {
  id: number;
  asignacion_id: number;
  fecha: string;
  hora_inicio: string;
  hora_fin: string;
  estado: "activa" | "cancelada";
  motivo: string | null;
  modificada: boolean;
  aula_id: number;
  aula: string;
  aula_habitual_id: number;
  aula_habitual: string;
  tipo: "especifica" | "recurrente";
  area_id: number;
  area: string;
  area_tipo: "carrera" | "secretaria";
  responsable: string | null;
  materia: string | null;
  /** El año de la materia en el plan de estudios, si la clase tiene materia. */
  anio: number | null;
  actividad: string | null;
  comision: string | null;
  docente: string | null;
  observaciones: string | null;
  /** Si hoy la ven los estudiantes (consulta de clases y pantalla del hall). */
  publica: boolean;
  /**
   * Lo que dice la casilla «Visible para estudiantes». Difiere de `publica` en
   * una mesa de examen que la carrera todavía no publicó.
   */
  publica_marcada: boolean;
  /** Examen final: puede compartir el aula con otros exámenes. */
  examen: boolean;
  /** Los demás integrantes de la mesa examinadora: `docente` la preside. */
  acompanantes: string | null;
  /** El llamado al que pertenece la mesa. */
  llamado_id: number | null;
  /** Reserva interna vista sin sesión: los datos ya vienen borrados. */
  oculta?: true;
};

export type Asignacion = {
  id: number;
  tipo: "especifica" | "recurrente";
  area_id: number;
  area: string;
  area_tipo: "carrera" | "secretaria";
  responsable: string | null;
  email: string | null;
  materia_id: number | null;
  materia: string | null;
  actividad: string | null;
  comision: string | null;
  docente: string | null;
  observaciones: string | null;
  /** Ver `Ocurrencia`. */
  publica: boolean;
  publica_marcada: boolean;
  examen: boolean;
  acompanantes: string | null;
  llamado_id: number | null;
  aula_id: number;
  aula: string;
  dia_semana: number | null;
  fecha_inicio: string;
  fecha_fin: string;
  hora_inicio: string;
  hora_fin: string;
  total: number;
  activas: number;
  proxima: string | null;
};

/**
 * Cómo se nombra un uso en pantalla: la materia, la actividad o las dos, y si
 * es un examen final (salvo que ya lo diga la actividad, escrita a mano).
 */
export function titulo(x: { materia: string | null; actividad: string | null; examen?: boolean }): string {
  const partes = [x.materia, x.actividad].filter(Boolean);
  if (x.examen && !/ex[aá]men/i.test(x.actividad ?? "")) partes.push("Examen final");
  return partes.join(" — ") || "Sin nombre";
}

/* ---------- catálogos ---------- */

export async function listarAulas(soloActivas = false): Promise<Aula[]> {
  await ensureSchema();
  return (await sql`
    SELECT au.id, au.nombre, au.capacidad, au.equipamiento, au.orden, au.activa,
           (SELECT COUNT(*)::int FROM asignaciones a WHERE a.aula_id = au.id)
         + (SELECT COUNT(*)::int FROM ocurrencias o WHERE o.aula_id = au.id) AS usos
      FROM aulas au
     WHERE (${soloActivas}::boolean = FALSE OR au.activa)
     ORDER BY au.orden, au.nombre
  `) as Aula[];
}

export async function listarAreas(soloActivas = false): Promise<Area[]> {
  await ensureSchema();
  return (await sql`
    SELECT ar.id, ar.nombre, ar.tipo, ar.responsable, ar.email, ar.activa, ar.examen_minutos, ar.vocales,
           (SELECT COUNT(*)::int FROM asignaciones a WHERE a.area_id = ar.id)
         + (SELECT COUNT(*)::int FROM materias m WHERE m.area_id = ar.id) AS usos
      FROM areas ar
     WHERE (${soloActivas}::boolean = FALSE OR ar.activa)
     ORDER BY CASE ar.tipo WHEN 'carrera' THEN 0 ELSE 1 END, ar.nombre
  `) as Area[];
}

export async function listarMaterias(soloActivas = false): Promise<Materia[]> {
  await ensureSchema();
  return (await sql`
    SELECT m.id, m.area_id, ar.nombre AS area, m.nombre, m.anio, m.activa,
           (SELECT COUNT(*)::int FROM asignaciones a WHERE a.materia_id = m.id) AS usos
      FROM materias m
      JOIN areas ar ON ar.id = m.area_id
     WHERE (${soloActivas}::boolean = FALSE OR (m.activa AND ar.activa))
     ORDER BY ar.nombre, m.anio NULLS LAST, m.nombre
  `) as Materia[];
}

export async function listarFeriados(desde?: string): Promise<Feriado[]> {
  await ensureSchema();
  return (await sql`
    SELECT id, to_char(fecha, 'YYYY-MM-DD') AS fecha, nombre, tipo
      FROM feriados
     WHERE (${desde ?? null}::date IS NULL OR fecha >= ${desde ?? null}::date)
     ORDER BY fecha
  `) as Feriado[];
}

/** Los feriados de un rango, por fecha. */
export async function feriadosEntre(desde: string, hasta: string): Promise<Map<string, string>> {
  await ensureSchema();
  const filas = (await sql`
    SELECT to_char(fecha, 'YYYY-MM-DD') AS fecha, nombre
      FROM feriados
     WHERE fecha BETWEEN ${desde}::date AND ${hasta}::date
  `) as { fecha: string; nombre: string }[];
  return new Map(filas.map((f) => [f.fecha, f.nombre]));
}

/* ---------- usos de aulas ---------- */

/** Si la reserva es para estudiantes: lo que se marcó o, si nada, lo que corresponde al área. */
const PUBLICA_MARCADA = `COALESCE(a.publica, ar.tipo = 'carrera')`;

/**
 * Si la ven hoy. Una mesa de examen de un llamado espera, además, a que su
 * carrera publique el turno. Las de un turno especial no se publican nunca.
 */
const PUBLICA = `(${PUBLICA_MARCADA} AND (a.llamado_id IS NULL OR EXISTS (
  SELECT 1
    FROM llamados l
    JOIN turnos t ON t.id = l.turno_id AND NOT t.especial
    JOIN turno_areas ta ON ta.turno_id = t.id AND ta.area_id = a.area_id
   WHERE l.id = a.llamado_id AND ta.publicado_at IS NOT NULL)))`;

const COLUMNAS_OCURRENCIA = `
  o.id, o.asignacion_id,
  to_char(o.fecha, 'YYYY-MM-DD') AS fecha,
  to_char(o.hora_inicio, 'HH24:MI') AS hora_inicio,
  to_char(o.hora_fin, 'HH24:MI') AS hora_fin,
  o.estado, o.motivo, o.modificada,
  o.aula_id, au.nombre AS aula,
  a.aula_id AS aula_habitual_id, auh.nombre AS aula_habitual,
  a.tipo, a.area_id, ar.nombre AS area, ar.tipo AS area_tipo, ar.responsable,
  m.nombre AS materia, m.anio, a.actividad, a.comision, a.docente, a.observaciones,
  ${PUBLICA} AS publica, ${PUBLICA_MARCADA} AS publica_marcada,
  a.examen, a.acompanantes, a.llamado_id
`;

const ORIGEN_OCURRENCIA = `
  FROM ocurrencias o
  JOIN asignaciones a ON a.id = o.asignacion_id
  JOIN aulas au ON au.id = o.aula_id
  JOIN aulas auh ON auh.id = a.aula_id
  JOIN areas ar ON ar.id = a.area_id
  LEFT JOIN materias m ON m.id = a.materia_id
`;

export async function ocurrenciasEntre(opciones: {
  desde: string;
  hasta: string;
  aulaId?: number | null;
  soloActivas?: boolean;
}): Promise<Ocurrencia[]> {
  await ensureSchema();
  return (await sql(
    `SELECT ${COLUMNAS_OCURRENCIA} ${ORIGEN_OCURRENCIA}
      WHERE o.fecha BETWEEN $1::date AND $2::date
        AND ($3::int IS NULL OR o.aula_id = $3::int)
        AND ($4::boolean = FALSE OR o.estado = 'activa')
      ORDER BY o.fecha, o.hora_inicio, au.orden, au.nombre`,
    [opciones.desde, opciones.hasta, opciones.aulaId ?? null, opciones.soloActivas ?? false]
  )) as Ocurrencia[];
}

/** Lo que está activo en esas fechas y se pisa con ese horario, en cualquier aula. */
export async function ocupacionEn(fechas: string[], inicio: string, fin: string): Promise<Ocurrencia[]> {
  if (fechas.length === 0) return [];
  await ensureSchema();
  return (await sql(
    `SELECT ${COLUMNAS_OCURRENCIA} ${ORIGEN_OCURRENCIA}
      WHERE o.estado = 'activa'
        AND o.fecha IN (SELECT (x)::date FROM jsonb_array_elements_text($1::jsonb) AS x)
        AND o.hora_inicio < $3::time
        AND o.hora_fin > $2::time
      ORDER BY au.orden, au.nombre, o.fecha, o.hora_inicio`,
    [JSON.stringify(fechas), inicio, fin]
  )) as Ocurrencia[];
}

/** Las mesas de examen de un turno: de una carrera o, sin `areaId`, de todas. */
export async function mesasDeTurno(turnoId: number, areaId: number | null = null): Promise<Ocurrencia[]> {
  await ensureSchema();
  return (await sql(
    `SELECT ${COLUMNAS_OCURRENCIA} ${ORIGEN_OCURRENCIA}
      WHERE a.llamado_id IN (SELECT l.id FROM llamados l WHERE l.turno_id = $1::int)
        AND ($2::int IS NULL OR a.area_id = $2::int)
      ORDER BY o.fecha, o.hora_inicio, au.orden, COALESCE(m.nombre, a.actividad), a.comision`,
    [turnoId, areaId]
  )) as Ocurrencia[];
}

export async function ocurrenciasDeAsignacion(id: number): Promise<Ocurrencia[]> {
  await ensureSchema();
  return (await sql(
    `SELECT ${COLUMNAS_OCURRENCIA} ${ORIGEN_OCURRENCIA}
      WHERE o.asignacion_id = $1
      ORDER BY o.fecha`,
    [id]
  )) as Ocurrencia[];
}

export async function ocurrenciaPorId(id: number): Promise<Ocurrencia | null> {
  await ensureSchema();
  const filas = (await sql(
    `SELECT ${COLUMNAS_OCURRENCIA} ${ORIGEN_OCURRENCIA} WHERE o.id = $1`,
    [id]
  )) as Ocurrencia[];
  return filas[0] ?? null;
}

/* ---------- asignaciones ---------- */

const COLUMNAS_ASIGNACION = `
  a.id, a.tipo, a.area_id, ar.nombre AS area, ar.tipo AS area_tipo,
  ar.responsable, ar.email,
  a.materia_id, m.nombre AS materia, a.actividad, a.comision, a.docente,
  a.observaciones, ${PUBLICA} AS publica, ${PUBLICA_MARCADA} AS publica_marcada,
  a.examen, a.acompanantes, a.llamado_id, a.aula_id, au.nombre AS aula, a.dia_semana,
  to_char(a.fecha_inicio, 'YYYY-MM-DD') AS fecha_inicio,
  to_char(a.fecha_fin, 'YYYY-MM-DD') AS fecha_fin,
  to_char(a.hora_inicio, 'HH24:MI') AS hora_inicio,
  to_char(a.hora_fin, 'HH24:MI') AS hora_fin,
  (SELECT COUNT(*)::int FROM ocurrencias o WHERE o.asignacion_id = a.id) AS total,
  (SELECT COUNT(*)::int FROM ocurrencias o
    WHERE o.asignacion_id = a.id AND o.estado = 'activa') AS activas,
  (SELECT to_char(MIN(o.fecha), 'YYYY-MM-DD') FROM ocurrencias o
    WHERE o.asignacion_id = a.id AND o.estado = 'activa' AND o.fecha >= $1::date) AS proxima
`;

const ORIGEN_ASIGNACION = `
  FROM asignaciones a
  JOIN areas ar ON ar.id = a.area_id
  JOIN aulas au ON au.id = a.aula_id
  LEFT JOIN materias m ON m.id = a.materia_id
`;

export async function asignacionPorId(id: number, hoy: string): Promise<Asignacion | null> {
  await ensureSchema();
  const filas = (await sql(
    `SELECT ${COLUMNAS_ASIGNACION} ${ORIGEN_ASIGNACION} WHERE a.id = $2`,
    [hoy, id]
  )) as Asignacion[];
  return filas[0] ?? null;
}

export async function listarAsignaciones(filtros: {
  hoy: string;
  areaId?: number | null;
  aulaId?: number | null;
  texto?: string | null;
  vigentes?: boolean;
  /** Sin las reservas internas: para quien mira sin sesión. */
  soloPublicas?: boolean;
}): Promise<Asignacion[]> {
  await ensureSchema();
  const texto = filtros.texto?.trim() ? `%${filtros.texto.trim()}%` : null;
  return (await sql(
    `SELECT ${COLUMNAS_ASIGNACION} ${ORIGEN_ASIGNACION}
      WHERE ($2::int IS NULL OR a.area_id = $2::int)
        AND ($3::int IS NULL OR a.aula_id = $3::int
             OR EXISTS (SELECT 1 FROM ocurrencias o
                         WHERE o.asignacion_id = a.id AND o.aula_id = $3::int))
        AND ($4::text IS NULL OR m.nombre ILIKE $4 OR a.actividad ILIKE $4
             OR a.comision ILIKE $4 OR a.docente ILIKE $4 OR a.acompanantes ILIKE $4)
        AND ($5::boolean = FALSE OR a.fecha_fin >= $1::date)
        AND ($6::boolean = FALSE OR ${PUBLICA})
      ORDER BY ar.nombre, COALESCE(m.nombre, a.actividad), a.dia_semana NULLS FIRST,
               a.hora_inicio`,
    [
      filtros.hoy,
      filtros.areaId ?? null,
      filtros.aulaId ?? null,
      texto,
      filtros.vigentes ?? false,
      filtros.soloPublicas ?? false,
    ]
  )) as Asignacion[];
}

/* ---------- lo que ve quien no ingresó ---------- */

/**
 * Una reserva interna vista desde afuera: que el aula está ocupada y en qué
 * horario, sin decir qué es ni de quién. Se borra en el servidor, así que el
 * detalle no llega nunca al navegador.
 */
function sinDetalle(u: Ocurrencia): Ocurrencia {
  return {
    ...u,
    area_id: 0,
    area: "Uso institucional",
    area_tipo: "secretaria",
    responsable: null,
    materia: null,
    anio: null,
    actividad: "Reservado",
    comision: null,
    docente: null,
    acompanantes: null,
    observaciones: null,
    motivo: null,
    examen: false,
    llamado_id: null,
    oculta: true,
  };
}

/**
 * Los usos tal como los puede ver quien mira. Con sesión, todo. Sin sesión,
 * las reservas internas activas quedan como «Reservado» (para que nadie crea
 * que el aula está libre) y las suspendidas no se muestran.
 */
export function segunQuienMira(usos: Ocurrencia[], conSesion: boolean): Ocurrencia[] {
  if (conSesion) return usos;
  return usos.filter((u) => u.publica || u.estado === "activa").map((u) => (u.publica ? u : sinDetalle(u)));
}
