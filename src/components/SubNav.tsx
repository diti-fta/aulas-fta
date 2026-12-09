"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export function SubNav({ items }: { items: { href: string; texto: string }[] }) {
  const ruta = usePathname();
  return (
    <nav className="flex gap-1 overflow-x-auto rounded-lg bg-zinc-100 p-1 dark:bg-zinc-800" aria-label="Administración">
      {items.map((i) => (
        <Link
          key={i.href}
          href={i.href}
          aria-current={ruta === i.href ? "page" : undefined}
          className={`shrink-0 rounded-md px-3 py-1.5 text-sm font-medium transition ${
            ruta === i.href
              ? "bg-white text-zinc-900 shadow-sm dark:bg-zinc-950 dark:text-zinc-100"
              : "text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200"
          }`}
        >
          {i.texto}
        </Link>
      ))}
    </nav>
  );
}
