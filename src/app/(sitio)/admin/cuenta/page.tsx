import type { Metadata } from "next";
import { KeyRound } from "lucide-react";
import { cambiarClave } from "../acciones";
import { LARGO_MINIMO_CLAVE } from "@/lib/auth";
import { listarAreas } from "@/lib/datos";
import { exigirSeccion } from "@/lib/paginas";
import { ROLES, puedeTodasLasAreas } from "@/lib/permisos";
import { Aviso } from "@/components/Aviso";
import { botonPrimario, campo, etiqueta, tarjeta } from "@/components/ui";

export const metadata: Metadata = { title: "Mi cuenta" };
export const dynamic = "force-dynamic";

export default async function MiCuenta({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const usuario = await exigirSeccion("/admin/cuenta");
  const areas = (await listarAreas()).filter((a) => usuario.areas.includes(a.id));
  const rol = ROLES.find((r) => r.valor === usuario.rol);

  return (
    <div className="grid max-w-4xl gap-6 lg:grid-cols-2">
      <div className="lg:col-span-2">
        <Aviso aviso={sp.aviso} tipo={sp.tipo} />
      </div>

      <section className={`${tarjeta} space-y-3 p-5 text-sm`}>
        <h2 className="font-semibold">Tu cuenta</h2>
        <dl className="space-y-2">
          <div>
            <dt className="text-xs text-zinc-500 dark:text-zinc-400">Nombre</dt>
            <dd>{usuario.nombre}</dd>
          </div>
          <div>
            <dt className="text-xs text-zinc-500 dark:text-zinc-400">Correo</dt>
            <dd>{usuario.email}</dd>
          </div>
          <div>
            <dt className="text-xs text-zinc-500 dark:text-zinc-400">Rol</dt>
            <dd>
              {rol?.nombre}
              <span className="block text-xs text-zinc-500 dark:text-zinc-400">{rol?.descripcion}</span>
            </dd>
          </div>
          {!puedeTodasLasAreas(usuario) && (
            <div>
              <dt className="text-xs text-zinc-500 dark:text-zinc-400">A cargo de</dt>
              <dd>{areas.length > 0 ? areas.map((a) => a.nombre).join(", ") : "Ninguna carrera ni área todavía"}</dd>
            </div>
          )}
        </dl>
        <p className="text-xs text-zinc-500 dark:text-zinc-400">
          Para cambiar tu nombre, tu correo o lo que tenés a cargo, pedíselo al decanato o a tecnología.
        </p>
      </section>

      <form action={cambiarClave} className={`${tarjeta} space-y-4 p-5`}>
        <input type="hidden" name="volver" value="/admin/cuenta" />
        <h2 className="text-sm font-semibold">Cambiar tu contraseña</h2>
        {usuario.debeCambiar ? (
          <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-950/50 dark:text-amber-100">
            Entraste con una contraseña provisoria. Elegí una propia para poder guardar cambios.
          </p>
        ) : (
          <p className="text-sm text-zinc-600 dark:text-zinc-300">
            Al cambiarla se cierran tus sesiones abiertas en otros dispositivos.
          </p>
        )}
        <div>
          <label className={etiqueta} htmlFor="actual">
            {usuario.debeCambiar ? "Contraseña provisoria" : "Contraseña actual"}
          </label>
          <input id="actual" name="actual" type="password" autoComplete="current-password" required className={campo} />
        </div>
        <div>
          <label className={etiqueta} htmlFor="nueva">Contraseña nueva ({LARGO_MINIMO_CLAVE} caracteres o más)</label>
          <input id="nueva" name="nueva" type="password" autoComplete="new-password" minLength={LARGO_MINIMO_CLAVE} required className={campo} />
        </div>
        <div>
          <label className={etiqueta} htmlFor="repetida">Repetila</label>
          <input id="repetida" name="repetida" type="password" autoComplete="new-password" minLength={LARGO_MINIMO_CLAVE} required className={campo} />
        </div>
        <button type="submit" className={botonPrimario}>
          <KeyRound className="h-4 w-4" />
          Cambiar contraseña
        </button>
      </form>
    </div>
  );
}
