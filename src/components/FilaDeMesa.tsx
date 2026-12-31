import Link from "next/link";
import type { MesaBuscable } from "@/lib/buscar-mesas";
import { fechaConDia } from "@/lib/fechas";

/** Un renglón de la lista de mesas de Exámenes: lleva a su ficha. */
export function FilaDeMesa({ mesa: m }: { mesa: MesaBuscable }) {
  return (
    <li>
      <Link
        href={`/asignaciones/${m.asignacion_id}`}
        className="grid gap-x-4 gap-y-0.5 px-5 py-2.5 text-sm transition hover:bg-zinc-50 sm:grid-cols-[8.5rem_minmax(0,1fr)_9rem_minmax(0,15rem)] dark:hover:bg-zinc-800/50"
      >
        <span className={`tabular-nums ${m.suspendida ? "text-zinc-400 line-through" : ""}`}>
          <span className="font-medium">{fechaConDia(m.fecha)}</span> {m.hora_inicio}
        </span>
        <span>
          <span className="font-medium">{m.nombre}</span>
          <span className="text-zinc-500 dark:text-zinc-400">{m.detalle && ` · ${m.detalle}`}</span>
          {m.carrera && <span className="block text-xs text-zinc-500 dark:text-zinc-400">{m.carrera}</span>}
        </span>
        <span className="text-zinc-600 dark:text-zinc-300">{m.aula}</span>
        <span className="text-zinc-500 dark:text-zinc-400">{m.integrantes}</span>
      </Link>
    </li>
  );
}
