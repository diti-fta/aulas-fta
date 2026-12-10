"use client";

import { useEffect } from "react";

/**
 * Última red de la pantalla del televisor: si algo falla al armarla, en vez
 * del error genérico (que no se recarga y deja al televisor trabado hasta que
 * alguien lo toque) muestra un aviso y vuelve a intentar sola.
 */
export default function ErrorPantalla() {
  useEffect(() => {
    const intento = setTimeout(() => location.reload(), 30_000);
    return () => clearTimeout(intento);
  }, []);

  return (
    <div className="flex h-screen items-center justify-center bg-zinc-950 px-[5vw] text-center text-[min(3vw,4.5vh)] text-zinc-400">
      Sin conexión con el sistema. Reintentando…
    </div>
  );
}
