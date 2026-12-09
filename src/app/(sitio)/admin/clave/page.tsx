import type { Metadata } from "next";
import { KeyRound } from "lucide-react";
import { cambiarClave } from "../acciones";
import { Aviso } from "@/components/Aviso";
import { botonPrimario, campo, etiqueta, tarjeta } from "@/components/ui";

export const metadata: Metadata = { title: "Contraseña" };
export const dynamic = "force-dynamic";

export default async function AdminClave({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  return (
    <div className="max-w-md space-y-6">
      <Aviso aviso={sp.aviso} tipo={sp.tipo} />
      <form action={cambiarClave} className={`${tarjeta} space-y-4 p-5`}>
        <input type="hidden" name="volver" value="/admin/clave" />
        <p className="text-sm text-zinc-600 dark:text-zinc-300">
          Es una sola contraseña, compartida por coordinación y gestión. Al cambiarla se cierran las sesiones abiertas
          en otros dispositivos.
        </p>
        <div>
          <label className={etiqueta} htmlFor="actual">Contraseña actual</label>
          <input id="actual" name="actual" type="password" autoComplete="current-password" required className={campo} />
        </div>
        <div>
          <label className={etiqueta} htmlFor="nueva">Contraseña nueva (8 caracteres o más)</label>
          <input id="nueva" name="nueva" type="password" autoComplete="new-password" minLength={8} required className={campo} />
        </div>
        <div>
          <label className={etiqueta} htmlFor="repetida">Repetila</label>
          <input id="repetida" name="repetida" type="password" autoComplete="new-password" minLength={8} required className={campo} />
        </div>
        <button type="submit" className={botonPrimario}>
          <KeyRound className="h-4 w-4" />
          Cambiar contraseña
        </button>
      </form>
    </div>
  );
}
