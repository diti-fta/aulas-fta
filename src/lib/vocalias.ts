import { nombreCorto } from "@/lib/clases";
import type { Area, Ocurrencia } from "@/lib/datos";
import { claveDeNombre, type NombreEnMesas } from "@/lib/docentes";
import { fechaConDia } from "@/lib/fechas";
import { nombreDeMesa, personasDe } from "@/lib/mesas";

/**
 * Cuántas mesas preside y en cuántas es vocal cada docente, para repartir las
 * vocalías de manera equilibrada.
 *
 * No hay una meta fija: la regla de dos vocalías por cada mesa que se preside no
 * se puede cumplir, porque casi todas las mesas llevan un solo vocal. Lo que se
 * mira es que el reparto sea justo: a cada docente se lo compara con lo que le
 * tocaría si las vocalías que hay se repartieran en proporción a lo que preside
 * cada uno.
 *
 * Las mesas que alguien toma juntas, a la misma hora y en la misma aula, cuentan
 * como una: va una sola vez.
 */

export type MesaDeVocalia = {
  asignacion_id: number;
  area_id: number;
  fecha: string;
  cuando: string;
  nombre: string;
  carrera: string;
  aula: string;
  preside: boolean;
  /** Va junta con la anterior: misma hora, misma aula y mismo papel. */
  junta: boolean;
};

export type CuentaDeDocente = {
  clave: string;
  nombre: string;
  /** Las carreras en las que figura, con sus mesas. */
  carreras: { id: number; nombre: string; mesas: number }[];
  preside: number;
  vocal: number;
  /** Las que le tocarían en un reparto equilibrado de las que hay. */
  tocarian: number;
  /** Cómo está frente a ese reparto. NULL: no se lo puede comparar. */
  reparto: "menos" | "equilibrado" | "mas" | null;
  /**
   * «dudoso»: el nombre puede ser de más de un docente, así que sus números van
   * aparte y no dicen nada de nadie. «afuera»: no es docente de la facultad.
   */
  aparte: "dudoso" | "afuera" | null;
  mesas: MesaDeVocalia[];
};

export type MesaIncompleta = Omit<MesaDeVocalia, "preside" | "junta"> & { tiene: number; lleva: number };

/** Los nombres escritos en las mesas de una carrera y quién es cada uno. */
export type Nombres = Map<string, NombreEnMesas>;

export type Identidad = Pick<CuentaDeDocente, "clave" | "nombre" | "aparte">;

/** La misma persona en todas sus carreras, aunque en cada una la escriban distinto. */
export function identificar(escrito: string, areaId: number, nombres: Nombres | undefined): Identidad {
  const clave = claveDeNombre(escrito);
  const n = nombres?.get(clave);
  if (n?.docente) return { clave: `d${n.docente.id}`, nombre: n.docente.nombre, aparte: null };
  if (n?.externo) return { clave: `x${clave}`, nombre: escrito, aparte: "afuera" };
  // Con el apellido solo, en otra carrera puede ser otra persona.
  const dudoso = Boolean(n?.candidatos.length) || !clave.includes(" ");
  return dudoso
    ? { clave: `${areaId}|${clave}`, nombre: escrito, aparte: "dudoso" }
    : { clave: `n${clave}`, nombre: escrito, aparte: null };
}

/**
 * `mesas`: las del turno, de todas las carreras. `nombres`: quién es cada uno,
 * por carrera. `margen`: hasta cuántas vocalías de diferencia son lo mismo. Con
 * una por llamado alcanza: es lo que cambia por una sola materia.
 */
export function contarVocalias(
  mesas: Ocurrencia[],
  areas: Pick<Area, "id" | "vocales">[],
  nombres: Map<number, Nombres>,
  margen: number
) {
  const lleva = new Map(areas.map((a) => [a.id, a.vocales]));
  const cuentas = new Map<string, CuentaDeDocente>();
  /** Lo que ya se contó: la persona, el papel, la hora y el aula. */
  const contadas = new Set<string>();
  const incompletas: MesaIncompleta[] = [];

  for (const m of mesas) {
    if (m.estado !== "activa") continue;
    const quienes = (campo: string | null) =>
      new Map(personasDe(campo).filter(claveDeNombre).map((e) => identificar(e, m.area_id, nombres.get(m.area_id))).map((q) => [q.clave, q]));
    const presiden = quienes(m.docente);
    const vocales = quienes(m.acompanantes);
    // Si figura en los dos lados, la preside.
    for (const clave of presiden.keys()) vocales.delete(clave);

    const datos = {
      asignacion_id: m.asignacion_id,
      area_id: m.area_id,
      fecha: m.fecha,
      cuando: `${fechaConDia(m.fecha)} ${m.hora_inicio}`,
      nombre: nombreDeMesa(m),
      carrera: nombreCorto(m.area),
      aula: m.aula,
    };
    const deLaMesa = lleva.get(m.area_id) ?? 1;
    if (vocales.size < deLaMesa) {
      incompletas.push({ ...datos, tiene: vocales.size, lleva: deLaMesa });
    }
    for (const [grupo, preside] of [[presiden, true], [vocales, false]] as const) {
      for (const q of grupo.values()) {
        const c = cuentas.get(q.clave) ?? { ...q, carreras: [], preside: 0, vocal: 0, tocarian: 0, reparto: null, mesas: [] };
        cuentas.set(q.clave, c);
        const citacion = [q.clave, preside, m.fecha, m.hora_inicio, m.aula_id].join("|");
        const junta = contadas.has(citacion);
        contadas.add(citacion);
        if (!junta) c[preside ? "preside" : "vocal"] += 1;
        const carrera = c.carreras.find((x) => x.id === m.area_id);
        if (carrera) carrera.mesas += 1;
        else c.carreras.push({ id: m.area_id, nombre: datos.carrera, mesas: 1 });
        c.mesas.push({ ...datos, preside, junta });
      }
    }
  }

  const comparables = [...cuentas.values()].filter((c) => !c.aparte);
  const suma = (que: "preside" | "vocal") => comparables.reduce((s, c) => s + c[que], 0);
  /** Cuántas vocalías hay por cada mesa que se preside. */
  const promedio = suma("preside") > 0 ? suma("vocal") / suma("preside") : 0;
  for (const c of comparables) {
    c.tocarian = Math.round(c.preside * promedio);
    const diferencia = c.vocal - c.tocarian;
    c.reparto = Math.abs(diferencia) <= margen ? "equilibrado" : diferencia < 0 ? "menos" : "mas";
  }
  for (const c of cuentas.values()) {
    // Las que van juntas, seguidas.
    const lugar = (m: MesaDeVocalia) => `${m.fecha} ${m.cuando.slice(-5)} ${m.aula} ${m.preside ? 0 : 1}`;
    c.mesas.sort((a, b) => lugar(a).localeCompare(lugar(b)));
  }

  // De quien tiene menos a quien tiene más; al final, los que no se pueden comparar.
  const docentes = [...cuentas.values()].sort(
    (a, b) =>
      Number(a.aparte !== null) - Number(b.aparte !== null) ||
      a.vocal - a.tocarian - (b.vocal - b.tocarian) ||
      b.preside - a.preside ||
      a.nombre.localeCompare(b.nombre, "es")
  );
  return { docentes, incompletas, promedio };
}
