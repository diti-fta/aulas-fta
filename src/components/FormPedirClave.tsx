"use client";

import Link from "next/link";
import { useActionState } from "react";
import { ArrowLeft, CheckCircle2, Send } from "lucide-react";
import { pedirClaveNueva, type ResultadoPedidoClave } from "@/app/acciones";
import { botonPrimario, campo, etiqueta } from "@/components/ui";
import { Contacto } from "@/components/Contacto";

/** El pedido de contraseña nueva. Al enviarlo, la misma respuesta haya cuenta o no. */
export function FormPedirClave() {
  const [estado, accion, enviando] = useActionState<ResultadoPedidoClave, FormData>(pedirClaveNueva, null);

  if (estado?.ok) {
    return (
      <div className="space-y-4 text-sm">
        <p role="status" className="flex items-start gap-2 rounded-lg bg-emerald-50 px-3 py-3 text-emerald-950 dark:bg-emerald-950/50 dark:text-emerald-50">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            Listo. Si <strong>{estado.email}</strong> tiene una cuenta activa, el pedido ya le llegó a <Contacto />,
            que te va a pasar una contraseña provisoria por WhatsApp o en persona.
          </span>
        </p>
        <p className="text-zinc-600 dark:text-zinc-300">
          Con esa contraseña entrás y la cambiás por una tuya. Si recordás la tuya antes, entrá con ella y el pedido se
          cancela solo.
        </p>
        <VolverAIngresar />
      </div>
    );
  }

  return (
    <form action={accion} className="space-y-4">
      <p className="text-sm text-zinc-600 dark:text-zinc-300">
        Escribí el correo con el que entrás. Por ahora la app no manda correos: el pedido le llega a <Contacto />, que te
        pasa una contraseña provisoria.
      </p>
      <div>
        <label htmlFor="email" className={etiqueta}>
          Correo
        </label>
        <input id="email" name="email" type="email" autoComplete="username" required autoFocus className={campo} />
      </div>
      {estado?.ok === false && (
        <p role="alert" className="text-sm text-red-600 dark:text-red-400">
          {estado.mensaje}
        </p>
      )}
      <button type="submit" disabled={enviando} className={`${botonPrimario} w-full`}>
        <Send className="h-4 w-4" />
        {enviando ? "Enviando…" : "Pedir una contraseña nueva"}
      </button>
      <VolverAIngresar />
    </form>
  );
}

function VolverAIngresar() {
  return (
    <Link href="/ingresar" className="inline-flex items-center gap-1.5 text-sm text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100">
      <ArrowLeft className="h-4 w-4" />
      Volver a Ingresar
    </Link>
  );
}
