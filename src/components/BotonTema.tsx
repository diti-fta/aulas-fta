"use client";

import { Moon, Sun } from "lucide-react";

/** Alterna claro y oscuro, y lo recuerda en este navegador. */
export function BotonTema() {
  const alternar = () => {
    const oscuro = !document.documentElement.classList.contains("dark");
    document.documentElement.classList.toggle("dark", oscuro);
    try {
      localStorage.setItem("tema", oscuro ? "oscuro" : "claro");
    } catch {
      // Sin almacenamiento (modo privado estricto): el cambio vale hasta recargar.
    }
  };

  return (
    <button
      type="button"
      onClick={alternar}
      title="Cambiar entre modo claro y oscuro"
      aria-label="Cambiar entre modo claro y oscuro"
      className="rounded-lg p-2 text-zinc-500 transition hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
    >
      <Sun className="hidden h-5 w-5 dark:block" />
      <Moon className="h-5 w-5 dark:hidden" />
    </button>
  );
}
