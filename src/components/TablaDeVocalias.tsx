"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ChevronRight, Search } from "lucide-react";
import type { CuentaDeDocente } from "@/lib/vocalias";
import { normalizar } from "@/lib/clases";
import { campo, tarjeta } from "@/components/ui";

const COLUMNAS = "sm:grid-cols-[minmax(0,1fr)_4rem_4.5rem_5.5rem_5.5rem]";

const GRUPOS = [
  { cual: "menos", titulo: "Tienen de menos" },
  { cual: "parejo", titulo: "Parejos" },
  { cual: "mas", titulo: "Tienen de más" },
] as const;

/** Las cuentas de cada docente. Al tocar uno se ven sus mesas; al tocar un grupo, solo los suyos. */
export function TablaDeVocalias({ docentes, margen }: { docentes: CuentaDeDocente[]; margen: number }) {
  const [texto, setTexto] = useState("");
  const [grupo, setGrupo] = useState<CuentaDeDocente["reparto"]>(null);
  const visibles = useMemo(() => {
    const palabras = normalizar(texto).split(/[^\p{L}]+/u).filter(Boolean);
    return docentes.filter((d) => {
      const nombre = normalizar(d.nombre);
      return (!grupo || d.reparto === grupo) && palabras.every((p) => nombre.includes(p));
    });
  }, [texto, grupo, docentes]);

  return (
    <section className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-3">
        {GRUPOS.map(({ cual, titulo }) => {
          const n = docentes.filter((d) => d.reparto === cual).length;
          return (
            <button
              key={cual}
              type="button"
              aria-pressed={grupo === cual}
              onClick={() => setGrupo(grupo === cual ? null : cual)}
              className={`${tarjeta} px-5 py-3 text-left text-sm transition hover:border-emerald-500 aria-pressed:border-emerald-500 aria-pressed:ring-2 aria-pressed:ring-emerald-500/30 dark:hover:border-emerald-500 dark:aria-pressed:border-emerald-500`}
            >
              <span className="block text-zinc-500 dark:text-zinc-400">{titulo}</span>
              <span className="mt-0.5 block text-lg font-semibold tabular-nums">
                {n} {n === 1 ? "docente" : "docentes"}
              </span>
            </button>
          );
        })}
      </div>
      <div className="relative" role="search">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
        <input
          type="search"
          autoComplete="off"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          aria-label="Buscar un docente"
          placeholder="Buscar un docente…"
          className={`${campo} pl-9`}
        />
      </div>
      <div className={tarjeta}>
        <div
          className={`hidden gap-x-3 border-b border-zinc-200 py-2.5 pl-11 pr-5 text-xs font-medium text-zinc-500 sm:grid dark:border-zinc-800 dark:text-zinc-400 ${COLUMNAS}`}
        >
          <span>Docente</span>
          <span className="text-right">Preside</span>
          <span className="text-right">Es vocal</span>
          <span className="text-right">Le tocarían</span>
          <span className="text-right">Reparto</span>
        </div>
        {visibles.length === 0 && <p className="px-5 py-4 text-sm text-zinc-500 dark:text-zinc-400">Ningún docente coincide.</p>}
        <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
          {visibles.map((d) => (
            <Docente key={d.clave} docente={d} />
          ))}
        </ul>
      </div>
      <p className="text-xs text-zinc-500 dark:text-zinc-400">
        «Le tocarían» son las vocalías que tendría cada uno si las que hay se repartieran en proporción a lo que preside.
        {margen > 1
          ? ` Hasta ${margen} de diferencia se considera parejo: es una sola materia, contada en cada llamado.`
          : " Una de diferencia se considera parejo."}
      </p>
    </section>
  );
}

function Docente({ docente: d }: { docente: CuentaDeDocente }) {
  // Las mesas se dibujan al abrir: son más de mil renglones entre todos.
  const [abierto, setAbierto] = useState(false);
  return (
    <li>
      <details onToggle={(e) => setAbierto(e.currentTarget.open)} className="group text-sm">
        <summary className="flex cursor-pointer list-none items-start gap-2 px-5 py-2.5 transition hover:bg-zinc-50 dark:hover:bg-zinc-800/50 [&::-webkit-details-marker]:hidden">
          <ChevronRight className="mt-0.5 h-4 w-4 shrink-0 text-zinc-400 transition group-open:rotate-90" />
          <span className={`grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 ${COLUMNAS}`}>
            <span>
              <span className="font-medium">{d.nombre}</span>
              <span className="block text-xs text-zinc-500 dark:text-zinc-400">{d.carreras.map((c) => c.nombre).join(" · ")}</span>
              <span className="block text-xs text-zinc-600 sm:hidden dark:text-zinc-300">
                Preside {d.preside} · es vocal en {d.vocal}
                {d.reparto && ` · le tocarían ${d.tocarian}`}
              </span>
            </span>
            <span className="hidden text-right tabular-nums sm:block">{d.preside}</span>
            <span className="hidden text-right tabular-nums sm:block">{d.vocal}</span>
            <span className="hidden text-right tabular-nums sm:block">{d.reparto ? d.tocarian : "—"}</span>
            <span className="text-right">
              <Diferencia docente={d} />
            </span>
          </span>
        </summary>
        {abierto && (
          <ul className="border-t border-zinc-100 bg-zinc-50 py-1.5 dark:border-zinc-800 dark:bg-zinc-950/40">
            {d.mesas.map((m) => (
              <li key={`${m.asignacion_id}-${m.fecha}`}>
                <Link
                  href={`/asignaciones/${m.asignacion_id}`}
                  className="grid gap-x-3 py-1.5 pl-11 pr-5 transition hover:bg-zinc-100 sm:grid-cols-[4.5rem_8rem_minmax(0,1fr)_8rem] dark:hover:bg-zinc-800/50"
                >
                  <span className={m.junta ? "text-zinc-400 dark:text-zinc-500" : m.preside ? "font-medium" : "text-zinc-600 dark:text-zinc-300"}>
                    {m.junta ? "junto con" : m.preside ? "Preside" : "Vocal"}
                  </span>
                  <span className="tabular-nums">{m.cuando}</span>
                  <span>
                    {m.nombre} <span className="text-zinc-500 dark:text-zinc-400">· {m.carrera}</span>
                  </span>
                  <span className="text-zinc-500 dark:text-zinc-400">{m.aula}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </details>
    </li>
  );
}

const chip = "inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium";

function Diferencia({ docente: d }: { docente: CuentaDeDocente }) {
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
  return <span className={`${chip} bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200`}>parejo</span>;
}
