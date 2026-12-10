import type { Metadata } from "next";
import { Plus, Save, Trash2 } from "lucide-react";
import { listarAulas } from "@/lib/datos";
import { actualizarAula, crearAula, eliminarAula } from "../acciones";
import { Aviso } from "@/components/Aviso";
import { exigirSeccion } from "@/lib/paginas";
import { botonChico, botonPrimario, campo, etiqueta, tarjeta } from "@/components/ui";

export const metadata: Metadata = { title: "Aulas" };
export const dynamic = "force-dynamic";

const VOLVER = "/admin/aulas";

export default async function AdminAulas({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  await exigirSeccion("/admin/aulas");
  const aulas = await listarAulas();

  return (
    <div className="space-y-6">
      <Aviso aviso={sp.aviso} tipo={sp.tipo} />

      <form action={crearAula} className={`${tarjeta} grid gap-3 p-5 sm:grid-cols-[2fr_8rem_3fr_auto] sm:items-end`}>
        <input type="hidden" name="volver" value={VOLVER} />
        <div>
          <label className={etiqueta} htmlFor="n-nombre">Aula nueva</label>
          <input id="n-nombre" name="nombre" required placeholder="Ej.: Aula 301" className={campo} />
        </div>
        <div>
          <label className={etiqueta} htmlFor="n-cap">Capacidad</label>
          <input id="n-cap" name="capacidad" type="number" min={0} defaultValue={0} className={campo} />
        </div>
        <div>
          <label className={etiqueta} htmlFor="n-eq">Equipamiento</label>
          <input id="n-eq" name="equipamiento" placeholder="Proyector, PC, audio…" className={campo} />
        </div>
        <button type="submit" className={botonPrimario}>
          <Plus className="h-4 w-4" />
          Agregar
        </button>
      </form>

      <section className={tarjeta}>
        <div className="hidden gap-3 border-b border-zinc-200 px-5 py-2.5 text-xs font-medium text-zinc-500 lg:grid lg:grid-cols-[2fr_6rem_3fr_5rem_5rem_auto] dark:border-zinc-800 dark:text-zinc-400">
          <span>Nombre</span>
          <span>Capacidad</span>
          <span>Equipamiento</span>
          <span>Orden</span>
          <span>Activa</span>
          <span />
        </div>
        <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
          {aulas.map((a) => (
            <li key={a.id} className="flex flex-wrap items-center gap-2 px-5 py-3">
              <form action={actualizarAula} className="grid flex-1 gap-3 lg:grid-cols-[2fr_6rem_3fr_5rem_5rem_auto] lg:items-center">
                <input type="hidden" name="id" value={a.id} />
                <input type="hidden" name="volver" value={VOLVER} />
                <input name="nombre" defaultValue={a.nombre} required aria-label="Nombre" className={campo} />
                <input name="capacidad" type="number" min={0} defaultValue={a.capacidad} aria-label="Capacidad" className={campo} />
                <input name="equipamiento" defaultValue={a.equipamiento ?? ""} aria-label="Equipamiento" className={campo} />
                <input name="orden" type="number" defaultValue={a.orden} aria-label="Orden en las listas" className={campo} />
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
                <form action={eliminarAula}>
                  <input type="hidden" name="id" value={a.id} />
                  <input type="hidden" name="volver" value={VOLVER} />
                  <button type="submit" title={`Eliminar ${a.nombre}`} className={`${botonChico} py-2 text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/50`}>
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </form>
              ) : (
                <span className="w-8" title="Tiene asignaciones: para dejar de usarla, desmarcá «Activa»." />
              )}
            </li>
          ))}
        </ul>
      </section>
      <p className="text-xs text-zinc-500 dark:text-zinc-400">
        Un aula desactivada no aparece para asignar, pero lo que ya tenía cargado se sigue viendo. Solo se pueden
        eliminar las aulas que nunca se usaron. Capacidad 0 significa «sin dato».
      </p>
    </div>
  );
}
