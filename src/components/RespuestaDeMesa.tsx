"use client";

import { useState } from "react";
import { campo } from "@/components/ui";

/** Cómo se pinta cada opción al marcarla: aceptar en verde, pedir un cambio en rojo claro. */
const MARCADA = {
  acepta: "border-emerald-600 bg-emerald-50 text-emerald-900 dark:border-emerald-500 dark:bg-emerald-950/60 dark:text-emerald-100",
  cambio: "border-red-400 bg-red-50 text-red-900 dark:border-red-500 dark:bg-red-950/60 dark:text-red-100",
};

/** «Acepto» o «Necesito un cambio», con el motivo a la vista solo cuando hace falta. */
export function RespuestaDeMesa({ id }: { id: number }) {
  const [decision, setDecision] = useState<keyof typeof MARCADA | null>(null);
  const opcion = (valor: keyof typeof MARCADA, texto: string) => (
    <label
      className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium transition ${
        decision === valor
          ? MARCADA[valor]
          : "border-zinc-300 hover:bg-zinc-50 dark:border-zinc-700 dark:hover:bg-zinc-800"
      }`}
    >
      <input type="radio" name={`r-${id}`} value={valor} onChange={() => setDecision(valor)} className={`h-4 w-4 ${valor === "cambio" ? "accent-red-600" : "accent-emerald-600"}`} />
      {texto}
    </label>
  );
  return (
    <div className="group mt-3 space-y-3">
      <div className="flex flex-wrap gap-2">
        {opcion("acepta", "Acepto")}
        {opcion("cambio", "Necesito un cambio")}
      </div>
      <div className="hidden group-has-[input[value=cambio]:checked]:block">
        <MotivoDeCambio id={id} obligatorio={decision === "cambio"} />
      </div>
    </div>
  );
}

export function MotivoDeCambio({ id, obligatorio = true }: { id: number; obligatorio?: boolean }) {
  return (
    <>
      <label htmlFor={`motivo-${id}`} className="mb-1 block text-xs font-medium text-zinc-600 dark:text-zinc-400">
        Motivo y, si podés, qué día y horario te sirve
      </label>
      <textarea
        id={`motivo-${id}`}
        name={`motivo-${id}`}
        rows={3}
        maxLength={1000}
        required={obligatorio}
        placeholder="Ej.: a esa hora doy clases en otra institución. Podría el jueves 18 desde las 16."
        className={campo}
      />
    </>
  );
}
