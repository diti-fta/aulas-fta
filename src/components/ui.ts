/**
 * Clases compartidas de Tailwind. Están escritas enteras (sin armar nombres
 * con variables) porque Tailwind solo genera las clases que encuentra
 * literalmente en el código.
 */

export const campo =
  "w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 shadow-sm outline-none transition placeholder:text-zinc-400 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 disabled:opacity-60 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:placeholder:text-zinc-500";

export const etiqueta = "mb-1 block text-xs font-medium text-zinc-600 dark:text-zinc-400";

const boton =
  "inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/40 disabled:cursor-not-allowed disabled:opacity-50";

export const botonPrimario = `${boton} bg-emerald-600 text-white shadow-sm hover:bg-emerald-700`;
export const botonSecundario = `${boton} border border-zinc-300 bg-white text-zinc-800 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800`;
export const botonPeligro = `${boton} bg-red-600 text-white hover:bg-red-700`;
export const botonChico =
  "inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition";

/** Los dos caminos de un aviso, con colores bien distintos: resolverlo o dejarlo así. */
const deAviso = `${botonChico} gap-1.5 whitespace-nowrap border py-1.5 disabled:opacity-60`;
export const botonVerOpciones = `${deAviso} border-emerald-700 bg-emerald-700 text-white hover:bg-emerald-800 dark:hover:bg-emerald-600`;
export const botonDejarAsi = `${deAviso} border-sky-600 bg-white text-sky-800 hover:bg-sky-100 dark:border-sky-500 dark:bg-sky-950 dark:text-sky-200 dark:hover:bg-sky-900`;
export const botonVolverAMostrar = `${deAviso} border-zinc-300 bg-white text-zinc-800 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800`;

export const tarjeta =
  "rounded-xl border border-zinc-200 bg-white shadow-sm dark:border-zinc-800 dark:bg-zinc-900";

/**
 * Un color por carrera, para distinguirlas en las grillas. Las secretarías van
 * todas en gris azulado.
 */
const PALETA = [
  "border-emerald-500 bg-emerald-50 text-emerald-950 dark:bg-emerald-950/60 dark:text-emerald-50",
  "border-sky-500 bg-sky-50 text-sky-950 dark:bg-sky-950/60 dark:text-sky-50",
  "border-violet-500 bg-violet-50 text-violet-950 dark:bg-violet-950/60 dark:text-violet-50",
  "border-amber-500 bg-amber-50 text-amber-950 dark:bg-amber-950/60 dark:text-amber-50",
  "border-rose-500 bg-rose-50 text-rose-950 dark:bg-rose-950/60 dark:text-rose-50",
  "border-teal-500 bg-teal-50 text-teal-950 dark:bg-teal-950/60 dark:text-teal-50",
  "border-indigo-500 bg-indigo-50 text-indigo-950 dark:bg-indigo-950/60 dark:text-indigo-50",
  "border-lime-500 bg-lime-50 text-lime-950 dark:bg-lime-950/60 dark:text-lime-50",
];
const SECRETARIA =
  "border-slate-500 bg-slate-100 text-slate-900 dark:bg-slate-800/80 dark:text-slate-50";
const CANCELADA =
  "rayado border-zinc-400 bg-zinc-100 text-zinc-500 line-through dark:bg-zinc-800/60 dark:text-zinc-400";

export function colorDeUso(uso: { area_id: number; area_tipo: string; estado: string }): string {
  if (uso.estado === "cancelada") return CANCELADA;
  if (uso.area_tipo === "secretaria") return SECRETARIA;
  return PALETA[uso.area_id % PALETA.length];
}

const PUNTOS = [
  "bg-emerald-500", "bg-sky-500", "bg-violet-500", "bg-amber-500",
  "bg-rose-500", "bg-teal-500", "bg-indigo-500", "bg-lime-500",
];

export function puntoDeArea(area: { id: number; tipo: string }): string {
  return area.tipo === "secretaria" ? "bg-slate-500" : PUNTOS[area.id % PUNTOS.length];
}
