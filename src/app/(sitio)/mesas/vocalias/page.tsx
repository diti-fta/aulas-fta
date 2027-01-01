import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, CheckCheck, HelpCircle, Lightbulb, UserPlus } from "lucide-react";
import { usuarioActual } from "@/lib/auth";
import { avisosVistos, claveDeVocales, vocalesVistos } from "@/lib/avisos";
import { nombreCorto } from "@/lib/clases";
import { estadoCorreo } from "@/lib/correo";
import { listarAreas, mesasDeTurno } from "@/lib/datos";
import { listarDocentes, nombresEnMesas } from "@/lib/docentes";
import { hoy } from "@/lib/fechas";
import { cuantasMesas } from "@/lib/mesas";
import { areasPermitidas, puedeArea, puedeCuentas } from "@/lib/permisos";
import { momentoLegible } from "@/lib/registro";
import { listarTurnos, turnoActual } from "@/lib/turnos";
import { contarVocalias, type MesaIncompleta } from "@/lib/vocalias";
import { BotonDeAviso } from "@/components/BotonDeAviso";
import { SelectQueEnvia } from "@/components/EnvioAutomatico";
import { TablaDeVocalias } from "@/components/TablaDeVocalias";
import { botonSecundario, botonVerOpciones, campo, etiqueta, tarjeta } from "@/components/ui";

export const metadata: Metadata = { title: "Vocalías" };
export const dynamic = "force-dynamic";

/**
 * Si las vocalías están repartidas de manera justa: cuántas mesas preside y en
 * cuántas es vocal cada docente, comparado con un reparto equilibrado. Es solo para
 * mirar: le sirve a la coordinación para distribuirlas.
 *
 * Los números suman siempre todas las carreras, también las que la cuenta no
 * maneja: una carrera sola no alcanza para saber si a alguien le toca más o menos.
 */
