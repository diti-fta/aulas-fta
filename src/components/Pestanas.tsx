"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CalendarDays, ClipboardList, PlusCircle, Search } from "lucide-react";

const PESTANAS = [
  { href: "/asignar", texto: "Asignar aula", Icono: PlusCircle },
  { href: "/disponibilidad", texto: "Disponibilidad", Icono: Search },
  { href: "/agenda", texto: "Agenda", Icono: CalendarDays },
];
/** Solo con sesión: las mesas sin publicar no son para todos. */
const EXAMENES = { href: "/mesas", texto: "Exámenes", Icono: ClipboardList };

export function Pestanas({ conSesion }: { conSesion: boolean }) {
  const ruta = usePathname();
  return (
    <nav className="-mb-px flex gap-1 overflow-x-auto" aria-label="Secciones">
      {(conSesion ? [...PESTANAS, EXAMENES] : PESTANAS).map(({ href, texto, Icono }) => {
        const activa =
          ruta === href ||
          ruta.startsWith(`${href}/`) ||
          (href === "/agenda" && ruta.startsWith("/asignaciones"));
        return (
          <Link
            key={href}
            href={href}
            aria-current={activa ? "page" : undefined}
            className={`flex shrink-0 items-center gap-1.5 border-b-2 px-2 py-3 text-sm font-medium transition sm:gap-2 sm:px-3 ${
              activa
                ? "border-emerald-600 text-emerald-700 dark:border-emerald-400 dark:text-emerald-300"
                : "border-transparent text-zinc-500 hover:border-zinc-300 hover:text-zinc-800 dark:text-zinc-400 dark:hover:border-zinc-600 dark:hover:text-zinc-200"
            }`}
          >
            <Icono className="h-4 w-4" />
            {texto}
          </Link>
        );
      })}
    </nav>
  );
}
