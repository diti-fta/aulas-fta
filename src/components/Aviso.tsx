import { CheckCircle2, AlertTriangle } from "lucide-react";

/**
 * El resultado de la última acción, que viaja en la dirección
 * (?aviso=…&tipo=ok|error). Así se ve aunque el navegador no corra JavaScript.
 */
export function Aviso({ aviso, tipo }: { aviso?: string | string[]; tipo?: string | string[] }) {
  const texto = Array.isArray(aviso) ? aviso[0] : aviso;
  if (!texto) return null;
  const ok = (Array.isArray(tipo) ? tipo[0] : tipo) !== "error";
  return (
    <div
      role={ok ? "status" : "alert"}
      className={`mb-5 flex items-start gap-3 rounded-xl border px-4 py-3 text-sm ${
        ok
          ? "border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-100"
          : "border-red-200 bg-red-50 text-red-900 dark:border-red-900 dark:bg-red-950/50 dark:text-red-100"
      }`}
    >
      {ok ? (
        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
      ) : (
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
      )}
      <p>{texto}</p>
    </div>
  );
}
