import type { Metadata } from "next";
import { Plus, Save, Trash2 } from "lucide-react";
import { listarAreas } from "@/lib/datos";
import { actualizarArea, crearArea, eliminarArea } from "../acciones";
import { Aviso } from "@/components/Aviso";
import { exigirSeccion } from "@/lib/paginas";
import { botonChico, botonPrimario, campo, etiqueta, puntoDeArea, tarjeta } from "@/components/ui";

export const metadata: Metadata = { title: "Carreras y áreas" };
export const dynamic = "force-dynamic";

const VOLVER = "/admin/areas";

export default async function AdminAreas({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  await exigirSeccion("/admin/areas");
  const areas = await listarAreas();

  return (
    <div className="space-y-6">
      <Aviso aviso={sp.aviso} tipo={sp.tipo} />

      <form action={crearArea} className={`${tarjeta} grid gap-3 p-5 sm:grid-cols-2 lg:grid-cols-[2fr_9rem_2fr_2fr_auto] lg:items-end`}>
        <input type="hidden" name="volver" value={VOLVER} />
        <div>
          <label className={etiqueta} htmlFor="n-nombre">Carrera o área nueva</label>
          <input id="n-nombre" name="nombre" required className={campo} />
        </div>
        <div>
          <label className={etiqueta} htmlFor="n-tipo">Tipo</label>
          <select id="n-tipo" name="tipo" className={campo}>
            <option value="carrera">Carrera</option>
            <option value="secretaria">Secretaría o área</option>
          </select>
        </div>
        <div>
          <label className={etiqueta} htmlFor="n-resp">Coordinador o responsable</label>
          <input id="n-resp" name="responsable" className={campo} />
        </div>
        <div>
          <label className={etiqueta} htmlFor="n-email">Correo</label>
          <input id="n-email" name="email" type="email" className={campo} />
        </div>
        <button type="submit" className={botonPrimario}>
          <Plus className="h-4 w-4" />
          Agregar
        </button>
      </form>

      <section className={tarjeta}>
        <div className="hidden gap-2 border-b border-zinc-200 px-5 py-2.5 text-xs font-medium text-zinc-500 lg:flex dark:border-zinc-800 dark:text-zinc-400">
          <span className="w-2.5" />
          <div className="grid flex-1 gap-3 lg:grid-cols-[2fr_7.5rem_2fr_2fr_6.5rem_4.5rem_3.5rem_6rem]">
            <span>Nombre</span>
            <span>Tipo</span>
            <span>Coordinador o responsable</span>
            <span>Correo</span>
            <span>Examen final</span>
            <span>Vocales</span>
            <span>Activa</span>
          </div>
          <span className="w-8" />
        </div>
        <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
          {areas.map((a) => (
            <li key={a.id} className="flex flex-wrap items-center gap-2 px-5 py-3">
              <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${puntoDeArea(a)}`} />
              <form action={actualizarArea} className="grid flex-1 gap-3 lg:grid-cols-[2fr_7.5rem_2fr_2fr_6.5rem_4.5rem_3.5rem_6rem] lg:items-center">
                <input type="hidden" name="id" value={a.id} />
                <input type="hidden" name="volver" value={VOLVER} />
                <input name="nombre" defaultValue={a.nombre} required aria-label="Nombre" className={campo} />
                <select name="tipo" defaultValue={a.tipo} aria-label="Tipo" className={campo}>
                  <option value="carrera">Carrera</option>
                  <option value="secretaria">Secretaría o área</option>
                </select>
                <input name="responsable" defaultValue={a.responsable ?? ""} placeholder="Coordinador o responsable" aria-label="Coordinador o responsable" className={campo} />
                <input name="email" type="email" defaultValue={a.email ?? ""} placeholder="Correo" aria-label="Correo" className={campo} />
                {a.tipo === "carrera" ? (
                  <>
                  <label>
                    <span className={`${etiqueta} lg:sr-only`}>Duración del examen final</span>
                    <select name="examen_minutos" defaultValue={a.examen_minutos} className={campo}>
                      <option value={30}>30 min</option>
                      <option value={45}>45 min</option>
                      <option value={60}>1 hora</option>
                      <option value={90}>1 h 30</option>
                      <option value={120}>2 horas</option>
                    </select>
                  </label>
                  <label>
                    <span className={`${etiqueta} lg:sr-only`}>Vocales por mesa de examen</span>
                    <select name="vocales" defaultValue={a.vocales} className={campo}>
                      <option value={1}>1</option>
                      <option value={2}>2</option>
                      <option value={3}>3</option>
                    </select>
                  </label>
                  </>
                ) : (
                  <span className="hidden lg:col-span-2 lg:block" />
                )}
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" name="activa" defaultChecked={a.activa} className="h-4 w-4 accent-emerald-600" />
                  <span className="lg:sr-only">Activa</span>
                </label>
                <button type="submit" className={`${botonChico} justify-center border border-zinc-300 py-2 hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800`}>
                  <Save className="h-3.5 w-3.5" />
                  Guardar
                </button>
              </form>
              {a.usos === 0 ? (
                <form action={eliminarArea}>
                  <input type="hidden" name="id" value={a.id} />
                  <input type="hidden" name="volver" value={VOLVER} />
                  <button type="submit" title={`Eliminar ${a.nombre}`} className={`${botonChico} py-2 text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/50`}>
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </form>
              ) : (
                <span className="w-8" title="Tiene materias o asignaciones: para dejar de usarla, desmarcá «Activa»." />
              )}
            </li>
          ))}
        </ul>
      </section>
      <p className="text-xs text-zinc-500 dark:text-zinc-400">
        En las carreras, el responsable es el coordinador o director de la carrera: aparece en el detalle de cada
        asignación para saber a quién consultar. «Examen final» es lo que dura cada mesa de esa carrera si no se dice otra
        cosa: vale para las que se carguen desde ahora y se puede cambiar en cada una. «Vocales» es cuántos lleva cada
        mesa además de quien preside: de ahí sale cuántas vocalías le tocan a cada docente. Solo se pueden eliminar las
        que no tienen materias ni asignaciones.
      </p>
    </div>
  );
}
