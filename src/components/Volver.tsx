"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowLeft } from "lucide-react";

/**
 * Volver, desde el detalle de una asignación, al lugar de donde se salió: la
 * misma vista, con la fecha y los filtros que tenía, y a la misma altura.
 *
 * `RecordarLugar` (en el layout) anota dónde estaba la persona cada vez que
 * abre un detalle o las opciones de una mesa. Vive en sessionStorage: es de cada pestaña y se olvida al
 * cerrarla. Sin JavaScript o con el almacenamiento bloqueado, el enlace lleva
 * a la agenda o a donde diga `porDefecto`.
 */
const CLAVE = "aulas:volver";
const CLAVE_RESTAURAR = "aulas:volver-ya";

type Lugar = { ruta: string; y: number; caja?: { x: number; y: number } };

const NOMBRES: [string, string][] = [
  ["/agenda", "Agenda"],
  ["/disponibilidad", "Disponibilidad"],
  ["/asignar", "Asignar aula"],
  ["/mesas/propuesta", "Propuesta a los docentes"],
  ["/mesas/vocalias", "Vocalías"],
  ["/mesas", "Exámenes"],
  ["/admin/registro", "Registro"],
];

const nombreDe = (ruta: string) => NOMBRES.find(([r]) => ruta === r || ruta.startsWith(`${r}?`))?.[1];

/** La grilla de la semana completa se desplaza por dentro, no con la página. */
const caja = () => document.querySelector<HTMLElement>("[data-desplazable]");

function leer(): Lugar | null {
  try {
    const lugar = JSON.parse(sessionStorage.getItem(CLAVE) ?? "null");
    return lugar && typeof lugar.ruta === "string" && nombreDe(lugar.ruta) ? lugar : null;
  } catch {
    return null;
  }
}

export function RecordarLugar() {
  const ruta = usePathname();

  useEffect(() => {
    const anotar = (e: MouseEvent) => {
      const enlace = e.target instanceof Element ? e.target.closest<HTMLAnchorElement>("a[href^='/asignaciones/'], a[href^='/mesas/opciones']") : null;
      if (!enlace) return;
      const donde = new URL(location.href);
      // El aviso de «se guardó» no tiene que volver a aparecer.
      donde.searchParams.delete("aviso");
      donde.searchParams.delete("tipo");
      const lugar: Lugar = { ruta: donde.pathname + donde.search, y: window.scrollY };
      if (!nombreDe(lugar.ruta)) return;
      const c = caja();
      if (c) lugar.caja = { x: c.scrollLeft, y: c.scrollTop };
      try {
        sessionStorage.setItem(CLAVE, JSON.stringify(lugar));
      } catch {
        // Sin almacenamiento: se vuelve a la agenda.
      }
    };
    // En la captura: antes de que el enlace navegue.
    document.addEventListener("click", anotar, true);
    return () => document.removeEventListener("click", anotar, true);
  }, []);

  useEffect(() => {
    const lugar = leer();
    try {
      if (!lugar || sessionStorage.getItem(CLAVE_RESTAURAR) !== "1" || !lugar.ruta.startsWith(ruta)) return;
      sessionStorage.removeItem(CLAVE_RESTAURAR);
    } catch {
      return;
    }
    // Después de que Next acomode la página nueva.
    const cuadro = requestAnimationFrame(() => {
      window.scrollTo(0, lugar.y);
      if (lugar.caja) caja()?.scrollTo(lugar.caja.x, lugar.caja.y);
    });
    return () => cancelAnimationFrame(cuadro);
  }, [ruta]);

  return null;
}

export function Volver({ porDefecto = "/agenda" }: { porDefecto?: string }) {
  const router = useRouter();
  const [lugar, setLugar] = useState<Lugar | null>(null);
  useEffect(() => setLugar(leer()), []);

  const ruta = lugar?.ruta ?? porDefecto;
  return (
    <Link
      href={ruta}
      onClick={(e) => {
        if (!lugar || e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) return;
        e.preventDefault();
        try {
          sessionStorage.setItem(CLAVE_RESTAURAR, "1");
        } catch {
          // Vuelve igual, arriba de todo.
        }
        router.push(ruta, { scroll: false });
      }}
      className="inline-flex items-center gap-1.5 text-sm text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
    >
      <ArrowLeft className="h-4 w-4" />
      {nombreDe(ruta) ?? "Agenda"}
    </Link>
  );
}

/** Para los formularios que terminan afuera del detalle (Eliminar): a dónde ir. */
export function CampoVolver({ name }: { name: string }) {
  const [ruta, setRuta] = useState("");
  useEffect(() => setRuta(leer()?.ruta ?? ""), []);
  return <input type="hidden" name={name} value={ruta} />;
}
