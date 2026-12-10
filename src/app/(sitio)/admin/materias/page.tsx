import type { Metadata } from "next";
import { Plus, Save, Trash2 } from "lucide-react";
import { listarAreas, listarMaterias } from "@/lib/datos";
import { actualizarMateria, crearMaterias, eliminarMateria } from "../acciones";
import { Aviso } from "@/components/Aviso";
import { exigirSeccion } from "@/lib/paginas";
import { areasPermitidas } from "@/lib/permisos";
import { SelectQueEnvia } from "@/components/EnvioAutomatico";
import { botonChico, botonPrimario, botonSecundario, campo, etiqueta, tarjeta } from "@/components/ui";

export const metadata: Metadata = { title: "Materias" };
export const dynamic = "force-dynamic";

export default async function AdminMaterias({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const usuario = await exigirSeccion("/admin/materias");
  const [todasLasAreas, todas] = await Promise.all([listarAreas(), listarMaterias()]);
  // Cada cuenta ve y maneja solo las materias de sus carreras o áreas.
  const areas = areasPermitidas(usuario, todasLasAreas);
  const carreras = areas.filter((a) => a.tipo === "carrera");
  const secretarias = areas.filter((a) => a.tipo === "secretaria");
  const pedida = sp.area && /^\d+$/.test(sp.area) ? Number(sp.area) : null;
  const areaId = areas.some((a) => a.id === pedida) ? pedida : (carreras[0] ?? secretarias[0])?.id ?? null;
  const materias = todas.filter((m) => m.area_id === areaId);
  const area = areas.find((a) => a.id === areaId);
  const volver = `/admin/materias?area=${areaId ?? ""}`;

  return (
    <div className="space-y-6">
      <Aviso aviso={sp.aviso} tipo={sp.tipo} />

      <form method="get" className="flex flex-wrap items-center gap-2">
        <label htmlFor="area" className="text-sm font-medium">Carrera</label>
        <SelectQueEnvia id="area" name="area" defaultValue={areaId ?? ""} className={`${campo} w-auto`}>
          {carreras.length > 0 && (
            <optgroup label="Carreras">
              {carreras.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.nombre} ({todas.filter((m) => m.area_id === a.id).length})
                </option>
              ))}
            </optgroup>
          )}
          {secretarias.length > 0 && (
            <optgroup label="Secretarías y áreas">
              {secretarias.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.nombre} ({todas.filter((m) => m.area_id === a.id).length})
                </option>
              ))}
            </optgroup>
          )}
        </SelectQueEnvia>
        <noscript>
          <button type="submit" className={botonSecundario}>Ver</button>
        </noscript>
      </form>

      {area && (
        <form action={crearMaterias} className={`${tarjeta} grid gap-3 p-5 lg:grid-cols-[1fr_8rem_auto] lg:items-end`}>
          <input type="hidden" name="volver" value={volver} />
          <input type="hidden" name="area_id" value={area.id} />
          <div>
            <label className={etiqueta} htmlFor="n-nombres">
              Agregar materias a {area.nombre} — una por renglón (podés pegar la lista del plan de estudios)
            </label>
            <textarea id="n-nombres" name="nombres" rows={4} required className={campo} />
          </div>
          <div>
            <label className={etiqueta} htmlFor="n-anio">Año (opcional)</label>
            <select id="n-anio" name="anio" className={campo}>
              <option value="">—</option>
              {[1, 2, 3, 4, 5, 6].map((n) => (
                <option key={n} value={n}>{n}.º</option>
              ))}
            </select>
          </div>
          <button type="submit" className={botonPrimario}>
            <Plus className="h-4 w-4" />
            Agregar
          </button>
        </form>
      )}

      <section className={tarjeta}>
        {materias.length === 0 ? (
          <p className="px-5 py-4 text-sm text-zinc-500 dark:text-zinc-400">Esta carrera todavía no tiene materias.</p>
        ) : (
          <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
            {materias.map((m) => (
              <li key={m.id} className="flex flex-wrap items-center gap-2 px-5 py-3">
                <form action={actualizarMateria} className="grid flex-1 gap-3 lg:grid-cols-[3fr_2fr_6rem_4rem_auto] lg:items-center">
                  <input type="hidden" name="id" value={m.id} />
                  <input type="hidden" name="volver" value={volver} />
                  <input name="nombre" defaultValue={m.nombre} required aria-label="Nombre" className={campo} />
                  <select name="area_id" defaultValue={m.area_id} aria-label="Carrera" className={campo}>
                    {areas.map((a) => (
                      <option key={a.id} value={a.id}>{a.nombre}</option>
                    ))}
                  </select>
                  <select name="anio" defaultValue={m.anio ?? ""} aria-label="Año" className={campo}>
                    <option value="">Año —</option>
                    {[1, 2, 3, 4, 5, 6].map((n) => (
                      <option key={n} value={n}>{n}.º</option>
                    ))}
                  </select>
                  <label className="flex items-center gap-2 text-sm">
                    <input type="checkbox" name="activa" defaultChecked={m.activa} className="h-4 w-4 accent-emerald-600" />
                    Activa
                  </label>
                  <button type="submit" className={`${botonChico} justify-center border border-zinc-300 py-2 hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800`}>
                    <Save className="h-3.5 w-3.5" />
                    Guardar
                  </button>
                </form>
                {m.usos === 0 ? (
                  <form action={eliminarMateria}>
                    <input type="hidden" name="id" value={m.id} />
                    <input type="hidden" name="volver" value={volver} />
                    <button type="submit" title={`Eliminar ${m.nombre}`} className={`${botonChico} py-2 text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/50`}>
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </form>
                ) : (
                  <span className="w-8" title="Tiene asignaciones: para dejar de usarla, desmarcá «Activa»." />
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
