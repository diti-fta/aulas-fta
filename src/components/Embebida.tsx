"use client";

import { Maximize2 } from "lucide-react";
import { estaEmbebida } from "@/lib/embebida";

/**
 * «Abrir en pestaña completa»: lleva a la misma página, fuera del aula. Se ve
 * solo cuando la app está embebida (la clase «embebida» la pone el script de
 * src/app/layout.tsx antes de pintar).
 */
export function AbrirEnPestana() {
  return (
    <a
      href="/agenda"
      target="_blank"
      rel="noopener"
      onClick={(e) => {
        e.currentTarget.href = location.href;
      }}
      title="Abrir en pestaña completa"
      aria-label="Abrir en pestaña completa"
      className="hidden items-center gap-1.5 rounded-lg p-2 text-sm text-zinc-500 transition hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100 [.embebida_&]:inline-flex"
    >
      <Maximize2 className="h-5 w-5" />
      <span className="hidden md:inline">Pestaña completa</span>
    </a>
  );
}

/**
 * Un enlace a una página que no se deja abrir adentro de otra, como los
 * permisos de Google: embebida, sale a una pestaña nueva.
 */
export function EnlaceQueSale({
  href,
  className,
  children,
}: {
  href: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <a
      href={href}
      className={className}
      onClick={(e) => {
        if (estaEmbebida()) e.currentTarget.target = "_blank";
      }}
    >
      {children}
    </a>
  );
}
