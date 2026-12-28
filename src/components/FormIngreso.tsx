"use client";

import Link from "next/link";
import { useActionState, useEffect, useState } from "react";
import { ExternalLink, KeyRound } from "lucide-react";
import { ingresar, type ResultadoIngreso } from "@/app/acciones";
import { botonPrimario, campo, etiqueta } from "@/components/ui";
import { CampoClave } from "@/components/CampoClave";
import { Contacto } from "@/components/Contacto";
import { dejaGuardarCookies, estaEmbebida } from "@/lib/embebida";

/**
 * `primerIngreso`: todavía no existe ninguna cuenta. La contraseña compartida
 * de antes sirve una única vez para crear la primera, con el correo que se
 * escriba acá.
 */
export function FormIngreso({ siguiente, primerIngreso = false }: { siguiente: string; primerIngreso?: boolean }) {
  const [estado, accion, enviando] = useActionState<ResultadoIngreso, FormData>(ingresar, null);
  // Adentro del aula la sesión se guarda distinto, y hay navegadores que no dejan.
  const [lugar, setLugar] = useState<"normal" | "embebida" | "bloqueada">("normal");
  useEffect(() => {
    if (estaEmbebida()) setLugar(dejaGuardarCookies() ? "embebida" : "bloqueada");
  }, []);

  if (lugar === "bloqueada") {
    return (
      <div className="space-y-4">
        <p className="text-sm">
          Este navegador no deja iniciar sesión dentro del aula. Abrí la app en una pestaña aparte e ingresá ahí.
        </p>
        <a
          href={`/ingresar?siguiente=${encodeURIComponent(siguiente)}`}
          target="_blank"
          rel="noopener"
          className={`${botonPrimario} w-full`}
        >
          <ExternalLink className="h-4 w-4" />
          Abrir en pestaña completa
        </a>
      </div>
    );
  }

  return (
    <form action={accion} className="space-y-4">
      <input type="hidden" name="siguiente" value={siguiente} />
      {lugar === "embebida" && <input type="hidden" name="embebida" value="1" />}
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
        <div className="flex items-baseline justify-between gap-2">
          <label htmlFor="clave" className={etiqueta}>
            Contraseña
          </label>
          {/* En el primer ingreso todavía no hay cuentas: no hay nada que recuperar. */}
          {!primerIngreso && (
            <Link href="/ingresar/olvide" className="text-xs font-medium text-emerald-700 hover:underline dark:text-emerald-400">
              ¿Olvidaste tu contraseña?
            </Link>
          )}
        </div>
        <CampoClave id="clave" name="clave" autoComplete="current-password" required />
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
        Si no tenés cuenta, escribile a <Contacto />.
      </p>
    </form>
  );
}
