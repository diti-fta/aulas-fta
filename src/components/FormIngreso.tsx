"use client";

import { useActionState } from "react";
import { KeyRound } from "lucide-react";
import { ingresar, type ResultadoIngreso } from "@/app/acciones";
import { botonPrimario, campo, etiqueta } from "@/components/ui";

/**
 * `primerIngreso`: todavía no existe ninguna cuenta. La contraseña compartida
 * de antes sirve una única vez para crear la primera, con el correo que se
 * escriba acá.
 */
export function FormIngreso({ siguiente, primerIngreso = false }: { siguiente: string; primerIngreso?: boolean }) {
  const [estado, accion, enviando] = useActionState<ResultadoIngreso, FormData>(ingresar, null);

  return (
    <form action={accion} className="space-y-4">
      <input type="hidden" name="siguiente" value={siguiente} />
      {primerIngreso && (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:bg-amber-950/50 dark:text-amber-100">
          Primer ingreso: escribí tu correo y la contraseña de administración de siempre. Con eso se crea la primera
          cuenta, con todos los permisos, y la contraseña compartida deja de servir para los demás.
        </p>
      )}
      <div>
        <label htmlFor="email" className={etiqueta}>
          Correo
        </label>
        <input
          id="email"
          name="email"
          type="email"
          autoComplete="username"
          required
          autoFocus
          className={campo}
        />
      </div>
      <div>
        <label htmlFor="clave" className={etiqueta}>
          Contraseña
        </label>
        <input
          id="clave"
          name="clave"
          type="password"
          autoComplete="current-password"
          required
          className={campo}
        />
      </div>
      {estado?.error && (
        <p role="alert" className="text-sm text-red-600 dark:text-red-400">
          {estado.error}
        </p>
      )}
      <button type="submit" disabled={enviando} className={`${botonPrimario} w-full`}>
        <KeyRound className="h-4 w-4" />
        {enviando ? "Verificando…" : "Ingresar"}
      </button>
      <p className="text-xs text-zinc-500 dark:text-zinc-400">
        Si no tenés cuenta o te olvidaste la contraseña, pedíselo al decanato o a tecnología.
      </p>
    </form>
  );
}
