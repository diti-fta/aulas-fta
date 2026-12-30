import type { Metadata } from "next";
import { CalendarCheck2, DatabaseBackup, ExternalLink, Unplug } from "lucide-react";
import { desconectarGoogle, guardarCalendarioGoogle, hacerCopiaAhora } from "../acciones";
import { estadoRespaldo } from "@/lib/respaldo";
import { fechaLarga } from "@/lib/fechas";
import { exigirSeccion } from "@/lib/paginas";
import { estadoCorreo } from "@/lib/correo";
import { conexion, ErrorGoogle, listarCalendarios, redireccion, type Calendario } from "@/lib/google";
import { Aviso } from "@/components/Aviso";
import { EnlaceQueSale } from "@/components/Embebida";
import { botonPeligro, botonPrimario, botonSecundario, campo, etiqueta, tarjeta } from "@/components/ui";

export const metadata: Metadata = { title: "Google Calendar" };
export const dynamic = "force-dynamic";

export default async function GoogleCalendar({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  await exigirSeccion("/admin/google");
  const c = await conexion();
  const vuelta = await redireccion();
  const [copia, correo] = await Promise.all([estadoRespaldo(), estadoCorreo()]);

  let calendarios: Calendario[] = [];
  let problema: string | null = null;
  if (c.configurada && c.conectada) {
    try {
      calendarios = await listarCalendarios();
    } catch (error) {
      problema = error instanceof ErrorGoogle ? error.message : "No se pudo leer la lista de calendarios.";
    }
  }

  return (
    <div className="max-w-3xl space-y-6">
      <Aviso aviso={sp.aviso} tipo={sp.tipo} />

      <section className={`${tarjeta} space-y-4 p-5 text-sm`}>
        <div>
          <h2 className="flex items-center gap-2 font-semibold">
            <CalendarCheck2 className="h-4 w-4" />
            Calendario de la facultad
          </h2>
          <p className="mt-1 text-zinc-600 dark:text-zinc-300">
            Con la conexión hecha, al reservar un aula para una sola fecha se puede crear el evento en el calendario
            compartido e invitar a la gente. Mover, cambiar, suspender o eliminar la reserva en la app actualiza o borra el
            evento. Los cambios se hacen siempre acá, no en Calendar.
          </p>
        </div>

        {!c.configurada ? (
          <p className="rounded-lg bg-amber-50 px-3 py-2 text-amber-900 dark:bg-amber-950/50 dark:text-amber-100">
            Faltan las variables <code>GOOGLE_CLIENT_ID</code> y <code>GOOGLE_CLIENT_SECRET</code> en el servidor (en Vercel:
            proyecto aulas-fta → Settings → Environment Variables). Se sacan del cliente OAuth del proyecto «Aulas FTA» en
            Google Cloud. Después de cargarlas hay que volver a desplegar.
          </p>
        ) : !c.conectada ? (
          <div className="space-y-3">
            <p>
              Entrá con la cuenta <strong>dueña del calendario compartido</strong> (tecnologia.fta@upc.edu.ar) y aceptá los
              cuatro permisos: ver la lista de calendarios, manejar eventos, guardar en Drive las copias de seguridad y
              mandar correos.
            </p>
            {/* No un <Link>: la ruta redirige a Google. */}
            <EnlaceQueSale href="/api/google/conectar" className={botonPrimario}>
              Conectar con Google
            </EnlaceQueSale>
          </div>
        ) : (
          <div className="space-y-4">
            <dl className="grid gap-3 sm:grid-cols-2">
              <div>
                <dt className="text-xs text-zinc-500 dark:text-zinc-400">Cuenta conectada</dt>
                <dd>{c.cuenta}</dd>
              </div>
              <div>
                <dt className="text-xs text-zinc-500 dark:text-zinc-400">Calendario para los eventos</dt>
                <dd className={c.calendarioId ? "" : "text-amber-700 dark:text-amber-400"}>
                  {c.calendarioNombre ?? "Sin elegir: todavía no se crean eventos"}
                </dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-xs text-zinc-500 dark:text-zinc-400">Correos a los docentes</dt>
                <dd className={correo.permiso ? "" : "text-amber-700 dark:text-amber-400"}>
                  {correo.permiso
                    ? "Con permiso para mandarlos desde esta cuenta"
                    : "Falta el permiso: usá «Volver a conectar» y marcá todos los permisos"}
                </dd>
              </div>
            </dl>

            {problema ? (
              <p className="rounded-lg bg-red-50 px-3 py-2 text-red-900 dark:bg-red-950/50 dark:text-red-100">{problema}</p>
            ) : (
              <form action={guardarCalendarioGoogle} className="flex flex-wrap items-end gap-3">
                <input type="hidden" name="volver" value="/admin/google" />
                <div className="min-w-64 flex-1">
                  <label htmlFor="calendario" className={etiqueta}>
                    Calendario
                  </label>
                  <select id="calendario" name="calendario" defaultValue={c.calendarioId ?? ""} className={campo} required>
                    <option value="">Elegí…</option>
                    {calendarios.map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.nombre}
                        {x.principal ? " (el principal de la cuenta)" : ""}
                      </option>
                    ))}
                  </select>
                </div>
                <button type="submit" className={botonPrimario}>
                  Guardar
                </button>
              </form>
            )}

            <div className="flex flex-wrap gap-3 border-t border-zinc-200 pt-4 dark:border-zinc-800">
              <EnlaceQueSale href="/api/google/conectar" className={botonSecundario}>
                <ExternalLink className="h-4 w-4" />
                Volver a conectar
              </EnlaceQueSale>
              <details>
                <summary className={`${botonSecundario} cursor-pointer text-red-700 dark:text-red-400`}>
                  <Unplug className="h-4 w-4" />
                  Desconectar
                </summary>
                <form
                  action={desconectarGoogle}
                  className="mt-3 flex flex-wrap items-center gap-3 rounded-lg bg-red-50 p-3 dark:bg-red-950/40"
                >
                  <input type="hidden" name="volver" value="/admin/google" />
                  <label className="flex items-center gap-2">
                    <input type="checkbox" name="confirmar" value="si" required className="h-4 w-4 accent-red-600" />
                    Sí, quitar el permiso. Los eventos ya creados quedan, pero la app deja de actualizarlos y de hacer
                    copias de seguridad.
                  </label>
                  <button type="submit" className={botonPeligro}>
                    Desconectar
                  </button>
                </form>
              </details>
            </div>
          </div>
        )}
      </section>

      <section id="copia" className={`${tarjeta} space-y-4 p-5 text-sm`}>
        <div>
          <h2 className="flex items-center gap-2 font-semibold">
            <DatabaseBackup className="h-4 w-4" />
            Copia de seguridad
          </h2>
          <p className="mt-1 text-zinc-600 dark:text-zinc-300">
            Cada madrugada se guarda una copia de toda la base en el Drive de la cuenta conectada. La carpeta tiene nombres y
            correos: no conviene compartirla.
          </p>
        </div>

        {!copia.disponible ? (
          <div className="space-y-3">
            <p className="rounded-lg bg-amber-50 px-3 py-2 text-amber-900 dark:bg-amber-950/50 dark:text-amber-100">
              Todavía no se están haciendo copias: falta el permiso para guardar en Drive.
              {c.conectada ? " Volvé a conectar con Google y marcá todos los permisos." : " Primero hay que conectar con Google."}
            </p>
            {c.configurada && (
              <EnlaceQueSale href="/api/google/conectar" className={botonPrimario}>
                {c.conectada ? "Dar el permiso" : "Conectar con Google"}
              </EnlaceQueSale>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            <p>
              Última copia:{" "}
              <strong>
                {copia.ultimo
                  ? `${fechaLarga(copia.ultimo.slice(0, 10), true)}, ${copia.ultimo.slice(11)}`
                  : "todavía ninguna"}
              </strong>
            </p>
            {copia.error && (
              <p className="rounded-lg bg-red-50 px-3 py-2 text-red-900 dark:bg-red-950/50 dark:text-red-100">
                El último intento falló. {copia.error}
              </p>
            )}
            <div className="flex flex-wrap gap-3">
              <form action={hacerCopiaAhora}>
                <input type="hidden" name="volver" value="/admin/google" />
                <button type="submit" className={botonSecundario}>
                  Hacer una copia ahora
                </button>
              </form>
              {copia.carpetaUrl && (
                <a href={copia.carpetaUrl} target="_blank" rel="noreferrer" className={botonSecundario}>
                  <ExternalLink className="h-4 w-4" />
                  Ver las copias en Drive
                </a>
              )}
            </div>
          </div>
        )}
      </section>

      <p className="text-xs text-zinc-500 dark:text-zinc-400">
        Dirección de vuelta que tiene que estar autorizada en el cliente OAuth: <code>{vuelta}</code>
      </p>
    </div>
  );
}
