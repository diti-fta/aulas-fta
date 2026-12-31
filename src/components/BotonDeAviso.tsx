"use client";

import { useActionState } from "react";
import { dejarAsi, volverAMostrar, type ResultadoAviso } from "@/app/(sitio)/mesas/avisos";

/**
 * «Dejar así» en un aviso, o «Volver a mostrar» en uno que se dejó así. Se
 * queda en el mismo lugar de la página, para poder seguir con el próximo.
 */
export function BotonDeAviso({
  turnoId,
  claves,
  visto = false,
  mesa,
  className = "font-semibold underline underline-offset-2",
}: {
  turnoId: number;
  claves: string[];
  visto?: boolean;
  /** Para quien no ve la pantalla: de qué mesa es. */
  mesa: string;
  className?: string;
}) {
  const [resultado, accion, enviando] = useActionState<ResultadoAviso, FormData>(visto ? volverAMostrar : dejarAsi, null);
  const texto = visto ? "Volver a mostrar" : "Dejar así";
  return (
    <form action={accion} className="inline">
      <input type="hidden" name="turno_id" value={turnoId} />
      {claves.map((c) => (
        <input key={c} type="hidden" name="clave" value={c} />
      ))}
      <button
        type="submit"
        disabled={enviando}
        aria-label={`${texto}: ${mesa}`}
        title={visto ? undefined : "Saca este aviso. Vuelve solo si cambia algo de estas mesas."}
        className={`whitespace-nowrap disabled:opacity-60 ${className}`}
      >
        {enviando ? "Guardando…" : texto}
      </button>
      {resultado && (
        <span role="alert" className="block font-medium">
          {resultado.error}
        </span>
      )}
    </form>
  );
}
