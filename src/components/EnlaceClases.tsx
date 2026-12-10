import Link from "next/link";
import { CalendarSearch, ChevronRight } from "lucide-react";

/** Para quien llega a una pantalla de contraseña buscando dónde tiene clase. */
export function EnlaceClases({ className = "" }: { className?: string }) {
  return (
    <Link
      href="/clases"
      className={`flex items-center gap-3 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900 transition hover:border-emerald-300 hover:bg-emerald-100 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-100 dark:hover:border-emerald-800 dark:hover:bg-emerald-950 ${className}`}
    >
      <CalendarSearch className="h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
      <span className="flex-1">¿No sos administrador? Consultá las clases acá</span>
      <ChevronRight className="h-4 w-4 shrink-0" />
    </Link>
  );
}
