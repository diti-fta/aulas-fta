import { CheckCircle2, AlertTriangle } from "lucide-react";

/**
 * El resultado de la última acción, que viaja en la dirección
 * (?aviso=…&tipo=ok|error|atencion). Así se ve aunque el navegador no corra
 * JavaScript. «atencion» es «se guardó, pero algo de afuera falló».
 */
export function Aviso({ aviso, tipo }: { aviso?: string | string[]; tipo?: string | string[] }) {
  const texto = Array.isArray(aviso) ? aviso[0] : aviso;
  if (!texto) return null;
  const clase = Array.isArray(tipo) ? tipo[0] : tipo;
  const ok = clase !== "error" && clase !== "atencion";
  return (
    <div
      role={ok ? "status" : "alert"}
      className={`mb-5 flex items-start gap-3 rounded-xl border px-4 py-3 text-sm ${
        ok
          ? "border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-100"
          : clase === "atencion"
            ? "border-amber-200 bg-amber-50 text-amber-950 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-100"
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
