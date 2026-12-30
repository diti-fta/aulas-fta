/**
 * Utilidades de la consulta pública de clases (/clases). No importa nada de
 * la base: también la usan componentes que corren en el navegador.
 */

/** La carrera y el año que recuerda el teléfono, como «hoteleria:2» o «todas:». */
export const COOKIE_FILTROS = "aulas_clases";

/**
 * Tope de días por consulta. Alcanza para un mes o un turno de exámenes
 * completo y mantiene la página liviana en el celular, aun sin filtrar.
 */
export const MAX_DIAS = 31;

export function sinTildes(texto: string): string {
  return texto.normalize("NFD").replace(/[̀-ͯ]/g, "");
}

/** Para buscar sin que importen mayúsculas ni tildes. */
export function normalizar(texto: string): string {
  return sinTildes(texto).toLowerCase().replace(/\s+/g, " ").trim();
}

/** «TU en Hotelería» → «Hotelería». */
export function nombreCorto(carrera: string): string {
  return carrera.replace(/^TU en /, "");
}

/**
 * «TU en Gestión de Viajes y Turismo» → «gestion-de-viajes-y-turismo». Va en
 * la dirección en lugar del número de la base: así un QR impreso se lee y
 * sigue andando aunque la base se vuelva a armar.
 */
export function slugCarrera(nombre: string): string {
  return normalizar(nombreCorto(nombre))
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** «(2° año)» o «(1° y 2° año)» en la actividad, como vino la carga provisoria de 2027. */
const MARCA_ANIO = /\s*\(([^()]*\d\s*[°º][^()]*año)\s*\)/i;

/**
 * Los años de una clase: el de su materia si tiene una del catálogo. Si no,
 * los que figuren en la actividad: la carga provisoria del 1° cuatrimestre
 * 2027 no vinculó materias y trae el año escrito así, «Inglés (2° año)» o
 * «Francés (1° y 2° año)». Vacío si no se sabe.
 */
export function aniosDeClase(u: { anio: number | null; actividad: string | null }): number[] {
  if (u.anio) return [u.anio];
  const marca = u.actividad?.match(MARCA_ANIO)?.[1];
  if (!marca) return [];
  return [...marca.matchAll(/(\d)\s*[°º]/g)].map((m) => Number(m[1]));
}

/** «2° año», «1° y 2° año», «1°, 2° y 3° año». */
export function textoDeAnios(anios: number[]): string {
  const partes = anios.map((a) => `${a}°`);
  const ultimo = partes.pop();
  return `${partes.length ? `${partes.join(", ")} y ` : ""}${ultimo} año`;
}

/**
 * Las comisiones de una mesa o clase que junta a varias: «1 y 2», «C1-C2-C3»,
 * «1 a 6», «A y B». «C1» y «1» son la misma. Lo que no se entiende queda como
 * está escrito, como una sola.
 */
export function comisionesDe(texto: string | null): string[] {
  const escrito = texto?.trim();
  if (!escrito) return [];
  const desdeHasta = (de: string, a: string) =>
    Array.from({ length: Math.max(0, Math.min(Number(a), 30) - Number(de) + 1) }, (_, i) => Number(de) + i).join(" ");
  const partes = escrito
    .replace(/^C?(\d{1,2})\s*[-–]\s*C?(\d{1,2})$/i, (_, de, a) => desdeHasta(de, a))
    .replace(/\bC?(\d{1,2})\s+al?\s+C?(\d{1,2})\b/gi, (_, de, a) => desdeHasta(de, a))
    .split(/[\s,;/+–-]+/)
    .filter((p) => p && !/^[yYe]$/.test(p)); // La «E» mayúscula es una comisión.
  if (partes.length === 0 || !partes.every((p) => /^(C?\d{1,2}|[A-Z])$/i.test(p))) return [escrito];
  return [...new Set(partes.map((p) => p.toUpperCase().replace(/^C(?=\d)/, "")))];
}

/** Las comisiones que aparecen en una lista, para elegir una. */
export function comisionesEn(lista: { comision: string | null }[]): string[] {
  return [...new Set(lista.flatMap((x) => comisionesDe(x.comision)))].sort((a, b) =>
    a.localeCompare(b, "es", { numeric: true })
  );
}

type DeUnaMateria = { materia: string | null; actividad: string | null; anio: number | null; comision: string | null };
const materiaDe = (m: DeUnaMateria) => `${m.materia ?? m.actividad}|${m.anio}`;

/**
 * Las comisiones para elegir cuando no todas las materias se dividen igual. En
 * Viajes y Turismo, por ejemplo, casi todas van en 1, 2 y 3, pero los idiomas
 * van de la A a la G: se ofrecen las de la división que usan más materias.
 */
export function comisionesPrincipales(lista: DeUnaMateria[]): string[] {
  const esNumero = (c: string) => /^\d+$/.test(c);
  const todas = comisionesEn(lista);
  const cuantas = (numero: boolean) =>
    new Set(lista.filter((m) => comisionesDe(m.comision).some((c) => esNumero(c) === numero)).map(materiaDe)).size;
  const [conNumero, sinNumero] = [cuantas(true), cuantas(false)];
  if (conNumero === 0 || sinNumero === 0) return todas;
  return todas.filter((c) => esNumero(c) === conNumero >= sinNumero);
}

/**
 * Para filtrar por comisión sin esconder nada propio: si una materia no tiene
 * ninguna mesa para esa comisión es porque se divide de otra forma, y van todas.
 */
export function filtroDeComision(lista: DeUnaMateria[], comision: string) {
  const esDeEsa = (m: DeUnaMateria) => comisionesDe(m.comision).includes(comision);
  const conEsa = new Set(lista.filter(esDeEsa).map(materiaDe));
  return {
    seVe: (m: DeUnaMateria) => !m.comision || esDeEsa(m) || !conEsa.has(materiaDe(m)),
    esDeOtra: (m: DeUnaMateria) => Boolean(m.comision) && !esDeEsa(m),
  };
}

/** El nombre sin el «(2° año)», que ya se muestra aparte. */
export function sinMarcaDeAnio(texto: string): string {
  return texto.replace(MARCA_ANIO, "").trim();
}
