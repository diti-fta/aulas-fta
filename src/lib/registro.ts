import { sql } from "@/lib/db";
import { ensureSchema } from "@/lib/schema";
import { ZONA } from "@/lib/fechas";

/**
 * El registro de cambios: quién creó, modificó, movió, suspendió o borró
 * cada cosa, y cuándo. Cada acción de escritura anota una línea al terminar
 * bien. `detalle` es una frase lista para leer.
 */

export type Objeto = "asignacion" | "aula" | "area" | "materia" | "feriado" | "usuario" | "google" | "examen" | "docente";

export const OBJETOS: { valor: Objeto; nombre: string }[] = [
  { valor: "asignacion", nombre: "Clases y asignaciones" },
  { valor: "examen", nombre: "Turnos y mesas de examen" },
  { valor: "docente", nombre: "Docentes" },
  { valor: "materia", nombre: "Materias" },
  { valor: "aula", nombre: "Aulas" },
  { valor: "feriado", nombre: "Feriados" },
  { valor: "area", nombre: "Carreras y áreas" },
  { valor: "usuario", nombre: "Cuentas" },
  { valor: "google", nombre: "Google Calendar" },
];

/** `id` es NULL para un docente, que responde sin tener cuenta. */
export type Autor = { id: number | null; nombre: string; email: string };

export type Entrada = {
  accion: string;
  objeto: Objeto;
  objetoId?: number | null;
  areaId?: number | null;
  detalle: string;
};

/**
 * Anota un cambio que ya se hizo. Si la anotación falla, el cambio queda
 * hecho igual: se avisa en los logs en vez de decirle a la persona que no
 * se guardó algo que sí se guardó.
 */
export async function registrar(autor: Autor, e: Entrada): Promise<void> {
  try {
    await sql`
      INSERT INTO registro (usuario_id, usuario, accion, objeto, objeto_id, area_id, detalle)
      VALUES (${autor.id}, ${`${autor.nombre} (${autor.email})`}, ${e.accion}, ${e.objeto},
              ${e.objetoId ?? null}::int, ${e.areaId ?? null}::int, ${e.detalle})
    `;
  } catch (error) {
    console.error("No se pudo anotar el cambio en el registro", e, error);
  }
}

export type LineaRegistro = {
  id: number;
  ms: number;
  usuario_id: number | null;
  usuario: string;
  accion: string;
  objeto: Objeto;
  objeto_id: number | null;
  detalle: string;
};

const COLUMNAS = `
  id, (EXTRACT(EPOCH FROM momento) * 1000)::float8 AS ms,
  usuario_id, usuario, accion, objeto, objeto_id, detalle
`;

export async function listarRegistro(filtros: {
  usuarioId?: number | null;
  objeto?: Objeto | null;
  limite?: number;
}): Promise<LineaRegistro[]> {
  await ensureSchema();
  return (await sql(
    `SELECT ${COLUMNAS}
       FROM registro
      WHERE ($1::int IS NULL OR usuario_id = $1::int)
        AND ($2::text IS NULL OR objeto = $2::text)
      ORDER BY momento DESC, id DESC
      LIMIT $3::int`,
    [filtros.usuarioId ?? null, filtros.objeto ?? null, filtros.limite ?? 300]
  )) as LineaRegistro[];
}

/** La historia de una cosa, de lo más nuevo a lo más viejo. */
export async function historialDe(objeto: Objeto, id: number): Promise<LineaRegistro[]> {
  await ensureSchema();
  return (await sql(
    `SELECT ${COLUMNAS} FROM registro
      WHERE objeto = $1 AND objeto_id = $2::int
      ORDER BY momento DESC, id DESC`,
    [objeto, id]
  )) as LineaRegistro[];
}

/** «10/12/2026 14:35», en hora de Córdoba. */
export function momentoLegible(ms: number | null | undefined): string {
  if (ms === null || ms === undefined) return "—";
  return new Intl.DateTimeFormat("es-AR", {
    timeZone: ZONA,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  })
    .format(new Date(Number(ms)))
    .replace(",", "");
}