export default async function Vocalias({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const p = await searchParams;
  const usuario = await usuarioActual();
  if (!usuario) redirect("/ingresar?siguiente=/mesas/vocalias");
  const [turnos, areas, docentes, correo] = await Promise.all([listarTurnos(), listarAreas(), listarDocentes(), estadoCorreo()]);
  const turno = turnos.find((t) => String(t.id) === p.turno) ?? turnoActual(turnos, hoy());
  if (!turno || !areasPermitidas(usuario, areas).some((a) => a.tipo === "carrera" && a.activa)) redirect("/mesas");

  const [mesas, vistos] = await Promise.all([mesasDeTurno(turno.id), avisosVistos(turno.id)]);
  const carreras = areas
    .filter((a) => mesas.some((m) => m.area_id === a.id))
    .sort((a, b) => nombreCorto(a.nombre).localeCompare(nombreCorto(b.nombre), "es"));
  const nombres = new Map(
    await Promise.all(
      carreras.map(async (c) => [c.id, await nombresEnMesas(c.id, mesas.filter((m) => m.area_id === c.id), docentes)] as const)
    )
  );
  const cuentas = contarVocalias(mesas, areas, nombres, turno.llamados.length);

  const carrera = carreras.find((c) => String(c.id) === p.carrera) ?? null;
  const lista = cuentas.docentes.filter((d) => !carrera || d.carreras.some((c) => c.id === carrera.id));
  const faltan = cuentas.incompletas.filter((m) => !carrera || m.area_id === carrera.id);
  const incompletas = faltan.filter((m) => !vocalesVistos(m, vistos));
  const dejadas = faltan.filter((m) => vocalesVistos(m, vistos));
  const dudosos = lista.filter((d) => d.aparte === "dudoso");
  const promedio = cuentas.promedio.toLocaleString("es-AR", { maximumFractionDigits: 1 });
  const hoyStr = hoy();
  /** Las que la cuenta puede cambiar: de sus carreras, y que todavía no se tomaron. */
  const seCambia = (m: { area_id: number; fecha: string }) => puedeArea(usuario, m.area_id) && m.fecha >= hoyStr;
  /** Dónde se aclara quién es: por ahora, solo la administración total. */
  const aclarar = (areaId: number) =>
    puedeArea(usuario, areaId) && (correo.habilitado || puedeCuentas(usuario)) ? `/mesas/propuesta?turno=${turno.id}&carrera=${areaId}` : null;

  const Incompletas = ({ lista }: { lista: MesaIncompleta[] }) => (
    <ul className="max-h-80 overflow-y-auto border-t border-zinc-200 py-1.5 dark:border-zinc-800">
      {lista.map((m) => {
        const visto = vocalesVistos(m, vistos);
        const conOpciones = seCambia(m) && !visto;
        return (
          <li key={`${m.asignacion_id}-${m.fecha}`} className="gap-3 px-5 py-1.5 transition hover:bg-zinc-50 lg:flex lg:items-center dark:hover:bg-zinc-800/50">
            <Link
              href={`/asignaciones/${m.asignacion_id}`}
              className="grid min-w-0 flex-1 gap-x-3 sm:grid-cols-[8rem_minmax(0,1fr)_7rem]"
            >
              <span className="tabular-nums">{m.cuando}</span>
              <span>
                {m.nombre} <span className="text-zinc-500 dark:text-zinc-400">· {m.carrera}</span>
                {visto && (
                  <span className="block text-xs text-zinc-500 dark:text-zinc-400">
                    Lo decidió {visto.usuario} el {momentoLegible(visto.ms)}
                  </span>
                )}
              </span>
              <span className="text-zinc-500 dark:text-zinc-400">{m.tiene === 0 ? "sin vocales" : `tiene ${m.tiene} de ${m.lleva}`}</span>
            </Link>
            {puedeArea(usuario, m.area_id) && (
              <div className="mt-1.5 flex flex-wrap gap-2 lg:mt-0 lg:w-60 lg:justify-end">
                {conOpciones && (
                  <Link href={`/mesas/opciones?mesa=${m.asignacion_id}`} className={botonVerOpciones}>
                    <Lightbulb className="h-3.5 w-3.5" aria-hidden />
                    Ver opciones
                  </Link>
                )}
                <BotonDeAviso turnoId={turno.id} claves={[claveDeVocales(m)]} visto={visto !== null} mesa={`${m.nombre}, ${m.cuando}`} />
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <Link
            href={`/mesas?turno=${turno.id}${p.carrera ? `&carrera=${carrera?.id ?? "todas"}` : ""}`}
            className="inline-flex items-center gap-1.5 text-sm text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
          >
            <ArrowLeft className="h-4 w-4" />
            Exámenes
          </Link>
          <h1 className="mt-2 text-xl font-semibold">Vocalías</h1>
          <p className="mt-1 max-w-2xl text-sm text-zinc-500 dark:text-zinc-400">
            Compara a cada docente con un reparto equilibrado de las vocalías que hay: hoy hay {promedio} por cada mesa que se
            preside. Suma todas las carreras, y las mesas que alguien toma juntas cuentan como una.
          </p>
        </div>
        <form method="get" className="grid w-full gap-3 sm:w-auto sm:grid-cols-[15rem_15rem]">
          <div>
            <label className={etiqueta} htmlFor="v-turno">Turno</label>
            <SelectQueEnvia id="v-turno" name="turno" key={`t${turno.id}`} defaultValue={turno.id} className={campo}>
              {[...turnos].reverse().map((t) => (
                <option key={t.id} value={t.id}>{t.nombre}</option>
              ))}
            </SelectQueEnvia>
          </div>
          <div>
            <label className={etiqueta} htmlFor="v-carrera">Docentes de</label>
            <SelectQueEnvia id="v-carrera" name="carrera" key={`c${carrera?.id}`} defaultValue={carrera?.id ?? "todas"} className={campo}>
              <option value="todas">Todas las carreras</option>
              {carreras.map((c) => (
                <option key={c.id} value={c.id}>{nombreCorto(c.nombre)}</option>
              ))}
            </SelectQueEnvia>
          </div>
          <noscript>
            <button type="submit" className={botonSecundario}>Ver</button>
          </noscript>
        </form>
      </div>

      {lista.length === 0 ? (
        <p className={`${tarjeta} p-5 text-sm`}>Todavía no hay mesas cargadas para este turno.</p>
      ) : (
        <>
          {incompletas.length > 0 && (
            <details className={`${tarjeta} text-sm`}>
              <summary className="flex cursor-pointer items-start gap-2 px-5 py-3">
                <UserPlus className="mt-0.5 h-4 w-4 shrink-0 text-zinc-500 dark:text-zinc-400" />
                <span>
                  <strong className="font-medium">Mesas a las que les faltan vocales ({incompletas.length})</strong>
                </span>
              </summary>
              <Incompletas lista={incompletas} />
            </details>
          )}

          {dejadas.length > 0 && (
            <details className={`${tarjeta} text-sm`}>
              <summary className="flex cursor-pointer items-start gap-2 px-5 py-3">
                <CheckCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <span>
                  <strong className="font-medium">Mesas que se dejaron con menos vocales ({dejadas.length})</strong>
                </span>
              </summary>
              <Incompletas lista={dejadas} />
            </details>
          )}

          {dudosos.length > 0 && (
            <div className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 px-5 py-3 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100">
              <HelpCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <p>
                Falta aclarar de quién {dudosos.length === 1 ? "es este nombre" : "son estos nombres"}:{" "}
                {dudosos.map((d, i) => {
                  const c = d.carreras[0];
                  const enlace = aclarar(c.id);
                  const texto = `${d.nombre} (${c.nombre}, ${cuantasMesas(d.mesas.length)})`;
                  return (
                    <span key={d.clave}>
                      {i > 0 && ", "}
                      {enlace ? <Link href={enlace} className="font-medium underline underline-offset-2">{texto}</Link> : texto}
                    </span>
                  );
                })}
                . Hasta entonces se cuentan aparte, al final de la lista.
              </p>
            </div>
          )}

          <TablaDeVocalias key={carrera?.id ?? "todas"} docentes={lista} margen={turno.llamados.length} seCambian={mesas.filter(seCambia).map((m) => m.asignacion_id)} />
        </>
      )}
    </div>
  );
}
