import type { Celda, Columna, Hoja } from "@/lib/xlsx";
import type { Llamado, Turno } from "@/lib/turnos";
import { fechaDeExcel, horaDeExcel } from "@/lib/xlsx";
import { aniosDeClase, comisionesDe, nombreCorto, normalizar, sinMarcaDeAnio } from "@/lib/clases";
import {
  DURACION_MINIMA_EXAMEN_MIN,
  HORA_APERTURA,
  HORA_CIERRE,
  capitalizar,
  diaSemana,
  esFecha,
  esHora,
  fechaConDia,
  fechaCorta,
  finDeExamen,
  minutos,
} from "@/lib/fechas";

/**
 * Las mesas de examen que llegan en un Excel: cómo se leen las columnas, cómo
 * se reconocen la materia y el aula, y qué se revisa antes de cargar. Son
 * funciones puras: los datos de la base se los pasa quien las llama.
 */

/* ====================================================================== */
/* Las columnas                                                            */
/* ====================================================================== */

export const COLUMNAS_MESAS: Columna[] = [
  { titulo: "Llamado", ancho: 9 },
  { titulo: "Año", ancho: 6 },
  { titulo: "Comisión", ancho: 10 },
  { titulo: "Materia", ancho: 52 },
  { titulo: "Detalle", ancho: 14 },
  { titulo: "Fecha", ancho: 12, tipo: "fecha" },
  { titulo: "Hora", ancho: 8, tipo: "hora" },
  { titulo: "Hasta", ancho: 8, tipo: "hora" },
  { titulo: "Aula", ancho: 20 },
  { titulo: "Presidente", ancho: 28 },
  { titulo: "Acompañantes", ancho: 32 },
  { titulo: "Observaciones", ancho: 30 },
];

type Campo =
  | "llamado" | "anio" | "comision" | "materia" | "detalle" | "fecha" | "hora" | "hasta"
  | "aula" | "presidente" | "acompanantes" | "observaciones";

/** Los títulos que se reconocen, ya sin tildes ni mayúsculas. */
const TITULOS: [Campo, RegExp][] = [
  ["llamado", /^llamado/],
  ["anio", /^ano\b/],
  ["comision", /^com(ision)?\.?$/],
  ["materia", /^(materia|asignatura|espacio curricular|unidad curricular)/],
  ["detalle", /^(detalle|idioma)/],
  ["hasta", /^(hasta|fin\b|hora (de )?fin|termina)/],
  ["fecha", /^(fecha|dia$)/],
  ["hora", /^(hora|horario|desde$)/],
  ["aula", /\baula|^modalidad|^lugar/],
  ["presidente", /^(presidente|titular|docente titular)/],
  ["acompanantes", /^(acompanante|vocal)/],
  ["observaciones", /^(observacion|nota|comentario|aclaracion)/],
];

const campoDe = (celda: Celda | undefined): Campo | null => {
  if (typeof celda !== "string") return null;
  const titulo = normalizar(celda);
  return TITULOS.find(([, patron]) => patron.test(titulo))?.[0] ?? null;
};

/** Una fila del Excel, sin interpretar. */
export type FilaCruda = { donde: string; celdas: Partial<Record<Campo, Celda>> };

/**
 * Busca los títulos en cada hoja y devuelve lo que hay debajo. Tolera filas
 * de título arriba, títulos en dos renglones y secciones en el medio, que es
 * como suelen venir las listas. `sinCompletar` son las materias sin fecha,
 * hora ni aula: las del modelo que nadie llenó.
 */
