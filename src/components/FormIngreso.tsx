"use client";

import { useActionState } from "react";
import { KeyRound } from "lucide-react";
import { ingresar, type ResultadoIngreso } from "@/app/acciones";
import { botonPrimario, campo, etiqueta } from "@/components/ui";

export function FormIngreso({ siguiente }: { siguiente: string }) {
  const [estado, accion, enviando] = useActionState<ResultadoIngreso, FormData>(ingresar, null);

  return (
    <form action={accion} className="space-y-4">
      <input type="hidden" name="siguiente" value={siguiente} />
      <div>
        <label htmlFor="clave" className={etiqueta}>
          Contraseña de administración
        </label>
        <input
          id="clave"
          name="clave"
          type="password"
          autoComplete="current-password"
          required
          autoFocus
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
    </form>
  );
}
