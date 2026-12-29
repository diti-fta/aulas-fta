import { NOMBRE, NOMBRE_COMPLETO } from "@/lib/marca";

/** El pie de todas las páginas: qué es la app, de quién es y quién la hizo. */
export function PiePagina() {
  return (
    <footer className="border-t print:hidden border-zinc-200 px-4 py-4 text-center text-xs leading-relaxed text-zinc-500 dark:border-zinc-800 dark:text-zinc-500">
      <p>
        <span className="font-semibold text-zinc-700 dark:text-zinc-300">{NOMBRE}</span> · {NOMBRE_COMPLETO}
      </p>
      <p>
        Facultad de Turismo y Ambiente — Universidad Provincial de Córdoba ·{" "}
        <span title="Dirección de Innovación y Tecnología">Hecho en DITI</span>
      </p>
    </footer>
  );
}
