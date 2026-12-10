import Link from "next/link";
import { Building2, GraduationCap, LogIn, LogOut, MonitorPlay, Settings } from "lucide-react";
import { isAdmin } from "@/lib/auth";
import { salir } from "@/app/acciones";
import { BotonTema } from "@/components/BotonTema";
import { Pestanas } from "@/components/Pestanas";

const icono =
  "inline-flex items-center gap-1.5 rounded-lg p-2 text-sm text-zinc-500 transition hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100";

export default async function SitioLayout({ children }: { children: React.ReactNode }) {
  const admin = await isAdmin();

  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-30 border-b border-zinc-200 bg-white/90 backdrop-blur dark:border-zinc-800 dark:bg-zinc-950/90">
        <div className="mx-auto max-w-7xl px-4">
          <div className="flex items-center justify-between gap-3 pt-3">
            <Link href="/agenda" className="flex min-w-0 items-center gap-2.5">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-600 text-white">
                <Building2 className="h-5 w-5" />
              </span>
              <span className="min-w-0 leading-tight">
                <span className="block text-sm font-semibold">Aulas FTA</span>
                <span className="block truncate text-xs text-zinc-500 dark:text-zinc-400">
                  Facultad de Turismo y Ambiente · UPC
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
                <Link href="/admin/aulas" className={icono} title="Aulas, carreras, materias y feriados">
                  <Settings className="h-5 w-5" />
                  <span className="hidden md:inline">Administración</span>
                </Link>
              )}
              <BotonTema />
              {admin ? (
                <form action={salir}>
                  <button type="submit" className={icono} title="Cerrar la sesión de administración">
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
          <Pestanas />
        </div>
      </header>

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6">{children}</main>

      <footer className="border-t border-zinc-200 py-4 text-center text-xs text-zinc-500 dark:border-zinc-800 dark:text-zinc-500">
        Facultad de Turismo y Ambiente — Universidad Provincial de Córdoba
      </footer>
    </div>
  );
}