export function filasDeMesas(hojas: Hoja[]): { filas: FilaCruda[]; sinCompletar: number } | null {
  const filas: FilaCruda[] = [];
  let sinCompletar = 0;
  let encontro = false;

  for (const hoja of hojas) {
    const inicio = hoja.filas.slice(0, 30).findIndex((f) => {
      const campos = f.map(campoDe);
      return campos.includes("fecha") && campos.includes("materia");
    });
    if (inicio < 0) continue;
    encontro = true;

    const abajo = hoja.filas[inicio + 1] ?? [];
    const ancho = Math.max(hoja.filas[inicio].length, abajo.length);
    const columnas = Array.from({ length: ancho }, (_, c) => campoDe(hoja.filas[inicio][c]) ?? campoDe(abajo[c]));

    hoja.filas.slice(inicio + 1).forEach((f, i) => {
      const celdas: FilaCruda["celdas"] = {};
      columnas.forEach((campo, c) => {
        const valor = f[c] ?? null;
        if (!campo || valor === null) return;
        // Dos columnas de vocales van juntas; para lo demás vale la primera.
        if (celdas[campo] === undefined) celdas[campo] = valor;
        else if (campo === "acompanantes") celdas[campo] = `${celdas[campo]}; ${valor}`;
      });
      // Los títulos repetidos, los separadores y lo que quedó en blanco.
      // Ojo: una materia también se puede llamar «Materia optativa».
      if (campoDe(celdas.fecha) === "fecha") return;
      if (campoDe(celdas.materia) === "materia" && celdas.fecha === undefined && typeof celdas.hora !== "number") return;
      if (celdas.materia === undefined && celdas.hora === undefined) return;
      if (celdas.fecha === undefined && celdas.hora === undefined && celdas.aula === undefined) {
        sinCompletar++;
        return;
      }
      const n = inicio + i + 2;
      filas.push({ donde: hojas.length > 1 ? `${hoja.nombre}, fila ${n}` : `Fila ${n}`, celdas });
    });
  }
  return encontro ? { filas, sinCompletar } : null;
}

/* ====================================================================== */
/* Interpretar cada celda                                                  */
/* ====================================================================== */

const dos = (n: number | string) => String(n).padStart(2, "0");
const comoTexto = (v: Celda | undefined): string | null => (v === null || v === undefined ? null : String(v).trim() || null);

/** Una fecha escrita de cualquier forma habitual. Si no dice el año, es el del turno. */
export function leerFechaDeCelda(v: Celda | undefined, anioDelTurno: string): string | null {
  if (typeof v === "number") return v > 20000 && v < 80000 ? fechaDeExcel(v) : null;
  const texto = comoTexto(v);
  if (!texto) return null;
  const iso = texto.match(/^(\d{4})-(\d{2})-(\d{2})/);
  const m = texto.match(/(\d{1,2})\s*[/.-]\s*(\d{1,2})(?:\s*[/.-]\s*(\d{4}|\d{2}))?(?!\d)/);
  const fecha = iso
    ? `${iso[1]}-${iso[2]}-${iso[3]}`
    : m
      ? `${m[3] ? (m[3].length === 2 ? `20${m[3]}` : m[3]) : anioDelTurno}-${dos(m[2])}-${dos(m[1])}`
      : null;
  return esFecha(fecha) ? fecha : null;
}

/** «08:00», «8.30 hs», «17», «17:00 a 18:30» o una hora de Excel. */
export function leerHorasDeCelda(v: Celda | undefined): [string | null, string | null] {
  if (typeof v === "number") {
    if (Number.isInteger(v) && v >= 7 && v <= 23) return [`${dos(v)}:00`, null];
    return v > 0 && v < 80000 ? [horaDeExcel(v), null] : [null, null];
  }
  const horas = [...(comoTexto(v) ?? "").matchAll(/(\d{1,2})(?:\s*[:.h]\s*(\d{2}))?/g)]
    .map((m) => `${dos(m[1])}:${m[2] ?? "00"}`);
  return [esHora(horas[0]) ? horas[0] : null, esHora(horas[1]) ? horas[1] : null];
}

/** «1», «1°», «2do llamado», «Segundo». */
export function leerOrdinal(v: Celda | undefined): number | null {
  if (typeof v === "number") return Number.isInteger(v) && v > 0 ? v : null;
  const texto = normalizar(comoTexto(v) ?? "");
  const digito = texto.match(/\d+/)?.[0];
  if (digito) return Number(digito);
  const n = ["primer", "segund", "tercer", "cuart", "quint", "sext"].findIndex((p) => texto.includes(p));
  return n >= 0 ? n + 1 : null;
}

function leerComision(v: Celda | undefined): string | null {
  return comoTexto(v)?.replace(/^com(isi[oó]n|\.)?\s+/i, "") || null;
}

/** Un aula por su número («103», «Aula 103», «Presencial 103») o por su nombre. */
export function buscarAula<A extends { nombre: string }>(v: Celda | undefined, aulas: A[]): A | "varias" | null {
  const texto = normalizar(comoTexto(v) ?? "");
  if (!texto) return null;
  const exacta = aulas.find((a) => normalizar(a.nombre) === texto);
  if (exacta) return exacta;
  const numeros: string[] = texto.match(/\d{3}/g) ?? [];
  const candidatas = numeros.length
    ? aulas.filter((a) => {
        const suyos: string[] = a.nombre.match(/\d{3}/g) ?? [];
        return numeros.every((n) => suyos.includes(n));
      })
    : aulas.filter((a) => normalizar(a.nombre).includes(texto) || texto.includes(normalizar(a.nombre)));
  return candidatas.length === 1 ? candidatas[0] : candidatas.length > 1 ? "varias" : null;
}

