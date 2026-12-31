import { nombreCorto } from "@/lib/clases";
import type { Ocurrencia } from "@/lib/datos";
import { sql } from "@/lib/db";
import { fechaConDia, hoy } from "@/lib/fechas";
import { avisosDeCruces, nombreDeMesa, ordinal, paraCruzar, type NotaDeMesa, type ParDeAviso } from "@/lib/mesas";
import { ensureSchema } from "@/lib/schema";
import type { Turno } from "@/lib/turnos";

/**
 * Los avisos de las mesas de un turno, y los que una coordinación ya tuvo en
 * cuenta y decidió dejar así.
 *
 * Un aviso se reconoce por su clave: de qué mesas es y cómo estaban (el día, la
 * hora, el aula y los docentes citados dos veces). Si algo de eso cambia es
 * otro aviso, y vuelve a aparecer.
 *
 * Cuando es entre dos carreras, cada una decide por la suya: que Hotelería lo
 * deje así no se lo esconde a Guía de Turismo. Quien maneja las dos decide por
 * las dos.
 */

export type Visto = { area_id: number; usuario: string; ms: number };

/** Por clave, qué carreras lo dejaron así. */
export type Vistos = Map<string, Visto[]>;

export async function avisosVistos(turnoId: number): Promise<Vistos> {
  await ensureSchema();
  const filas = (await sql`
    SELECT v.clave, v.area_id, v.usuario, (EXTRACT(EPOCH FROM v.momento) * 1000)::float8 AS ms
      FROM avisos_vistos v
      JOIN asignaciones a ON a.id = v.asignacion_id
      JOIN llamados l ON l.id = a.llamado_id
     WHERE l.turno_id = ${turnoId}
     ORDER BY v.momento, v.area_id
  `) as (Visto & { clave: string })[];
  const vistos: Vistos = new Map();
  for (const { clave, ...v } of filas) vistos.set(clave, [...(vistos.get(clave) ?? []), v]);
  return vistos;
}

/** `conOpciones`: es un problema que se puede resolver cambiando la hora, el aula o un vocal. */
export type Observacion = NotaDeMesa & {
  asignacion_id: number;
  area_id: number;
  mesa: string;
  conOpciones: boolean;
  pares: ParDeAviso[];
  /** Quién decidió dejarlo así. NULL: sigue pendiente. */
  visto: Visto | null;
  /** Si sigue pendiente, las carreras que ya lo dejaron así por su lado. */
  decidieron: string[];
};

/**
 * Lo que conviene mirar antes de publicar. No impide nada.
 *
 * `mesas`: las que se están mirando. `todas`: las del turno, de todas las
 * carreras, para cruzarlas.
 */
export function paraRevisar(
  mesas: Ocurrencia[],
  todas: Ocurrencia[],
  turno: Turno,
  { vistos, conCarrera = false }: { vistos: Vistos; conCarrera?: boolean }
): Observacion[] {
  const activas = todas.filter((m) => m.estado === "activa").map(paraCruzar);
  const salida: Observacion[] = [];
  const hoyStr = hoy();
  const llamados = new Map(turno.llamados.map((l) => [l.id, l]));
  // De dos mesas de la lista alcanza con avisar una vez.
  const enLista = new Set(mesas.map((m) => m.id));
  const lasOtras = (m: Ocurrencia) => activas.filter((o) => !enLista.has(Number(o.id)) || m.id < Number(o.id));

  const enVista = new Set(mesas.map((m) => m.area_id));
  const nombres = new Map(todas.map((m) => [m.area_id, nombreCorto(m.area)]));
  /** Tienen que haberlo decidido todas las carreras de esta vista a las que toca. */
  const vistoPor = (m: Ocurrencia, { clave, con }: ParDeAviso): Visto | null => {
    const hay = vistos.get(clave) ?? [];
    const tocan = [m.area_id, con?.area_id ?? m.area_id].filter((id) => enVista.has(id));
    return tocan.every((id) => hay.some((v) => v.area_id === id)) ? hay.find((v) => tocan.includes(v.area_id))! : null;
  };

  for (const m of mesas) {
    const agregar = (aviso: NotaDeMesa & { pares: ParDeAviso[] }) => {
      const visto = vistoPor(m, aviso.pares[0]);
      const otras = visto ? [] : aviso.pares.flatMap((p) => vistos.get(p.clave) ?? []);
      salida.push({
        ...aviso,
        visto,
        decidieron: [...new Set(otras.map((v) => nombres.get(v.area_id)).filter((n) => n !== undefined))],
        conOpciones: aviso.tipo !== "dato" && m.fecha >= hoyStr,
        asignacion_id: m.asignacion_id,
        area_id: m.area_id,
        mesa: `${nombreDeMesa(m)}${conCarrera ? `, de ${nombreCorto(m.area)}` : ""}, ${fechaConDia(m.fecha)} ${m.hora_inicio}`,
      });
    };
    const anotar = (que: string, texto: string) => {
      const clave = `${que}|${m.asignacion_id}`;
      agregar({ tipo: "dato", texto, pares: [{ clave, grupo: clave, con: null }] });
    };
    const l = llamados.get(m.llamado_id ?? 0);
    if (m.estado === "cancelada") {
      anotar("suspendida", `Está suspendida${m.motivo ? ` (${m.motivo})` : ""}.`);
      continue;
    }
    if (l && (m.fecha < l.mesas_desde || m.fecha > l.mesas_hasta)) {
      anotar(`fuera ${m.fecha}`, `La fecha está fuera de las del ${ordinal(l.numero)} llamado.`);
    }
    if (!m.docente) anotar("preside", "Falta quién preside la mesa.");
    if (!m.publica && !m.publica_marcada) anotar("interna", "Está marcada como interna: no se va a publicar.");
    avisosDeCruces(paraCruzar(m), lasOtras(m), (par) => (vistoPor(m, par) ? "visto" : "")).forEach(agregar);
  }
  return salida;
}

/* ====================================================================== */
/* Mesas con menos vocales                                                 */
/* ====================================================================== */

type Incompleta = { asignacion_id: number; area_id: number; tiene: number; lleva: number };

/** Si pierde otro vocal, o la carrera pasa a llevar más, es otro aviso. */
export const claveDeVocales = (m: Incompleta) => `vocales ${m.tiene}/${m.lleva}|${m.asignacion_id}`;

export function leerClaveDeVocales(clave: string) {
  const [, tiene, lleva, id] = clave.match(/^vocales (\d)\/(\d)\|(\d{1,9})$/) ?? [];
  return id ? { asignacion_id: Number(id), tiene: Number(tiene), lleva: Number(lleva) } : null;
}

/** Quién decidió que esa mesa quede con los vocales que tiene. */
export const vocalesVistos = (m: Incompleta, vistos: Vistos): Visto | null =>
  vistos.get(claveDeVocales(m))?.find((v) => v.area_id === m.area_id) ?? null;
