import { sql } from "@/lib/db";
import { ensureSchema } from "@/lib/schema";
import { normalizar } from "@/lib/clases";
import { personasDe } from "@/lib/mesas";

/**
 * El listado de docentes con su correo, y cómo se reconoce a cada uno por lo
 * que dice una mesa: «Pérez», «Pérez, Ana» o «Pérez, A.».
 */

export type Docente = { id: number; nombre: string; email: string };

export async function listarDocentes(): Promise<Docente[]> {
  await ensureSchema();
  const filas = (await sql`SELECT id, nombre, email FROM docentes`) as Docente[];
  return filas.sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
}

const partes = (x: string) => normalizar(x).split(/[^\p{L}]+/u).filter(Boolean);

/** Cómo se guarda un nombre escrito en una mesa: sin tildes, comas ni mayúsculas. */
export const claveDeNombre = (escrito: string) => partes(escrito).join(" ");

/**
 * Los docentes que pueden ser esa persona. En el listado el orden no es fijo
 * («Ana Pérez», «Pérez Ana»), así que se comparan las palabras sueltas: las del
 * apellido tienen que estar todas, y de los nombres alcanza con la inicial.
 * Uno solo: es ese. Varios o ninguno: lo elige la coordinación.
 */
export function candidatos<D extends { nombre: string }>(escrito: string, docentes: D[]): D[] {
  const [antes, despues] = escrito.split(",");
  const apellido = partes(despues === undefined ? escrito : antes);
  const nombres = partes(despues ?? "");
  if (apellido.length === 0) return [];
  return docentes.filter((d) => {
    const suyas = partes(d.nombre);
    return (
      apellido.every((p) => suyas.includes(p)) &&
      nombres.every((n) => suyas.some((p) => p === n || (n.length === 1 && p[0] === n && !apellido.includes(p))))
    );
  });
}

export type NombreEnMesas = {
  escrito: string;
  /** En cuántas mesas figura. */
  mesas: number;
  /** Quién es. NULL: falta aclararlo, o es de afuera. */
  docente: Docente | null;
  /** No es docente de la facultad: no se le escribe. */
  externo: boolean;
  /** Lo aclaró la coordinación (se puede deshacer). */
  aclarado: boolean;
  /** Los que podrían ser, si hay dudas. */
  candidatos: Docente[];
};

type ConPersonas = { docente: string | null; acompanantes: string | null };

/** Todos los nombres que figuran en las mesas de una carrera, y quién es cada uno. */
export async function nombresEnMesas(areaId: number, mesas: ConPersonas[], docentes: Docente[]): Promise<Map<string, NombreEnMesas>> {
  const aclarados = new Map(
    ((await sql`SELECT escrito, docente_id FROM docente_nombres WHERE area_id = ${areaId}`) as {
      escrito: string;
      docente_id: number | null;
    }[]).map((f) => [f.escrito, f.docente_id])
  );
  const porId = new Map(docentes.map((d) => [d.id, d]));
  const salida = new Map<string, NombreEnMesas>();
  for (const m of mesas) {
    for (const escrito of new Set(personasDe(m.docente, m.acompanantes))) {
      const clave = claveDeNombre(escrito);
      if (!clave) continue;
      const ya = salida.get(clave);
      if (ya) {
        ya.mesas += 1;
        continue;
      }
      const aclarado = aclarados.has(clave);
      const elegido = aclarados.get(clave) ?? null;
      const posibles = aclarado ? [] : candidatos(escrito, docentes);
      salida.set(clave, {
        escrito,
        mesas: 1,
        docente: aclarado ? (elegido === null ? null : porId.get(elegido) ?? null) : posibles.length === 1 ? posibles[0] : null,
        externo: aclarado && elegido === null,
        aclarado,
        candidatos: posibles.length > 1 ? posibles : [],
      });
    }
  }
  return new Map([...salida].sort(([a], [b]) => a.localeCompare(b, "es")));
}

/** «Nombre Apellido <tab> correo», un docente por renglón: así sale de una planilla. */
export function leerListado(texto: string): { docentes: { nombre: string; email: string }[]; ilegibles: string[] } {
  const docentes = new Map<string, { nombre: string; email: string }>();
  const ilegibles: string[] = [];
  for (const renglon of texto.split(/\r?\n/)) {
    if (!renglon.trim()) continue;
    const correo = renglon.match(/[^\s<>;,|]+@[^\s<>;,|]+\.[^\s<>;,|]+/)?.[0];
    const nombre = correo && renglon.replace(correo, " ").replace(/[<>;|\t]+/g, " ").replace(/\s+/g, " ").replace(/^[\s,]+|[\s,]+$/g, "");
    if (!correo || !nombre || !/\p{L}/u.test(nombre)) ilegibles.push(renglon.trim().slice(0, 80));
    else docentes.set(correo.toLowerCase(), { nombre: nombre.replace(/´|`/g, "’"), email: correo.toLowerCase() });
  }
  return { docentes: [...docentes.values()], ilegibles };
}