/* ---------- la materia ---------- */

const ROMANOS: Record<string, string> = { i: "1", ii: "2", iii: "3", iv: "4", v: "5", vi: "6" };
const VACIAS = new Set(["de", "del", "la", "las", "el", "los", "en", "y", "e", "con", "a", "al", "para", "por"]);

type Palabra = { clave: string; original: string };

/**
 * Las palabras que identifican a una materia, para que «LEFE 2», «Práctica
 * profesional I» o «Entorno contemporáneo…» encuentren a «Lengua extranjera
 * con fines específicos 2», «Práctica profesionalizante 1» y «Entornos
 * contemporáneos…».
 */
function palabras(texto: string): Palabra[] {
  return texto
    .replace(/\bLEFE\b/gi, "Lengua extranjera con fines específicos")
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
    .map((original) => {
      const p = normalizar(original);
      const clave = ROMANOS[p] ?? p.replace(/^profesionalizantes?$/, "profesional").replace(/(\p{L}{3,})s$/u, "$1");
      return { clave, original };
    })
    .filter((p) => !VACIAS.has(p.clave));
}

export type MateriaDelPlan = { id: number; nombre: string; anio: number | null };

/**
 * La materia del plan que corresponde a un nombre escrito a mano, y lo que
 * sobra («Francés» en «LEFE 2 Francés»). Si no hay ninguna, la más parecida.
 */
export function buscarMateria(
  texto: string,
  materias: MateriaDelPlan[]
): { materia: MateriaDelPlan; resto: string | null } | { parecida: string | null } {
  const pedido = palabras(texto);
  let mejor: { materia: MateriaDelPlan; largo: number } | null = null;
  let parecida: { nombre: string; puntaje: number } | null = null;

  for (const materia of materias) {
    const suyas = palabras(materia.nombre).map((p) => p.clave);
    if (suyas.length === 0) continue;
    if (suyas.every((p, i) => pedido[i]?.clave === p) && suyas.length > (mejor?.largo ?? 0)) {
      mejor = { materia, largo: suyas.length };
    }
    const comunes = pedido.filter((p) => suyas.includes(p.clave)).length;
    const puntaje = (2 * comunes) / (pedido.length + suyas.length);
    if (puntaje > (parecida?.puntaje ?? 0)) parecida = { nombre: materia.nombre, puntaje };
  }
  if (mejor) {
    return { materia: mejor.materia, resto: pedido.slice(mejor.largo).map((p) => p.original).join(" ") || null };
  }
  return { parecida: parecida && parecida.puntaje >= 0.6 ? parecida.nombre : null };
}

/* ====================================================================== */
/* Docentes en dos lugares a la vez                                        */
/* ====================================================================== */

/** Las personas de una mesa: «Pérez, Ana; Gómez, Luis». */
export function personasDe(...campos: (string | null)[]): string[] {
  return campos
    .flatMap((c) => (c ?? "").split(/[;/\n]|\s+y\s+/))
    .map((p) => p.trim())
    .filter(Boolean);
}

const nombresDe = (x: string) => normalizar(x).split(/[^\p{L}]+/u).filter(Boolean);

/**
 * Si dos nombres pueden ser la misma persona aunque estén escritos distinto:
 * «Pérez, M. Soledad» y «Pérez María Soledad», o «Pérez» a secas. Es para
 * avisar, no para impedir: con el apellido solo puede ser un homónimo.
 */
export function mismaPersona(a: string, b: string): boolean {
  const [pa, pb] = [a, b].map((x) => {
    const [apellido, ...nombres] = nombresDe(x);
    return { apellido, nombres };
  });
  if (!pa.apellido || !pb.apellido) return false;
  // «Ana Pérez» y «Pérez, Ana».
  if (nombresDe(a).sort().join(" ") === nombresDe(b).sort().join(" ")) return true;
  if (pa.apellido !== pb.apellido) return false;
  if (pa.nombres.length === 0 || pb.nombres.length === 0) return true;
  return pa.nombres.some((n) =>
    pb.nombres.some((m) => n === m || ((n.length === 1 || m.length === 1) && n[0] === m[0]))
  );
}

