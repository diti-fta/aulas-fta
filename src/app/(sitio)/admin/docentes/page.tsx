import type { Metadata } from "next";
import Link from "next/link";
import { Mail, Plus } from "lucide-react";
import { estadoCorreo } from "@/lib/correo";
import { listarDocentes } from "@/lib/docentes";
import { exigirSeccion } from "@/lib/paginas";
import { puedeCuentas } from "@/lib/permisos";
import { DOMINIO } from "@/lib/propuestas";
import { Aviso } from "@/components/Aviso";
import { botonChico, botonPrimario, botonSecundario, campo, etiqueta, tarjeta } from "@/components/ui";
import { actualizarDocente, cargarDocentes, configurarEnvios, eliminarDocente } from "./acciones";

export const metadata: Metadata = { title: "Docentes" };
export const dynamic = "force-dynamic";

export default async function AdminDocentes({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const usuario = await exigirSeccion("/admin/docentes");
  const [docentes, correo] = await Promise.all([listarDocentes(), estadoCorreo()]);
  const deAfuera = docentes.filter((d) => !d.email.endsWith(DOMINIO)).length;

  return (
    <div className="space-y-6">
      <Aviso aviso={sp.aviso} tipo={sp.tipo} />
      <p className="max-w-3xl text-sm text-zinc-600 dark:text-zinc-300">
        El correo de cada docente, para mandarle la propuesta de sus mesas de examen desde{" "}
        <Link href="/mesas" className="font-medium text-emerald-700 hover:underline dark:text-emerald-400">Exámenes</Link>. No son
        cuentas: nadie de este listado puede entrar a cambiar nada.
      </p>

      {puedeCuentas(usuario) && (
        <section className={`${tarjeta} p-5 text-sm`}>
          <h2 className="flex items-center gap-2 font-semibold">
            <Mail className="h-4 w-4" />
            Correos a los docentes
          </h2>
          <p className="mt-1 text-zinc-600 dark:text-zinc-300">
            {correo.permiso ? (
              <>Salen de {correo.cuenta}.</>
            ) : (
              <>
                Falta el permiso para mandar correos:{" "}
                <Link href="/admin/google" className="font-medium text-emerald-700 hover:underline dark:text-emerald-400">
                  volvé a conectar con Google
                </Link>
                .
              </>
            )}
          </p>
          <form action={configurarEnvios} className="mt-4 space-y-4">
            <fieldset className="space-y-2">
              <legend className="sr-only">A quién se le puede escribir</legend>
              <label className="flex items-start gap-2">
                <input type="radio" name="habilitado" value="no" defaultChecked={!correo.habilitado} className="mt-0.5 h-4 w-4 accent-emerald-600" />
                <span>
                  <strong>Solo pruebas.</strong> La pantalla de la propuesta la ve solo la administración total y todo sale al
                  correo de prueba.
                </span>
              </label>
              <label className="flex items-start gap-2">
                <input type="radio" name="habilitado" value="si" defaultChecked={correo.habilitado} className="mt-0.5 h-4 w-4 accent-emerald-600" />
                <span>
                  <strong>Habilitados.</strong> Cada coordinación puede escribirles a los docentes de sus mesas.
                </span>
              </label>
            </fieldset>
            <div className="max-w-sm">
              <label htmlFor="prueba" className={etiqueta}>Correo de prueba</label>
              <input id="prueba" type="email" name="prueba" defaultValue={correo.prueba ?? usuario.email} className={campo} />
            </div>
            <button type="submit" className={botonSecundario}>Guardar</button>
          </form>
        </section>
      )}

      <details className={tarjeta} open={docentes.length === 0}>
        <summary className="flex cursor-pointer items-center gap-2 px-5 py-4 text-sm font-medium">
          <Plus className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
          Agregar o corregir docentes
        </summary>
        <form action={cargarDocentes} className="space-y-3 border-t border-zinc-200 p-5 dark:border-zinc-800">
          <label htmlFor="listado" className={etiqueta}>Un docente por renglón: nombre y correo</label>
          <textarea
            id="listado"
            name="listado"
            rows={8}
            required
            placeholder={"Ana María Pérez  ana.perez@upc.edu.ar\nJuan Gómez  juangomez@upc.edu.ar"}
            className={`${campo} font-mono text-xs`}
          />
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Se puede pegar directo desde una planilla. A los que ya están les corrige el nombre o el correo, y no borra a nadie.
          </p>
          <button type="submit" className={botonPrimario}>Cargar</button>
        </form>
      </details>

      {docentes.length > 0 && (
        <section className={tarjeta}>
          <h2 className="border-b border-zinc-200 px-5 py-3 text-sm font-semibold dark:border-zinc-800">
            {docentes.length} docentes
            {deAfuera > 0 && (
              <span className="font-normal text-zinc-500 dark:text-zinc-400">
                {" "}· {deAfuera} con un correo que no es de la universidad: responden solo con el enlace
              </span>
            )}
          </h2>
          <ul className="divide-y divide-zinc-100 text-sm dark:divide-zinc-800">
            {docentes.map((d) => (
              <li key={d.id}>
                <details>
                  <summary className="flex cursor-pointer flex-wrap justify-between gap-x-4 px-5 py-2 hover:bg-zinc-50 dark:hover:bg-zinc-800/50">
                    <span className="font-medium">{d.nombre}</span>
                    <span className={d.email.endsWith(DOMINIO) ? "text-zinc-500 dark:text-zinc-400" : "text-amber-800 dark:text-amber-300"}>
                      {d.email}
                    </span>
                  </summary>
                  <div className="flex flex-wrap items-end gap-3 px-5 pb-4 pt-1">
                    <form action={actualizarDocente} className="flex flex-1 flex-wrap items-end gap-3">
                      <input type="hidden" name="id" value={d.id} />
                      <div className="min-w-48 flex-1">
                        <label htmlFor={`nom-${d.id}`} className={etiqueta}>Nombre</label>
                        <input id={`nom-${d.id}`} name="nombre" defaultValue={d.nombre} required className={campo} />
                      </div>
                      <div className="min-w-56 flex-1">
                        <label htmlFor={`cor-${d.id}`} className={etiqueta}>Correo</label>
                        <input id={`cor-${d.id}`} type="email" name="email" defaultValue={d.email} required className={campo} />
                      </div>
                      <button type="submit" className={botonSecundario}>Guardar</button>
                    </form>
                    <form action={eliminarDocente}>
                      <input type="hidden" name="id" value={d.id} />
                      <button type="submit" className={`${botonChico} py-2 text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/50`}>
                        Sacar del listado
                      </button>
                    </form>
                  </div>
                </details>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
