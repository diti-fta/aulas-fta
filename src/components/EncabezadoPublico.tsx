import Link from "next/link";
import { Building2, ClipboardList, GraduationCap } from "lucide-react";
import { AbrirEnPestana } from "@/components/Embebida";
import { BotonTema } from "@/components/BotonTema";
import { NOMBRE, NOMBRE_COMPLETO } from "@/lib/marca";

const SECCIONES = [
  { id: "clases", href: "/clases", texto: "Clases", Icono: GraduationCap },
  { id: "examenes", href: "/examenes", texto: "Exámenes finales", Icono: ClipboardList },
] as const;

/** El encabezado de las dos consultas para estudiantes, con el paso de una a la otra. */
export function EncabezadoPublico({
  seccion,
  conSesion,
  filtros,
}: {
  seccion: (typeof SECCIONES)[number]["id"];
  conSesion: boolean;
  /** La carrera y el año elegidos, para no perderlos al cambiar: «carrera=hoteleria&anio=2». */
  filtros: string;
}) {
  return (
    <header className="border-b border-zinc-200 bg-white print:hidden dark:border-zinc-800 dark:bg-zinc-950">
      <div className="mx-auto max-w-3xl px-4 pt-3">
        <div className="flex items-center justify-between gap-3">
          <Link href={SECCIONES.find((s) => s.id === seccion)!.href} className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-600 text-white">
              <Building2 className="h-5 w-5" />
            </span>
            <span className="min-w-0 leading-tight">
              <span className="block text-sm font-semibold tracking-wide">{NOMBRE}</span>
              <span className="block text-[11px] leading-tight text-zinc-500 dark:text-zinc-400">{NOMBRE_COMPLETO}</span>
            </span>
          </Link>
          <div className="flex shrink-0 items-center gap-1">
            <AbrirEnPestana />
            <BotonTema />
            <Link
              href={conSesion ? "/agenda" : "/ingresar"}
              className="rounded-lg px-2 py-1.5 text-xs text-zinc-500 transition hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
            >
              {conSesion ? "Gestión" : "Ingresar (gestión)"}
            </Link>
          </div>
        </div>
        <nav className="-mb-px mt-1 flex gap-1" aria-label="Consultas">
          {SECCIONES.map(({ id, href, texto, Icono }) => (
            <Link
              key={id}
              href={filtros ? `${href}?${filtros}` : href}
              aria-current={id === seccion ? "page" : undefined}
              className={`flex items-center gap-1.5 border-b-2 px-2 py-2.5 text-sm font-medium transition ${
                id === seccion
                  ? "border-emerald-600 text-emerald-700 dark:border-emerald-400 dark:text-emerald-300"
                  : "border-transparent text-zinc-500 hover:border-zinc-300 hover:text-zinc-800 dark:text-zinc-400 dark:hover:border-zinc-600 dark:hover:text-zinc-200"
              }`}
            >
              <Icono className="h-4 w-4" />
              {texto}
            </Link>
          ))}
        </nav>
      </div>
    </header>
  );
}