/** Lo que hace falta de una mesa para cruzarla con las demás. */
export type MesaACruzar = {
  id: number | string;
  /** Faltan en las de un Excel, que todavía no están cargadas. */
  asignacion_id?: number;
  area_id?: number;
  fecha: string;
  hora_inicio: string;
  hora_fin: string;
  aula_id: number;
  aula: string;
  nombre: string;
  personas: string[];
  /** La carrera, el llamado y la materia: lo que distingue a una mesa, sin la comisión. */
  que: string;
  comisiones: string[];
};

/** Las mesas de `otras` que se dan a la misma hora, en otra aula y con alguien de esta. */
function cruces<O extends MesaACruzar>(mesa: MesaACruzar, otras: O[]): { persona: string; como: string; con: O }[] {
  return otras
    .filter(
      (o) =>
        o.id !== mesa.id && o.fecha === mesa.fecha && o.aula_id !== mesa.aula_id &&
        o.hora_inicio < mesa.hora_fin && mesa.hora_inicio < o.hora_fin
    )
    .flatMap((con) =>
      mesa.personas.flatMap((persona) => {
        const como = con.personas.find((q) => mismaPersona(persona, q));
        return como ? [{ persona, como, con }] : [];
      })
    );
}

/**
 * Las mesas que comparten el aula con esta a la misma hora sin ningún docente
 * en común. Que la misma mesa tome varias materias juntas es lo habitual; esto,
 * en cambio, suelen ser dos carreras que eligieron la misma aula.
 */
function mesasAjenasEnElAula<O extends MesaACruzar>(mesa: MesaACruzar, otras: O[]): O[] {
  if (mesa.personas.length === 0) return [];
  return otras.filter(
    (o) =>
      o.id !== mesa.id && o.fecha === mesa.fecha && o.aula_id === mesa.aula_id &&
      o.hora_inicio < mesa.hora_fin && mesa.hora_inicio < o.hora_fin &&
      o.personas.length > 0 && !mesa.personas.some((p) => o.personas.some((q) => mismaPersona(p, q)))
  );
}

/** «Planeamiento turístico (com. A), de Hotelería, y 2 mesas más». */
function primeraYCuantas(mesas: MesaACruzar[]): string {
  const mas = mesas.length - 1;
  return `${mesas[0].nombre}${mas > 0 ? `, y ${cuantasMesas(mas)} más` : ""}`;
}

/** Las otras mesas de la misma materia, en el mismo llamado, para alguna de las mismas comisiones. */
function deLaMismaComision<O extends MesaACruzar>(mesa: MesaACruzar, otras: O[]): { comisiones: string[]; con: O }[] {
  return otras
    .filter((o) => o.id !== mesa.id && o.que === mesa.que)
    .map((con) => ({ comisiones: mesa.comisiones.filter((c) => con.comisiones.includes(c)), con }))
    .filter((x) => x.comisiones.length > 0);
}

function agrupar<T>(lista: T[], clave: (x: T) => string): T[][] {
  const grupos = new Map<string, T[]>();
  for (const x of lista) grupos.set(clave(x), [...(grupos.get(clave(x)) ?? []), x]);
  return [...grupos.values()];
}

/**
 * Qué tan serio es un aviso, de más a menos:
 * - «docente»: alguien está citado en dos aulas y las dos mesas empiezan a la misma hora;
 * - «cerca»: lo mismo, pero una empieza antes de que termine la otra;
 * - «dato»: algo que falta o que puede estar mal escrito;
 * - «aula»: dos mesas distintas comparten el aula. Es habitual, solo se informa.
 */
export type TipoDeAviso = "docente" | "cerca" | "dato" | "aula";
export type NotaDeMesa = { tipo: TipoDeAviso; texto: string };

/**
 * Una de las cosas que junta un aviso: esta mesa contra otra. `clave` dice de
 * qué mesas es y cómo estaban, y es la misma mirada desde cualquiera de las
 * dos. `grupo`, además, es el mismo para todas las que se toman juntas.
 */
export type ParDeAviso = { clave: string; grupo: string; con: { asignacion_id?: number; area_id?: number } | null };
export type AvisoDeMesa = NotaDeMesa & { pares: ParDeAviso[] };

const dato = (texto: string): NotaDeMesa => ({ tipo: "dato", texto });

function parDe(que: string, a: MesaACruzar, b: MesaACruzar, datos: (m: MesaACruzar) => string, lugar?: (m: MesaACruzar) => string, comun = ""): ParDeAviso {
  const dos = (f: (m: MesaACruzar) => string) => [f(a), f(b)].sort().join("|");
  const clave = `${que}|${dos((m) => `${m.asignacion_id ?? m.id} ${datos(m)}`)}${comun}`;
  return { clave, grupo: lugar ? `${que}|${dos(lugar)}` : clave, con: { asignacion_id: b.asignacion_id, area_id: b.area_id } };
}

