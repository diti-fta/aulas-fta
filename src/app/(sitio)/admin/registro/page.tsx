import type { Metadata } from "next";
import Link from "next/link";
import { exigirSeccion } from "@/lib/paginas";
import { OBJETOS, listarRegistro, momentoLegible, type Objeto } from "@/lib/registro";
import { listarUsuarios } from "@/lib/usuarios";
import { SelectQueEnvia } from "@/components/EnvioAutomatico";
import { botonSecundario, campo, tarjeta } from "@/components/ui";

export const metadata: Metadata = { title: "Registro de cambios" };
export const dynamic = "force-dynamic";

const LIMITE = 300;

export default async function AdminRegistro({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  await exigirSeccion("/admin/registro");

  const usuarioId = sp.persona && /^\d+$/.test(sp.persona) ? Number(sp.persona) : null;
  const objeto = OBJETOS.some((o) => o.valor === sp.tipo) ? (sp.tipo as Objeto) : null;
  const [lineas, usuarios] = await Promise.all([
    listarRegistro({ usuarioId, objeto, limite: LIMITE }),
    listarUsuarios(),
  ]);

  return (
    <div className="space-y-5">
      <form method="get" className="flex flex-wrap items-center gap-2">
        <SelectQueEnvia name="persona" defaultValue={usuarioId ?? ""} aria-label="Persona" className={`${campo} w-auto`}>
          <option value="">Todas las personas</option>
          {usuarios.map((u) => (
            <option key={u.id} value={u.id}>{u.nombre}</option>
          ))}
        </SelectQueEnvia>
        <SelectQueEnvia name="tipo" defaultValue={objeto ?? ""} aria-label="Qué se cambió" className={`${campo} w-auto`}>
          <option value="">Todos los cambios</option>
          {OBJETOS.map((o) => (
            <option key={o.valor} value={o.valor}>{o.nombre}</option>
          ))}
        </SelectQueEnvia>
        <noscript>
          <button type="submit" className={botonSecundario}>Ver</button>
        </noscript>
      </form>

      <section className={tarjeta}>
        {lineas.length === 0 ? (
          <p className="px-5 py-4 text-sm text-zinc-500 dark:text-zinc-400">Todavía no hay cambios anotados con ese filtro.</p>
        ) : (
          <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
            {lineas.map((l) => (
              <li key={l.id} className="grid gap-x-4 gap-y-0.5 px-5 py-2.5 text-sm md:grid-cols-[9rem_12rem_1fr]">
                <span className="tabular-nums text-zinc-500 dark:text-zinc-400">{momentoLegible(l.ms)}</span>
                <span className="truncate font-medium" title={l.usuario}>{l.usuario.replace(/\s*\(.*\)$/, "")}</span>
                <span>
                  {l.detalle}
                  {l.objeto === "asignacion" && l.objeto_id && (
                    <>
                      {" "}
                      <Link href={`/asignaciones/${l.objeto_id}`} className="text-emerald-700 hover:underline dark:text-emerald-400">
                        Ver
                      </Link>
                    </>
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
      {lineas.length === LIMITE && (
        <p className="text-xs text-zinc-500 dark:text-zinc-400">
          Se muestran los últimos {LIMITE} cambios. Filtrá por persona o por tipo para ver más atrás.
        </p>
      )}
    </div>
  );
}
