import { unstable_cache } from "next/cache";
import { ETIQUETA_DATOS } from "@/lib/cache";
import { nombreCorto } from "@/lib/clases";
import { feriadosEntre, listarAreas, listarMaterias, mesasDeTurno, ocurrenciasEntre, type Ocurrencia } from "@/lib/datos";
import { listarTurnos, publicacionesDe, type Turno } from "@/lib/turnos";

/**
 * Lo que consultan los estudiantes (/clases y /examenes), guardado en caché.
 *
 * Neon se apaga sola a los 5 minutos sin uso, y el plan gratuito da 100 horas
 * de cómputo por mes: unas 400 horas prendida. Si cada visita fuera a la base,
 * con estudiantes entrando todo el día no se apagaría nunca y la cuota podría
 * terminarse antes que el mes, dejando a toda la app sin base. Así, la base
 * trabaja cuando alguien guarda un cambio (que vacía la caché: lib/cache.ts) o
 * cuando vence lo guardado.
 *
 * Acá entra solo lo que es público. Las reservas internas y las mesas sin
 * publicar no se guardan.
 */
const OPCIONES = { tags: [ETIQUETA_DATOS], revalidate: 6 * 60 * 60 };

/* ---------- guardar poco ---------- */

// Vercel también cuenta lo que se lee de la caché, de a 8 KB: van solo los
// datos que se muestran, y sin repetir el nombre de cada uno en cada fila.

const DE_CLASE = [
  "id", "fecha", "hora_inicio", "hora_fin", "estado", "motivo", "modificada", "aula_id", "aula", "aula_habitual_id",
  "aula_habitual", "area_id", "area", "area_tipo", "materia", "anio", "actividad", "comision", "docente", "acompanantes",
  "examen",
] as const satisfies readonly (keyof Ocurrencia)[];

const DE_MESA = [
  "id", "fecha", "hora_inicio", "estado", "motivo", "aula", "materia", "anio", "actividad", "comision", "docente",
  "acompanantes", "observaciones", "llamado_id",
] as const satisfies readonly (keyof Ocurrencia)[];

export type ClasePublica = Pick<Ocurrencia, (typeof DE_CLASE)[number]>;
export type MesaPublica = Pick<Ocurrencia, (typeof DE_MESA)[number]>;

const aFilas = (lista: Ocurrencia[], campos: readonly (keyof Ocurrencia)[]): unknown[][] =>
  lista.map((o) => campos.map((c) => o[c]));

const deFilas = <T>(filas: unknown[][], campos: readonly string[]): T[] =>
  filas.map((fila) => Object.fromEntries(campos.map((c, i) => [c, fila[i]])) as T);

/* ---------- consultas ---------- */

export type TurnoPublico = Omit<Turno, "mesas"> & {
  /** Las carreras que ya publicaron sus mesas de este turno. */
  publicaron: number[];
};

/** Las carreras, los años que tiene cada una y los turnos de examen: lo que usan las dos páginas siempre. */
export const baseDeConsulta = unstable_cache(
  async () => {
    const [areas, materias, turnos] = await Promise.all([listarAreas(true), listarMaterias(true), listarTurnos()]);
    const publicaciones = await Promise.all(turnos.map((t) => publicacionesDe(t.id)));
    const anios = new Map<string, { area_id: number; anio: number }>();
    for (const { area_id, anio } of materias) if (anio !== null) anios.set(`${area_id}|${anio}`, { area_id, anio });
    return {
      // Por nombre corto: «TU en …» manda a la Licenciatura primera.
      carreras: areas
        .filter((a) => a.tipo === "carrera")
        .map(({ id, nombre }) => ({ id, nombre }))
        .sort((a, b) => nombreCorto(a.nombre).localeCompare(nombreCorto(b.nombre), "es")),
      anios: [...anios.values()],
      turnos: turnos.map(
        ({ id, nombre, especial, llamados }, i): TurnoPublico => ({
          id,
          nombre,
          especial,
          llamados,
          publicaron: [...publicaciones[i].values()].filter((p) => p.publicado_ms).map((p) => p.area_id),
        })
      ),
    };
  },
  ["consulta-base-v1"],
  OPCIONES
);

const clasesGuardadas = unstable_cache(
  async (desde: string, hasta: string) => {
    const [usos, feriados] = await Promise.all([ocurrenciasEntre({ desde, hasta }), feriadosEntre(desde, hasta)]);
    return { filas: aFilas(usos.filter((u) => u.publica), DE_CLASE), feriados: [...feriados] };
  },
  ["consulta-clases-v1", DE_CLASE.join()],
  OPCIONES
);

/** Las clases que ven los estudiantes entre esas fechas, de todas las carreras, y los feriados. */
export async function clasesPublicas(desde: string, hasta: string) {
  const { filas, feriados } = await clasesGuardadas(desde, hasta);
  return { usos: deFilas<ClasePublica>(filas, DE_CLASE), feriados: new Map(feriados) };
}

const mesasGuardadas = unstable_cache(
  async (turnoId: number, areaId: number) => {
    const [mesas, publicaciones] = await Promise.all([mesasDeTurno(turnoId, areaId), publicacionesDe(turnoId)]);
    return { filas: aFilas(mesas.filter((m) => m.publica), DE_MESA), notas: publicaciones.get(areaId)?.notas ?? null };
  },
  ["consulta-mesas-v1", DE_MESA.join()],
  OPCIONES
);

/** Las mesas que publicó una carrera para un turno, con la información que escribió. */
export async function mesasPublicas(turnoId: number, areaId: number) {
  const { filas, notas } = await mesasGuardadas(turnoId, areaId);
  return { mesas: deFilas<MesaPublica>(filas, DE_MESA), notas };
}