const donde = (m: MesaACruzar) => `${m.fecha} ${m.hora_inicio} ${m.aula_id}`;
const dondeYHasta = (m: MesaACruzar) => `${donde(m)} ${m.hora_fin}`;

function parDeCruce(mesa: MesaACruzar, c: { persona: string; como: string; con: MesaACruzar }): ParDeAviso {
  const quien = (m: MesaACruzar) => nombresDe(m === mesa ? c.persona : c.como).join(" ");
  return parDe("cruce", mesa, c.con, (m) => `${dondeYHasta(m)} ${quien(m)}`, (m) => `${donde(m)} ${quien(m)}`);
}

/**
 * Lo que conviene mirar de una mesa contra las demás, un renglón por docente o
 * aula: en la misma mesa se suelen tomar varias materias juntas. Si un docente
 * está escrito de dos formas, se muestran las dos para que se vea si es quien
 * parece.
 *
 * `aparte`: lo que devuelva distinto no se junta en el mismo renglón.
 */
export function avisosDeCruces(mesa: MesaACruzar, otras: MesaACruzar[], aparte: (par: ParDeAviso) => string = () => ""): AvisoDeMesa[] {
  const conPar = <T,>(lista: T[], par: (x: T) => ParDeAviso) => lista.map((x) => ({ x, par: par(x) }));
  return [
    ...agrupar(
      conPar(cruces(mesa, otras), (c) => parDeCruce(mesa, c)),
      ({ x: c, par }) => `${c.persona}|${c.con.aula_id}|${c.con.hora_inicio}|${aparte(par)}`
    ).map(
      (grupo): AvisoDeMesa => {
        const [c, ...mas] = grupo.map((g) => g.x);
        const como = nombresDe(c.como).join(" ") === nombresDe(c.persona).join(" ") ? "" : ` (como «${c.como}»)`;
        return {
          tipo: c.con.hora_inicio === mesa.hora_inicio ? "docente" : "cerca",
          texto: `${c.persona} también figura${como} en ${c.con.aula} a las ${c.con.hora_inicio}: ${primeraYCuantas([c, ...mas].map((x) => x.con))}.`,
          pares: grupo.map((g) => g.par),
        };
      }
    ),
    ...agrupar(
      conPar(mesasAjenasEnElAula(mesa, otras), (o) => parDe("aula", mesa, o, dondeYHasta, donde)),
      ({ x: o, par }) => `${o.hora_inicio}|${aparte(par)}`
    ).map(
      (g): AvisoDeMesa => ({
        tipo: "aula",
        texto: `Comparte ${g[0].x.aula} con una mesa sin docentes en común, a las ${g[0].x.hora_inicio}: ${primeraYCuantas(g.map(({ x }) => x))}.`,
        pares: g.map(({ par }) => par),
      })
    ),
    // Que la materia tenga dos mesas es lo mismo aunque una cambie de día.
    ...deLaMismaComision(mesa, otras).map(
      ({ comisiones, con }): AvisoDeMesa => ({
        ...dato(`La misma materia tiene otra mesa para la comisión ${comisiones.join(", ")} en este llamado: ${fechaConDia(con.fecha)}, ${con.hora_inicio}, ${con.aula}.`),
        pares: [parDe("comision", mesa, con, () => "", undefined, `|${[...comisiones].sort().join(",")}`)],
      })
    ),
  ];
}

/* ====================================================================== */
/* Revisar antes de cargar                                                 */
/* ====================================================================== */

/** Una mesa ya cargada, tal como sale de la base (una `Ocurrencia` sirve). */
export type MesaCargada = {
  id: number;
  asignacion_id: number;
  area_id: number;
  area: string;
  llamado_id: number | null;
  materia: string | null;
  anio: number | null;
  actividad: string | null;
  comision: string | null;
  docente: string | null;
  acompanantes: string | null;
  observaciones: string | null;
  fecha: string;
  hora_inicio: string;
  hora_fin: string;
  aula_id: number;
  aula: string;
  estado: string;
  examen: boolean;
};

