import type { Metadata } from "next";
import Link from "next/link";
import { Plus, Trash2 } from "lucide-react";
import { listarFeriados } from "@/lib/datos";
import { capitalizar, fechaLarga, hoy } from "@/lib/fechas";
import { crearFeriados, eliminarFeriado } from "../acciones";
import { Aviso } from "@/components/Aviso";
import { exigirSeccion } from "@/lib/paginas";
import { botonChico, botonPrimario, campo, etiqueta, tarjeta } from "@/components/ui";

export const metadata: Metadata = { title: "Feriados" };
export const dynamic = "force-dynamic";

const TIPOS: Record<string, string> = {
  nacional: "Nacional",
  local: "Provincial o municipal",
  academico: "Académico (receso, jornada)",
};

export default async function AdminFeriados({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  await exigirSeccion("/admin/feriados");
  const pasados = sp.pasados === "1";
  const hoyStr = hoy();
  const feriados = await listarFeriados(pasados ? undefined : hoyStr);
  const volver = pasados ? "/admin/feriados?pasados=1" : "/admin/feriados";

  return (
    <div className="space-y-6">
      <Aviso aviso={sp.aviso} tipo={sp.tipo} />

      <form action={crearFeriados} className={`${tarjeta} grid gap-3 p-5 sm:grid-cols-2 lg:grid-cols-[10rem_10rem_2fr_12rem_auto] lg:items-end`}>
        <input type="hidden" name="volver" value={volver} />
        <div>
          <label className={etiqueta} htmlFor="n-desde">Fecha</label>
          <input id="n-desde" name="desde" type="date" required className={campo} />
        </div>
        <div>
          <label className={etiqueta} htmlFor="n-hasta">Hasta (si es un receso)</label>
          <input id="n-hasta" name="hasta" type="date" className={campo} />
        </div>
        <div>
          <label className={etiqueta} htmlFor="n-nombre">Nombre</label>
          <input id="n-nombre" name="nombre" required placeholder="Ej.: Paso a la Inmortalidad del Gral. Güemes" className={campo} />
        </div>
        <div>
          <label className={etiqueta} htmlFor="n-tipo">Tipo</label>
          <select id="n-tipo" name="tipo" className={campo}>
            {Object.entries(TIPOS).map(([v, t]) => (
              <option key={v} value={v}>{t}</option>
            ))}
          </select>
        </div>
        <button type="submit" className={botonPrimario}>
          <Plus className="h-4 w-4" />
          Agregar
        </button>
        <p className="text-xs text-zinc-500 sm:col-span-2 lg:col-span-5 dark:text-zinc-400">
          Las clases que ya estaban cargadas en esos días se suspenden solas. Si después borrás el feriado, vuelven a la
          agenda (salvo que mientras tanto alguien haya ocupado el aula).
        </p>
      </form>

      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold">{pasados ? "Todos los feriados" : "Próximos feriados"}</h2>
        <Link href={pasados ? "/admin/feriados" : "/admin/feriados?pasados=1"} className="text-sm text-emerald-700 hover:underline dark:text-emerald-400">
          {pasados ? "Ver solo los próximos" : "Ver también los que pasaron"}
        </Link>
      </div>

      <section className={tarjeta}>
        {feriados.length === 0 ? (
          <p className="px-5 py-4 text-sm text-zinc-500 dark:text-zinc-400">No hay feriados cargados.</p>
        ) : (
          <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
            {feriados.map((f) => (
              <li key={f.id} className={`flex items-center gap-4 px-5 py-2.5 text-sm ${f.fecha < hoyStr ? "opacity-60" : ""}`}>
                <span className="w-56 shrink-0 font-medium">{capitalizar(fechaLarga(f.fecha, true))}</span>
                <span className="flex-1">{f.nombre}</span>
                <span className="hidden text-xs text-zinc-500 sm:inline dark:text-zinc-400">{TIPOS[f.tipo]}</span>
                <form action={eliminarFeriado}>
                  <input type="hidden" name="id" value={f.id} />
                  <input type="hidden" name="volver" value={volver} />
                  <button type="submit" title={`Borrar el feriado del ${fechaLarga(f.fecha)}`} className={`${botonChico} text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/50`}>
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </form>
              </li>
            ))}
          </ul>
        )}
      </section>
      <p className="text-xs text-zinc-500 dark:text-zinc-400">
        Vienen cargados los feriados inamovibles de 2027 y los que dependen de la Pascua. Los trasladables, los días
        puente y los recesos hay que agregarlos cuando salgan el decreto y el calendario académico.
      </p>
    </div>
  );
}
