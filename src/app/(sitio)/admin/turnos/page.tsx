import type { Metadata } from "next";
import Link from "next/link";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { exigirSeccion } from "@/lib/paginas";
import { hoy, periodo } from "@/lib/fechas";
import { cuantasMesas, ordinal } from "@/lib/mesas";
import { listarTurnos, ultimaFecha, type Turno } from "@/lib/turnos";
import { actualizarTurno, crearTurno, eliminarTurno } from "../../mesas/acciones";
import { Aviso } from "@/components/Aviso";
import { botonChico, botonPrimario, botonSecundario, campo, etiqueta, tarjeta } from "@/components/ui";

export const metadata: Metadata = { title: "Turnos de examen" };
export const dynamic = "force-dynamic";

export default async function AdminTurnos({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  await exigirSeccion("/admin/turnos");
  const hoyStr = hoy();
  const turnos = (await listarTurnos()).reverse();

  return (
    <div className="space-y-6">
      <Aviso aviso={sp.aviso} tipo={sp.tipo} />

      <p className="max-w-3xl text-sm text-zinc-600 dark:text-zinc-300">
        Las fechas del calendario académico, iguales para todas las carreras. Con ellas, cada examen que se carga queda
        en su llamado por la fecha, y las coordinaciones manejan sus mesas en{" "}
        <Link href="/mesas" className="font-medium text-emerald-700 hover:underline dark:text-emerald-400">
          Exámenes
        </Link>
        .
      </p>

      <details className={tarjeta} open={turnos.length === 0}>
        <summary className="flex cursor-pointer items-center gap-2 px-5 py-4 text-sm font-medium">
          <Plus className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
          Agregar un turno
        </summary>
        <form action={crearTurno} className="space-y-4 border-t border-zinc-200 p-5 dark:border-zinc-800">
          <CamposTurno id="n" />
          <button type="submit" className={botonPrimario}>Agregar</button>
        </form>
      </details>

      <section className={`${tarjeta} divide-y divide-zinc-100 dark:divide-zinc-800`}>
        {turnos.length === 0 && (
          <p className="px-5 py-4 text-sm text-zinc-500 dark:text-zinc-400">Todavía no hay turnos de examen.</p>
        )}
        {turnos.map((t) => (
          <div key={t.id} className={`px-5 py-4 text-sm ${ultimaFecha(t) < hoyStr ? "opacity-60" : ""}`}>
            <p className="font-semibold">
              {t.nombre}
              {t.especial && (
                <span className="ml-2 rounded bg-zinc-200 px-1.5 py-0.5 text-[11px] font-medium dark:bg-zinc-700">
                  Especial: no se publica
                </span>
              )}
            </p>
            <ul className="mt-1 space-y-0.5 text-zinc-600 dark:text-zinc-300">
              {t.llamados.map((l) => (
                <li key={l.id}>
                  {ordinal(l.numero)} llamado: mesas {periodo(l.mesas_desde, l.mesas_hasta)}
                  {l.inscripcion_desde && l.inscripcion_hasta && `, inscripción ${periodo(l.inscripcion_desde, l.inscripcion_hasta)}`}
                </li>
              ))}
            </ul>
            <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
              {t.mesas === 0 ? "Sin mesas cargadas" : `${cuantasMesas(t.mesas)} entre todas las carreras`}
            </p>
            <div className="mt-3 flex flex-wrap items-start gap-2">
              <details className="w-full sm:w-auto sm:open:w-full">
                <summary className={`${botonSecundario} cursor-pointer px-3 py-1.5`}>
                  <Pencil className="h-3.5 w-3.5" />
                  Editar
                </summary>
                <form action={actualizarTurno} className="mt-4 space-y-4">
                  <input type="hidden" name="id" value={t.id} />
                  <CamposTurno id={`t${t.id}`} turno={t} />
                  <button type="submit" className={botonPrimario}>Guardar cambios</button>
                </form>
              </details>
              {t.mesas === 0 && (
                <form action={eliminarTurno}>
                  <input type="hidden" name="id" value={t.id} />
                  <button type="submit" className={`${botonChico} py-2 text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/50`}>
                    <Trash2 className="h-3.5 w-3.5" />
                    Borrar
                  </button>
                </form>
              )}
            </div>
          </div>
        ))}
      </section>
    </div>
  );
}

function CamposTurno({ id, turno }: { id: string; turno?: Turno }) {
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className={etiqueta} htmlFor={`${id}-nombre`}>Nombre</label>
          <input id={`${id}-nombre`} name="nombre" required defaultValue={turno?.nombre} placeholder="Ej.: Julio de 2027" className={campo} />
        </div>
        <label className="flex items-start gap-2 text-sm sm:pt-5">
          <input type="checkbox" name="especial" defaultChecked={turno?.especial} className="mt-0.5 h-4 w-4 shrink-0 accent-emerald-600" />
          <span>
            Turno especial (mayo, septiembre)
            <span className="block text-xs text-zinc-500 dark:text-zinc-400">
              Reserva las aulas, pero los estudiantes no ven las mesas.
            </span>
          </span>
        </label>
      </div>
      {[1, 2].map((n) => {
        const l = turno?.llamados.find((x) => x.numero === n);
        const fechas = [
          ["ins_desde", "Inscripción desde", l?.inscripcion_desde],
          ["ins_hasta", "hasta", l?.inscripcion_hasta],
          ["mesas_desde", "Mesas desde", l?.mesas_desde],
          ["mesas_hasta", "hasta", l?.mesas_hasta],
        ] as const;
        return (
          <fieldset key={n}>
            <legend className="mb-2 text-sm font-medium">
              {ordinal(n)} llamado{n === 2 && <span className="font-normal text-zinc-500 dark:text-zinc-400"> (si hay)</span>}
            </legend>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              {fechas.map(([nombre, texto, valor]) => (
                <div key={nombre}>
                  <label className={etiqueta} htmlFor={`${id}-${nombre}-${n}`}>{texto}</label>
                  <input
                    id={`${id}-${nombre}-${n}`}
                    name={`${nombre}_${n}`}
                    type="date"
                    required={n === 1 && nombre.startsWith("mesas")}
                    defaultValue={valor ?? ""}
                    className={campo}
                  />
                </div>
              ))}
            </div>
          </fieldset>
        );
      })}
    </>
  );
}