export type MesaRevisada = {
  donde: string;
  /**
   * «repetida»: ya está cargada tal cual. «distinta»: ya está cargada, con otra
   * fecha, hora o aula. Ninguna de las dos se toca. «error»: no se puede cargar.
   */
  estado: "nueva" | "repetida" | "distinta" | "error";
  /** Por qué no se carga, o qué conviene mirar aunque se cargue. */
  notas: NotaDeMesa[];
  llamadoId: number | null;
  numero: number | null;
  materiaId: number | null;
  materia: string | null;
  actividad: string | null;
  anio: number | null;
  comision: string | null;
  fecha: string | null;
  inicio: string | null;
  fin: string | null;
  aulaId: number | null;
  aula: string | null;
  presidente: string | null;
  acompanantes: string | null;
  observaciones: string | null;
};

export type ContextoDeRevision = {
  turno: Turno;
  areaId: number;
  /** Cuánto dura un examen de la carrera si el Excel no dice hasta cuándo. */
  duracion: number;
  hoy: string;
  materias: MateriaDelPlan[];
  aulas: { id: number; nombre: string }[];
  feriados: Map<string, string>;
  /** Todo lo activo en las fechas del turno, de cualquier carrera o área. */
  usos: MesaCargada[];
  /** Las mesas del turno, de todas las carreras. */
  mesas: MesaCargada[];
};

/** «Bebidas (com. A)», sin el año que a veces va en la actividad. */
export function nombreDeMesa(m: { materia: string | null; actividad: string | null; comision: string | null }): string {
  const nombre = [m.materia, m.actividad && sinMarcaDeAnio(m.actividad)].filter(Boolean).join(": ") || "Sin nombre";
  return `${nombre}${m.comision ? ` (com. ${m.comision})` : ""}`;
}

/** La misma materia, para la misma comisión, en el mismo llamado. */
function claveDeMesa(m: { materia: string | null; actividad: string | null; comision: string | null }, llamado: number | null) {
  return [llamado, ...[m.materia, m.actividad, comisionesDe(m.comision).join(",")].map((x) => normalizar(x ?? ""))].join("|");
}

export const paraCruzar = (m: MesaCargada): MesaACruzar & { area_id: number; asignacion_id: number } => ({
  id: m.id,
  fecha: m.fecha,
  hora_inicio: m.hora_inicio,
  hora_fin: m.hora_fin,
  aula_id: m.aula_id,
  aula: m.aula,
  nombre: `${nombreDeMesa(m)}, de ${nombreCorto(m.area)}`,
  personas: personasDe(m.docente, m.acompanantes),
  que: `${m.area_id}|${claveDeMesa({ ...m, comision: null }, m.llamado_id)}`,
  comisiones: comisionesDe(m.comision),
  area_id: m.area_id,
  asignacion_id: m.asignacion_id,
});

export const ordinal = (n: number) => `${n}.${n === 1 || n === 3 ? "er" : "º"}`;

/** «1 mesa», «57 mesas». */
export const cuantasMesas = (n: number) => `${n} ${n === 1 ? "mesa" : "mesas"}`;

/** El llamado de una fecha, si cae en alguno. */
export function llamadoDeFecha(turno: Turno, fecha: string): Llamado | null {
  return turno.llamados.find((l) => l.mesas_desde <= fecha && fecha <= l.mesas_hasta) ?? null;
}

