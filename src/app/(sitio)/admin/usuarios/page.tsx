import type { Metadata } from "next";
import { KeyRound, Pencil, Save, X } from "lucide-react";
import { actualizarUsuario, descartarPedidoClave } from "../acciones";
import { listarAreas } from "@/lib/datos";
import { exigirSeccion } from "@/lib/paginas";
import { ROLES, nombreDeRol } from "@/lib/permisos";
import { momentoLegible } from "@/lib/registro";
import { listarUsuarios } from "@/lib/usuarios";
import { Aviso } from "@/components/Aviso";
import { BotonNuevaClave, CasillasAreas, PanelCuentas, type Sugerida } from "@/components/Cuentas";
import { botonChico, botonPrimario, botonSecundario, campo, etiqueta, tarjeta } from "@/components/ui";

export const metadata: Metadata = { title: "Usuarios" };
export const dynamic = "force-dynamic";

const VOLVER = "/admin/usuarios";

const insignia = "rounded px-1.5 py-0.5 text-[11px] font-medium";

export default async function AdminUsuarios({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const yo = await exigirSeccion(VOLVER);
  const [usuarios, todasLasAreas] = await Promise.all([listarUsuarios(), listarAreas()]);
  const areas = todasLasAreas.map(({ id, nombre, tipo }) => ({ id, nombre, tipo }));
  const nombreArea = new Map(todasLasAreas.map((a) => [a.id, a.nombre]));
  const pedidos = usuarios.filter((u) => u.pidio_ms !== null);

  // Cuentas sugeridas: los responsables cargados en Carreras y áreas cuyo
  // correo todavía no tiene cuenta. Si un correo está en varias áreas, una
  // sola cuenta las tiene a todas.
  const conCuenta = new Set(usuarios.map((u) => u.email));
  const sugeridas = new Map<string, Sugerida>();
  for (const a of todasLasAreas) {
    const email = a.email?.trim().toLowerCase();
    if (!a.activa || !a.responsable || !email || conCuenta.has(email)) continue;
    const s = sugeridas.get(email) ?? { nombre: a.responsable, email, areas: [] };
    s.areas.push({ id: a.id, nombre: a.nombre });
    sugeridas.set(email, s);
  }

  return (
    <div className="space-y-6">
      <Aviso aviso={sp.aviso} tipo={sp.tipo} />

      {pedidos.length > 0 && (
        <section id="pedidos" className="scroll-mt-32 rounded-xl border border-amber-300 bg-amber-50 p-5 text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-50">
          <h2 className="flex items-center gap-2 text-sm font-semibold">
            <KeyRound className="h-4 w-4" />
            Pedidos de contraseña nueva ({pedidos.length})
          </h2>
          <p className="mt-1 text-sm opacity-90">
            Antes de generarla, confirmá con la persona que el pedido es suyo: cualquiera puede escribir un correo en
            Ingresar. Después tocá «Nueva contraseña» en su cuenta y pasásela por WhatsApp o en persona. Si entra con su
            contraseña de siempre, el pedido se borra solo.
          </p>
          <ul className="mt-3 space-y-2">
            {pedidos.map((u) => (
              <li key={u.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white px-3 py-2 text-sm text-zinc-900 dark:bg-zinc-900 dark:text-zinc-100">
                <span className="min-w-0">
                  <span className="font-medium">{u.nombre}</span>{" "}
                  <span className="text-zinc-500 dark:text-zinc-400">{u.email}</span>
                  <span className="block text-xs text-zinc-500 dark:text-zinc-400">Lo pidió el {momentoLegible(u.pidio_ms)}</span>
                </span>
                <span className="flex flex-wrap items-center gap-2">
                  {u.id !== yo.id && (
                    <a href={`#u-${u.id}`} className={`${botonChico} bg-emerald-600 py-1.5 text-white hover:bg-emerald-700`}>
                      <KeyRound className="h-3.5 w-3.5" />
                      Ir a su cuenta
                    </a>
                  )}
                  <form action={descartarPedidoClave}>
                    <input type="hidden" name="id" value={u.id} />
                    <input type="hidden" name="volver" value={VOLVER} />
                    <button
                      type="submit"
                      title="Sacar el pedido de la lista sin cambiarle la contraseña"
                      className={`${botonChico} border border-zinc-300 py-1.5 hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800`}
                    >
                      <X className="h-3.5 w-3.5" />
                      Descartar
                    </button>
                  </form>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className={`${tarjeta} space-y-3 p-5`}>
        <h2 className="text-sm font-semibold">Cuenta nueva</h2>
        <p className="text-sm text-zinc-600 dark:text-zinc-300">
          La app genera una contraseña provisoria que se muestra una sola vez. Pasásela a la persona: al entrar la tiene
          que cambiar antes de poder guardar nada.
        </p>
        <PanelCuentas areas={areas} sugeridas={[...sugeridas.values()]} />
      </section>

      <section className={tarjeta}>
        <h2 className="border-b border-zinc-200 px-5 py-3 text-sm font-semibold dark:border-zinc-800">
          Cuentas ({usuarios.length})
        </h2>
        <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
          {usuarios.map((u) => (
            <li
              key={u.id}
              id={`u-${u.id}`}
              className={`scroll-mt-32 px-5 py-3 target:bg-amber-50 dark:target:bg-amber-950/30 ${u.activo ? "" : "opacity-60"}`}
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 text-sm">
                  <p className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{u.nombre}</span>
                    <span className="text-zinc-500 dark:text-zinc-400">{u.email}</span>
                    {u.id === yo.id && <span className={`${insignia} bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-200`}>Vos</span>}
                    {!u.activo && <span className={`${insignia} bg-zinc-200 dark:bg-zinc-700`}>Desactivada</span>}
                    {u.activo && u.debe_cambiar && (
                      <span className={`${insignia} bg-amber-100 text-amber-800 dark:bg-amber-900/60 dark:text-amber-200`}>Contraseña provisoria</span>
                    )}
                    {u.pidio_ms !== null && (
                      <span className={`${insignia} bg-amber-100 text-amber-800 dark:bg-amber-900/60 dark:text-amber-200`}>Pidió contraseña nueva</span>
                    )}
                    {u.bloqueado && (
                      <span className={`${insignia} bg-red-100 text-red-800 dark:bg-red-900/60 dark:text-red-200`}>Frenada por intentos fallidos</span>
                    )}
                  </p>
                  <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                    {nombreDeRol(u.rol)}
                    {u.rol === "area" &&
                      ` · ${u.areas.length > 0 ? u.areas.map((id) => nombreArea.get(id) ?? "?").join(", ") : "sin carreras ni áreas"}`}
                    {" · "}
                    {u.ultimo_ms ? `último ingreso ${momentoLegible(u.ultimo_ms)}` : "nunca ingresó"}
                  </p>
                </div>
                {u.id !== yo.id && <BotonNuevaClave id={u.id} nombre={u.nombre} />}
              </div>

              <details className="mt-2">
                <summary className={`${botonSecundario} cursor-pointer px-3 py-1 text-xs`}>
                  <Pencil className="h-3.5 w-3.5" />
                  Editar
                </summary>
                <form action={actualizarUsuario} className="mt-3 space-y-3 rounded-lg bg-zinc-50 p-3 dark:bg-zinc-800/50">
                  <input type="hidden" name="id" value={u.id} />
                  <input type="hidden" name="volver" value={VOLVER} />
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    <div>
                      <label className={etiqueta} htmlFor={`u-nombre-${u.id}`}>Nombre y apellido</label>
                      <input id={`u-nombre-${u.id}`} name="nombre" defaultValue={u.nombre} required className={campo} />
                    </div>
                    <div>
                      <label className={etiqueta} htmlFor={`u-email-${u.id}`}>Correo</label>
                      <input id={`u-email-${u.id}`} name="email" type="email" defaultValue={u.email} required className={campo} />
                    </div>
                    <div>
                      <label className={etiqueta} htmlFor={`u-rol-${u.id}`}>Rol</label>
                      <select id={`u-rol-${u.id}`} name="rol" defaultValue={u.rol} className={campo}>
                        {ROLES.map((r) => (
                          <option key={r.valor} value={r.valor}>{r.nombre}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    Las carreras y áreas a cargo solo cuentan con el rol «Carrera o área»: los otros dos roles ya pueden
                    todas.
                  </p>
                  <CasillasAreas areas={areas} marcadas={u.areas} prefijo={`u-${u.id}-area`} />
                  <label className="flex items-center gap-2 text-sm">
                    <input type="checkbox" name="activo" defaultChecked={u.activo} className="h-4 w-4 accent-emerald-600" />
                    Cuenta activa (al desactivarla se le cierran las sesiones)
                  </label>
                  <button type="submit" className={botonPrimario}>
                    <Save className="h-4 w-4" />
                    Guardar
                  </button>
                </form>
              </details>
            </li>
          ))}
        </ul>
      </section>
      <p className="text-xs text-zinc-500 dark:text-zinc-400">
        Las cuentas no se borran, se desactivan: así el registro de cambios sigue diciendo quién hizo cada cosa.
      </p>
    </div>
  );
}
