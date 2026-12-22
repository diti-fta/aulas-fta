"use client";

import { useEffect } from "react";
import { NOMBRE } from "@/lib/marca";

/**
 * En vez del «Application error» genérico de Next. El caso más común: se
 * publicó una versión nueva mientras la página estaba abierta, y al guardar
 * el formulario viejo el servidor ya no lo reconoce. Ahí no se guardó nada y
 * alcanza con recargar.
 */
export default function ErrorDeLaApp({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  const versionNueva = /server action|unexpected response|failed to fetch|loading chunk|chunkloaderror/i.test(
    `${error.name} ${error.message}`
  );

  return (
    <div className="mx-auto flex min-h-[60vh] max-w-lg flex-col items-center justify-center gap-4 px-4 text-center">
      <h1 className="text-xl font-semibold">
        {versionNueva ? `Se actualizó ${NOMBRE} mientras tenías la página abierta` : "Algo salió mal"}
      </h1>
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        {versionNueva
          ? "Lo último que intentaste guardar no se guardó. Recargá la página y volvé a cargarlo."
          : "Recargá la página. Si estabas guardando algo, fijate si quedó antes de cargarlo de nuevo."}
      </p>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => location.reload()}
          className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700"
        >
          Recargar la página
        </button>
        {!versionNueva && (
          <button
            type="button"
            onClick={reset}
            className="rounded-lg border border-zinc-300 px-4 py-2 text-sm font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
          >
            Reintentar
          </button>
        )}
      </div>
      {error.digest && <p className="text-xs text-zinc-400">Código: {error.digest}</p>}
    </div>
  );
}