export function revisarMesas(filas: FilaCruda[], ctx: ContextoDeRevision): MesaRevisada[] {
  const anioDelTurno = ctx.turno.llamados[0].mesas_desde.slice(0, 4);
  const vistas = new Map<string, { donde: string }>();
  const propias = ctx.mesas.filter((m) => m.area_id === ctx.areaId);
  const cargadas = new Map(propias.map((m) => [claveDeMesa(m, m.llamado_id), m]));

  const revisadas = filas.map(({ donde, celdas }): MesaRevisada => {
    const problemas: string[] = [];
    const avisos: string[] = [];

    /* ---------- qué ---------- */
    let texto = comoTexto(celdas.materia);
    let comision = leerComision(celdas.comision);
    let detalle = comoTexto(celdas.detalle);
    // «… Comisión B - Francés», todo junto en el nombre.
    const adentro = texto?.match(/[\s,(-]*\bcomisi[oó]n\s+([\p{L}\p{N}]{1,6})\b\)?/iu);
    if (texto && adentro) {
      comision ??= adentro[1].toUpperCase();
      texto = texto.replace(adentro[0], " ").replace(/\s+/g, " ").trim();
    }

    let anio = leerOrdinal(celdas.anio);
    if (anio !== null && anio > 6) anio = null;
    let materia: MateriaDelPlan | null = null;
    let actividad: string | null = null;
    if (!texto) problemas.push("Falta la materia.");
    else {
      const r = buscarMateria(texto, ctx.materias);
      if ("materia" in r) {
        materia = r.materia;
        // Un idioma es lo esperable; cualquier otra cosa puede ser otra materia.
        if (r.resto && !/^(ingl[eé]s|franc[eé]s|portugu[eé]s|italiano|alem[aá]n)$/i.test(r.resto)) {
          avisos.push(`Se reconoció como «${materia.nombre}», con el detalle «${r.resto}».`);
        }
        detalle ??= r.resto;
        actividad = detalle;
        if (anio && materia.anio && anio !== materia.anio) {
          avisos.push(`En el plan es de ${materia.anio}° año, no de ${anio}°.`);
        }
        anio = materia.anio ?? anio;
      } else {
        const nombre = texto === texto.toUpperCase() ? capitalizar(texto.toLowerCase()) : texto;
        actividad = `${nombre}${detalle ? `: ${detalle}` : ""}${anio ? ` (${anio}° año)` : ""}`;
        avisos.push(
          r.parecida
            ? `No figura en el plan con ese nombre: ¿es «${r.parecida}»? Se carga como está escrita.`
            : "No figura entre las materias del plan: se carga como está escrita."
        );
        if (!anio) avisos.push("Falta el año: los estudiantes la van a ver en todos.");
      }
    }

    /* ---------- cuándo ---------- */
    const fecha = leerFechaDeCelda(celdas.fecha, anioDelTurno);
    const [inicio, finJunto] = leerHorasDeCelda(celdas.hora);
    const fin = leerHorasDeCelda(celdas.hasta)[0] ?? finJunto ?? (inicio && finDeExamen(inicio, ctx.duracion));
    const pedido = leerOrdinal(celdas.llamado);
    let llamado: Llamado | null = null;
    if (!fecha) {
      problemas.push(celdas.fecha === undefined ? "Falta la fecha." : `No se entiende la fecha: «${celdas.fecha}».`);
    } else {
      llamado = llamadoDeFecha(ctx.turno, fecha);
      if (!llamado) {
        const cuando = ctx.turno.llamados.map((l) => `del ${fechaCorta(l.mesas_desde)} al ${fechaCorta(l.mesas_hasta)}`).join(" y ");
        problemas.push(`El ${fechaCorta(fecha)} no cae en las mesas de este turno (${cuando}).`);
      } else if (pedido && pedido !== llamado.numero) {
        problemas.push(`Dice ${ordinal(pedido)} llamado, pero el ${fechaCorta(fecha)} es del ${ordinal(llamado.numero)}.`);
      }
      const feriado = ctx.feriados.get(fecha);
      if (fecha < ctx.hoy) problemas.push(`El ${fechaCorta(fecha)} ya pasó.`);
      else if (diaSemana(fecha) === 7) problemas.push(`El ${fechaCorta(fecha)} es domingo.`);
      else if (feriado) problemas.push(`El ${fechaCorta(fecha)} es feriado (${feriado}).`);
    }
    if (!inicio) {
      problemas.push(celdas.hora === undefined ? "Falta la hora." : `No se entiende la hora: «${celdas.hora}».`);
    } else if (fin) {
      if (inicio < HORA_APERTURA || fin > HORA_CIERRE) problemas.push(`El edificio se usa de ${HORA_APERTURA} a ${HORA_CIERRE}.`);
      else if (minutos(fin) - minutos(inicio) < DURACION_MINIMA_EXAMEN_MIN) problemas.push(`De ${inicio} a ${fin} es menos de ${DURACION_MINIMA_EXAMEN_MIN} minutos.`);
    }

    /* ---------- dónde y quiénes ---------- */
    const aula = buscarAula(celdas.aula, ctx.aulas);
    if (aula === null) problemas.push(celdas.aula === undefined ? "Falta el aula." : `No hay un aula «${celdas.aula}».`);
    else if (aula === "varias") problemas.push(`«${celdas.aula}» puede ser más de un aula: escribí el nombre completo.`);
    const presidente = comoTexto(celdas.presidente);
    const acompanantes = comoTexto(celdas.acompanantes);
    if (!presidente) avisos.push("Falta quién preside la mesa.");

    const mesa: MesaRevisada = {
      donde,
      estado: "nueva",
      notas: [],
      llamadoId: llamado?.id ?? null,
      numero: llamado?.numero ?? pedido,
      materiaId: materia?.id ?? null,
      materia: materia?.nombre ?? null,
      actividad,
      anio,
      comision,
      fecha,
      inicio,
      fin,
      aulaId: aula && aula !== "varias" ? aula.id : null,
      aula: aula && aula !== "varias" ? aula.nombre : comoTexto(celdas.aula),
      presidente,
      acompanantes,
      observaciones: comoTexto(celdas.observaciones),
    };

    /* ---------- contra lo que ya hay ---------- */
    if (problemas.length === 0 && mesa.aulaId) {
      const clave = claveDeMesa(mesa, mesa.llamadoId);
      const igual = (m: MesaCargada) =>
        m.fecha === fecha && m.hora_inicio === inicio && m.aula_id === mesa.aulaId;
      // La misma, aunque el detalle esté escrito de otra forma.
      const cargada = cargadas.get(clave) ??
        propias.find((m) => mesa.materia && m.materia === mesa.materia && comisionesDe(m.comision).join() === comisionesDe(comision).join() && igual(m) && !mesa.actividad);
      const anterior = vistas.get(clave);
      if (cargada) {
        return {
          ...mesa,
          estado: igual(cargada) ? "repetida" : "distinta",
          notas: igual(cargada)
            ? []
            : [dato(`Está cargada el ${fechaConDia(cargada.fecha)}, ${cargada.hora_inicio}, ${cargada.aula}. Si cambió, modificala desde la lista.`)],
        };
      }
      if (anterior) problemas.push(`Está repetida: es la misma mesa que la de la ${anterior.donde.toLowerCase()}.`);
      else vistas.set(clave, { donde });

      const ocupada = ctx.usos.find(
        (u) => !u.examen && u.aula_id === mesa.aulaId && u.fecha === fecha && u.hora_inicio < fin! && inicio! < u.hora_fin
      );
      if (ocupada) {
        problemas.push(`${ocupada.aula} ya está ocupada de ${ocupada.hora_inicio} a ${ocupada.hora_fin} por ${nombreDeMesa(ocupada)}, de ${ocupada.area}.`);
      }
    }
    return problemas.length > 0
      ? { ...mesa, estado: "error", notas: problemas.map(dato) }
      : { ...mesa, notas: avisos.map(dato) };
  });

  // Docentes en dos aulas a la vez, contra lo cargado y contra el mismo Excel.
  const nuevas = revisadas.filter((r) => r.estado === "nueva");
  const cruzables = new Map(
    nuevas.map((r) => [
      r,
      {
        id: r.donde, fecha: r.fecha!, hora_inicio: r.inicio!, hora_fin: r.fin!, aula_id: r.aulaId!, aula: r.aula!,
        nombre: nombreDeMesa(r), personas: personasDe(r.presidente, r.acompanantes),
        que: `${ctx.areaId}|${claveDeMesa({ ...r, comision: null }, r.llamadoId)}`, comisiones: comisionesDe(r.comision),
      } satisfies MesaACruzar,
    ])
  );
  const todas = [...ctx.mesas.filter((m) => m.estado === "activa").map(paraCruzar), ...cruzables.values()];
  for (const [r, mesa] of cruzables) r.notas.push(...avisosDeCruces(mesa, todas).map(({ tipo, texto }) => ({ tipo, texto })));
  return revisadas;
}

