import type { CuentaDeDocente } from "@/lib/vocalias";

const chip = "inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium";

/** Cómo está un docente frente a un reparto equilibrado: «12 menos», «equilibrado», «6 más». */
export function Reparto({ de: d }: { de: Pick<CuentaDeDocente, "vocal" | "tocarian" | "reparto"> & Partial<Pick<CuentaDeDocente, "aparte">> }) {
  if (d.aparte) {
    return (
      <span className={`${chip} bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300`}>
        {d.aparte === "dudoso" ? "sin aclarar" : "de afuera"}
      </span>
    );
  }
  const n = d.vocal - d.tocarian;
  if (d.reparto === "menos") {
    return <span className={`${chip} bg-amber-100 text-amber-950 dark:bg-amber-950 dark:text-amber-200`}>{-n} menos</span>;
  }
  if (d.reparto === "mas") return <span className={`${chip} bg-sky-100 text-sky-950 dark:bg-sky-950 dark:text-sky-200`}>{n} más</span>;
  return <span className={`${chip} bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200`}>equilibrado</span>;
}
