"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Printer, Share2 } from "lucide-react";
import { COOKIE_FILTROS } from "@/lib/clases";
import { ATRIBUTOS_EMBEBIDA, estaEmbebida } from "@/lib/embebida";

/**
 * Piezas de la consulta pública de clases que necesitan el navegador. La
 * página anda igual sin JavaScript: los formularios son GET comunes.
 */

/**
 * Guarda en el teléfono la carrera y el año que se están mirando, así la
 * próxima vez que entre a /clases sin nada en la dirección los encuentra
 * puestos. Es una cookie y no localStorage para que el servidor la lea y
 * arme la página directamente, sin un parpadeo.
 */
export function RecordarFiltros({ valor }: { valor: string | null }) {
  useEffect(() => {
    if (valor === null) return;
    document.cookie = `${COOKIE_FILTROS}=${valor}; path=/; max-age=${60 * 60 * 24 * 365}; ${estaEmbebida() ? ATRIBUTOS_EMBEBIDA : "samesite=lax"}`;
  }, [valor]);
  return null;
}

/**
 * Un formulario GET que deja la dirección limpia (sin «anio=&q=»), para que
 * se pueda copiar y mandar tal cual. Sin JavaScript envía igual, con los
 * campos vacíos, y la página los ignora.
 */
export function FormularioConsulta({
  children,
  className,
  ruta = "/clases",
}: {
  children: React.ReactNode;
  className?: string;
  ruta?: "/clases" | "/examenes";
}) {
  const router = useRouter();
  return (
    <form
      method="get"
      action={ruta}
      className={className}
      onSubmit={(e) => {
        e.preventDefault();
        const datos = new URLSearchParams();
        for (const [clave, v] of new FormData(e.currentTarget)) {
          if (typeof v === "string" && v.trim() !== "") datos.set(clave, v.trim());
        }
        router.push(`${ruta}${datos.size ? `?${datos}` : ""}`);
      }}
    >
      {children}
    </form>
  );
}

/**
 * Comparte el enlace de la carrera y el año elegidos, sin fechas: quien lo
 * abra ve siempre el día en que lo abre. En el celular abre el menú de
 * compartir del teléfono (WhatsApp, etc.); en la computadora lo copia.
 */
export function BotonCompartir({ ruta, titulo }: { ruta: string; titulo: string }) {
  const [copiado, setCopiado] = useState(false);

  const compartir = async () => {
    const url = new URL(ruta, window.location.origin).toString();
    const tactil = window.matchMedia("(pointer: coarse)").matches;
    if (tactil && typeof navigator.share === "function") {
      try {
        await navigator.share({ title: titulo, url });
      } catch {
        // La persona cerró el menú: no hay nada que hacer.
      }
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2500);
    } catch {
      window.prompt("Copiá este enlace:", url);
    }
  };

  return (
    <button
      type="button"
      onClick={compartir}
      title="Compartir el enlace de esta carrera y año"
      className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm font-medium text-emerald-700 transition hover:bg-emerald-50 dark:text-emerald-300 dark:hover:bg-emerald-950/60"
    >
      {copiado ? <Check className="h-4 w-4" /> : <Share2 className="h-4 w-4" />}
      {copiado ? "Enlace copiado" : "Compartir"}
    </button>
  );
}

/** Imprime o guarda como PDF: la página tiene una versión aparte para el papel. */
export function BotonImprimir() {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm font-medium text-emerald-700 transition hover:bg-emerald-50 dark:text-emerald-300 dark:hover:bg-emerald-950/60"
    >
      <Printer className="h-4 w-4" />
      Imprimir o guardar PDF
    </button>
  );
}
