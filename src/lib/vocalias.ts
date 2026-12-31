import { nombreCorto } from "@/lib/clases";
import type { Area, Ocurrencia } from "@/lib/datos";
import { claveDeNombre, type NombreEnMesas } from "@/lib/docentes";
import { fechaConDia } from "@/lib/fechas";
import { nombreDeMesa, personasDe } from "@/lib/mesas";

/**
 * Cuántas mesas preside y en cuántas es vocal cada docente, para repartir las
 * vocalías de manera pareja.
 *
 * Por cada mesa que alguien preside, otros tienen que ser vocales: uno, o dos
 * en Gastronomía (`areas.vocales`). Esa misma cantidad es la que le toca
 * devolver siendo vocal en mesas ajenas. Así las cuentas cierran: si todas las
 * mesas están completas, lo que les toca a todos es igual a las vocalías que hay.
 */

export type MesaDeVocalia = {
  asignacion_id: number;
  fecha: string;
  cuando: string;
  nombre: string;
  carrera: string;
  aula: string;
  preside: boolean;
};

export type CuentaDeDocente = {
  clave: string;
  nombre: string;
  /** Las carreras en las que figura, con sus mesas. */
  carreras: { id: number; nombre: string; mesas: number }[];
  preside: number;
  vocal: number;
  /** Las vocalías que le tocan por lo que preside. */
  tocan: number;
  /**
   * «dudoso»: el nombre puede ser de más de un docente, así que sus números van
   * aparte y no dicen nada de nadie. «afuera»: no es docente de la facultad.
   */
  aparte: "dudoso" | "afuera" | null;
  mesas: MesaDeVocalia[];
};

export type MesaIncompleta = MesaDeVocalia & { area_id: number; tiene: number; lleva: number };

type Nombres = Map<string, NombreEnMesas>;

/** La misma persona en todas sus carreras, aunque en cada una la escriban distinto. */
function identificar(escrito: string, areaId: number, nombres: Nombres | undefined) {
  const clave = claveDeNombre(escrito);
  const n = nombres?.get(clave);
  if (n?.docente) return { clave: `d${n.docente.id}`, nombre: n.docente.nombre, aparte: null };
  if (n?.externo) return { clave: `x${clave}`, nombre: escrito, aparte: "afuera" as const };
  // Con el apellido solo, en otra carrera puede ser otra persona.
  const dudoso = Boolean(n?.candidatos.length) || !clave.includes(" ");
  return dudoso
    ? { clave: `${areaId}|${clave}`, nombre: escrito, aparte: "dudoso" as const }
    : { clave: `n${clave}`, nombre: escrito, aparte: null };
}

/** `mesas`: las del turno, de todas las carreras. `nombres`: quién es cada uno, por carrera. */
export function contarVocalias(mesas: Ocurrencia[], areas: Pick<Area, "id" | "vocales">[], nombres: Map<number, Nombres>) {
  const lleva = new Map(areas.map((a) => [a.id, a.vocales]));
  const cuentas = new Map<string, CuentaDeDocente>();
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
      fecha: m.fecha,
      cuando: `${fechaConDia(m.fecha)} ${m.hora_inicio}`,
      nombre: nombreDeMesa(m),
      carrera: nombreCorto(m.area),
      aula: m.aula,
    };
    const deLaMesa = lleva.get(m.area_id) ?? 1;
    if (vocales.size < deLaMesa) {
      incompletas.push({ ...datos, preside: false, area_id: m.area_id, tiene: vocales.size, lleva: deLaMesa });
    }
    for (const [grupo, preside] of [[presiden, true], [vocales, false]] as const) {
      for (const q of grupo.values()) {
        const c = cuentas.get(q.clave) ?? { ...q, carreras: [], preside: 0, vocal: 0, tocan: 0, mesas: [] };
        cuentas.set(q.clave, c);
        if (preside) {
          c.preside += 1;
          c.tocan += deLaMesa;
        } else {
          c.vocal += 1;
        }
        const carrera = c.carreras.find((x) => x.id === m.area_id);
        if (carrera) carrera.mesas += 1;
        else c.carreras.push({ id: m.area_id, nombre: datos.carrera, mesas: 1 });
        c.mesas.push({ ...datos, preside });
      }
    }
  }

  // Primero, a quienes más les falta; al final, los que no se pueden comparar.
  const docentes = [...cuentas.values()].sort(
    (a, b) =>
      Number(a.aparte !== null) - Number(b.aparte !== null) ||
      a.vocal - a.tocan - (b.vocal - b.tocan) ||
      b.preside - a.preside ||
      a.nombre.localeCompare(b.nombre, "es")
  );
  return { docentes, incompletas };
}
