import Link from "next/link";
import { Building2, DatabaseBackup, GraduationCap, KeyRound, LogIn, LogOut, MonitorPlay, Settings } from "lucide-react";
import { usuarioActual } from "@/lib/auth";
import { puedeCuentas } from "@/lib/permisos";
import { pedidosDeClavePendientes } from "@/lib/usuarios";
import { estadoRespaldo } from "@/lib/respaldo";
import { credenciales } from "@/lib/google";
import { salir } from "@/app/acciones";
import { BotonTema } from "@/components/BotonTema";
import { AbrirEnPestana } from "@/components/Embebida";
import { Pestanas } from "@/components/Pestanas";
import { RecordarLugar } from "@/components/Volver";
import { PiePagina } from "@/components/PiePagina";
import { NOMBRE, NOMBRE_COMPLETO } from "@/lib/marca";

const icono =
  "inline-flex items-center gap-1.5 rounded-lg p-2 text-sm text-zinc-500 transition hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100";

export default async function SitioLayout({ children }: { children: React.ReactNode }) {
  const usuario = await usuarioActual();
  const admin = usuario !== null;
  // Quien maneja las cuentas ve los pedidos de contraseña nueva en todas las
  // páginas hasta resolverlos: la app todavía no puede avisar por correo.
  const pedidosDeClave = puedeCuentas(usuario) ? await pedidosDeClavePendientes().catch(() => 0) : 0;
  // Y si las copias de seguridad dejaron de salir.
  const sinCopia =
    puedeCuentas(usuario) && credenciales() !== null
      ? await estadoRespaldo().then((e) => e.atrasado).catch(() => false)
      : false;

  return (
    <div className="flex min-h-screen flex-col">
      <RecordarLugar />
      <header className="sticky top-0 z-30 border-b border-zinc-200 bg-white/90 backdrop-blur dark:border-zinc-800 dark:bg-zinc-950/90">
        <div className="mx-auto max-w-7xl px-4">
          <div className="flex items-center justify-between gap-3 pt-3">
            <Link href="/agenda" className="flex min-w-0 items-center gap-2.5">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-600 text-white">
                <Building2 className="h-5 w-5" />
              </span>
              <span className="min-w-0 leading-tight">
                <span className="block text-sm font-semibold tracking-wide">{NOMBRE}</span>
                <span className="block text-[11px] leading-tight text-zinc-500 dark:text-zinc-400">
                  {NOMBRE_COMPLETO}
                </span>
              </span>
            </Link>

            <div className="flex shrink-0 items-center gap-1">
              {/* La consulta pública, tal como la ven los estudiantes en el celular. */}
              <Link href="/clases" className={icono} title="Vista de estudiantes: dónde tiene clase cada carrera y año">
                <GraduationCap className="h-5 w-5" />
                <span className="hidden md:inline">Vista de estudiantes</span>
              </Link>
              {/* <a> y no <Link>: la pantalla se recarga sola cada 15 segundos y,
                  si se entra con navegación interna, al volver atrás el navegador
                  igual cumple esa recarga y devuelve a la pantalla. */}
              <a href="/pantalla" className={icono} title="Pantalla para el televisor de la entrada">
                <MonitorPlay className="h-5 w-5" />
                <span className="hidden md:inline">Pantalla</span>
              </a>
              {admin && (
                <Link href="/admin" className={icono} title="Aulas, carreras, materias, feriados y tu cuenta">
                  <Settings className="h-5 w-5" />
                  <span className="hidden md:inline">Administración</span>
                </Link>
              )}
              <AbrirEnPestana />
              <BotonTema />
              {usuario && (
                <Link
                  href="/admin/cuenta"
                  className="hidden max-w-[10rem] truncate rounded-lg px-2 py-2 text-xs text-zinc-500 transition hover:bg-zinc-100 hover:text-zinc-900 lg:inline dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
                  title={`Sesión de ${usuario.nombre} (${usuario.email})`}
                >
                  {usuario.nombre}
                </Link>
              )}
              {admin ? (
                <form action={salir}>
                  <button type="submit" className={icono} title="Cerrar la sesión">
                    <LogOut className="h-5 w-5" />
                    <span className="hidden md:inline">Salir</span>
                  </button>
                </form>
              ) : (
                <Link href="/ingresar" className={icono} title="Ingresar para asignar aulas">
                  <LogIn className="h-5 w-5" />
                  <span className="hidden md:inline">Ingresar</span>
                </Link>
              )}
            </div>
          </div>
          <Pestanas conSesion={admin} />
        </div>
      </header>

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6">
        {usuario?.debeCambiar && (
          <Link
            href="/admin/cuenta"
            className="mb-5 flex items-center gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 transition hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-100 dark:hover:bg-amber-950"
          >
            <KeyRound className="h-4 w-4 shrink-0" />
            <span>
              Entraste con una contraseña provisoria. <strong>Cambiala acá</strong> para poder guardar cambios.
            </span>
          </Link>
        )}
        {pedidosDeClave > 0 && (
          <Link
            href="/admin/usuarios#pedidos"
            className="mb-5 flex items-center gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 transition hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-100 dark:hover:bg-amber-950"
          >
            <KeyRound className="h-4 w-4 shrink-0" />
            <span>
              {pedidosDeClave === 1
                ? "Una persona pidió una contraseña nueva."
                : `${pedidosDeClave} personas pidieron una contraseña nueva.`}{" "}
              <strong>Ver los pedidos</strong>
            </span>
          </Link>
        )}
        {sinCopia && (
          <Link
            href="/admin/google#copia"
            className="mb-5 flex items-center gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 transition hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-100 dark:hover:bg-amber-950"
          >
            <DatabaseBackup className="h-4 w-4 shrink-0" />
            <span>
              No se están haciendo las copias de seguridad. <strong>Ver qué falta</strong>
            </span>
          </Link>
        )}
        {children}
      </main>

      <PiePagina />
    </div>
  );
}