/* ====================================================================== */
/* De vuelta al Excel                                                      */
/* ====================================================================== */

/** Las mesas cargadas de una carrera, en las columnas del modelo. */
export function mesasAFilas(mesas: MesaCargada[], turno: Turno, duracion: number): Celda[][] {
  const numero = new Map(turno.llamados.map((l) => [l.id, l.numero]));
  return mesas.map((m) => {
    const fin = m.hora_fin === finDeExamen(m.hora_inicio, duracion) ? null : m.hora_fin;
    const anios = aniosDeClase(m);
    return [
      (m.llamado_id && numero.get(m.llamado_id)) ?? null,
      anios[0] ?? null,
      m.comision,
      m.materia ?? (m.actividad && sinMarcaDeAnio(m.actividad)),
      m.materia ? m.actividad : null,
      m.fecha,
      m.hora_inicio,
      fin,
      m.aula,
      m.docente,
      m.acompanantes,
      m.observaciones,
    ];
  });
}

/** El modelo vacío: cada materia del plan, una vez por llamado. */
export function modeloDeMesas(materias: MateriaDelPlan[], turno: Turno): Celda[][] {
  return turno.llamados.flatMap((l) =>
    materias.map((m): Celda[] => [l.numero, m.anio, null, m.nombre, null, null, null, null, null, null, null, null])
  );
}
