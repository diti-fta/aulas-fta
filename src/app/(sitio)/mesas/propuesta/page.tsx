import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AlertTriangle, ArrowLeft, BellRing, CalendarClock, CheckCircle2, Clock, Download, FlaskConical, HelpCircle, Mail, Pencil, Send } from "lucide-react";
import { usuarioActual } from "@/lib/auth";
import { nombreCorto } from "@/lib/clases";
import { estadoCorreo } from "@/lib/correo";
import { listarAreas } from "@/lib/datos";
import type { Docente, NombreEnMesas } from "@/lib/docentes";
import { fechaConDia, fechaLarga, hoy } from "@/lib/fechas";
import { conAviso } from "@/lib/formularios";
import { cuantasMesas, nombreDeMesa } from "@/lib/mesas";
import { puedeArea, puedeCuentas } from "@/lib/permisos";
import { cambioParaResponder, cuandoEra, faltaResponder, verConvocatoria, versionDe, type EstadoDeMesa, type MesaDeDocente, type Propuesta, type Salida } from "@/lib/propuestas";
import { momentoLegible } from "@/lib/registro";
import { listarTurnos } from "@/lib/turnos";
import { Aviso } from "@/components/Aviso";
import { botonChico, botonPrimario, botonSecundario, campo, etiqueta, tarjeta } from "@/components/ui";
import { aclararNombres, avisarCambios, borrarPruebas, guardarPlazo, mandarATodos, mantenerFecha, probar, recordar } from "./acciones";

export const metadata: Metadata = { title: "Propuesta a los docentes" };
export const dynamic = "force-dynamic";
/** Mandar los correos de una carrera grande lleva varios segundos. */
export const maxDuration = 60;

/**
 * La propuesta de mesas de una carrera a sus docentes: quién es cada nombre,
 * hasta cuándo responden, los correos y cómo viene cada uno.
 *
 * Mientras los envíos no estén habilitados la ve solo la administración total,
 * para probarla.
 */
export default async function PropuestaADocentes({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const p = await searchParams;
  const usuario = await usuarioActual();
  if (!usuario) redirect("/ingresar?siguiente=/mesas");
  const [turnos, areas, correo] = await Promise.all([listarTurnos(), listarAreas(true), estadoCorreo()]);
  const turno = turnos.find((t) => String(t.id) === p.turno);
  const carrera = areas.find((a) => String(a.id) === p.carrera && a.tipo === "carrera");
  const total = puedeCuentas(usuario);
  if (!turno || !carrera || !puedeArea(usuario, carrera.id) || !(correo.habilitado || total)) {
    // Sin perder el motivo, si vuelve de una acción que no se pudo hacer.
    redirect(p.aviso ? conAviso("/mesas", p.aviso, "error") : "/mesas");
  }

  const c = await verConvocatoria(turno.id, carrera.id);
  const base = `/mesas/propuesta?turno=${turno.id}&carrera=${carrera.id}`;
  const ocultos = (
    <>
      <input type="hidden" name="turno_id" value={turno.id} />
      <input type="hidden" name="area_id" value={carrera.id} />
      <input type="hidden" name="volver" value={base} />
    </>
  );

  const nombres = [...c.nombres];
  const dudosos = nombres.filter(([, n]) => !n.docente && !n.externo);
  const reconocidos = nombres.filter(([, n]) => n.docente || n.externo);
  const sinMandar = c.citados.filter((x) => !x.propuesta?.enviado_ms);
  const mandadas = c.citados.filter((x) => x.propuesta?.enviado_ms);
  const conCambio = mandadas.filter((x) => x.mesas.some((m) => m.estado === "cambio"));
  const faltan = mandadas.filter((x) => x.mesas.some(faltaResponder));
  const completos = mandadas.filter((x) => x.mesas.length > 0 && x.mesas.every((m) => m.estado === "aceptada"));
  const sinAvisar = mandadas.filter((x) => x.salidas.length > 0 || x.mesas.some((m) => m.novedad));
  const vencido = c.plazo !== null && c.plazo < hoy();
  const frenaElPlazo = vencido && sinAvisar.some((x) => x.mesas.some(cambioParaResponder));
  // Primero lo que pide una decisión; al final, lo que ya está.
  const orden = (x: (typeof c.citados)[number]) =>
    conCambio.includes(x) || sinAvisar.includes(x) ? 0 : x.propuesta?.error ? 1 : sinMandar.includes(x) ? 2 : faltan.includes(x) ? 3 : 4;
  const lista = [...c.citados].sort((a, b) => orden(a) - orden(b));

  return (
    <div className="space-y-6">
      <Aviso aviso={p.aviso} tipo={p.tipo} />

      <div>
        <Link
          href={`/mesas?turno=${turno.id}&carrera=${carrera.id}`}
          className="inline-flex items-center gap-1.5 text-sm text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
        >
          <ArrowLeft className="h-4 w-4" />
          Exámenes
        </Link>
        <h1 className="mt-2 text-xl font-semibold">Propuesta a los docentes</h1>
        <p className="mt-1 max-w-2xl text-sm text-zinc-500 dark:text-zinc-400">
          {nombreCorto(carrera.nombre)} · {turno.nombre}. Cada docente recibe un correo con sus mesas y las acepta o pide un
          cambio. Cada respuesta queda registrada.
        </p>
      </div>

      {!correo.habilitado && (
        <p className="rounded-xl border border-amber-300 bg-amber-50 px-5 py-3 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100">
          <strong>Los envíos a docentes no están habilitados.</strong> Por ahora esta pantalla la ve solo la administración
          total y los correos salen únicamente a {correo.prueba ?? "un correo de prueba, que falta cargar"}. Se cambia en{" "}
          <Link href="/admin/docentes" className="font-medium underline underline-offset-2">Administración → Docentes</Link>.
        </p>
      )}
      {!correo.permiso && (
        <p className="rounded-xl border border-red-300 bg-red-50 px-5 py-3 text-sm text-red-950 dark:border-red-800 dark:bg-red-950/40 dark:text-red-100">
          Falta el permiso para mandar correos.{" "}
          {total ? (
            <Link href="/admin/google" className="font-medium underline underline-offset-2">Volver a conectar con Google</Link>
          ) : (
            "Lo da la administración total."
          )}
        </p>
      )}

      {c.mesas.length === 0 ? (
        <p className={`${tarjeta} p-5 text-sm`}>Todavía no hay mesas cargadas para este turno.</p>
      ) : (
        <>
          {/* ------------------------------------------------ Nombres */}
          {dudosos.length > 0 && (
            <section className="rounded-xl border border-amber-300 bg-amber-50 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100">
              <div className="px-5 pt-4">
                <h2 className="flex items-center gap-2 font-semibold">
                  <HelpCircle className="h-4 w-4 shrink-0" />
                  Falta aclarar quién es ({dudosos.length})
                </h2>
                <p className="mt-1">
                  No están en el listado de docentes o pueden ser más de uno. Hasta que lo elijas, no reciben el correo.
                </p>
              </div>
              <Nombres lista={dudosos} docentes={c.docentes} ocultos={ocultos} />
            </section>
          )}
          <details className={tarjeta}>
            <summary className="cursor-pointer px-5 py-3 text-sm">
              <span className="font-medium">Nombres reconocidos ({reconocidos.length})</span>{" "}
              <span className="text-zinc-500 dark:text-zinc-400">· revisá que cada uno sea quien corresponde</span>
            </summary>
            <div className="border-t border-zinc-200 text-sm dark:border-zinc-800">
              <Nombres lista={reconocidos} docentes={c.docentes} ocultos={ocultos} />
            </div>
          </details>

          {/* ------------------------------------------------ Cambios sin avisar */}
          {correo.habilitado && sinAvisar.length > 0 && (
            <section className="rounded-xl border border-amber-300 bg-amber-50 px-5 py-4 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100">
              <h2 className="flex items-center gap-2 font-semibold">
                <CalendarClock className="h-4 w-4 shrink-0" />
                Falta avisar cambios a {sinAvisar.length} {sinAvisar.length === 1 ? "docente" : "docentes"}
              </h2>
              <p className="mt-1">
                Sus mesas cambiaron después de su último correo: {sinAvisar.map((x) => x.docente.nombre).join(", ")}.{" "}
                {frenaElPlazo
                  ? "Alguno tiene que aceptar otro día u horario: para que pueda responder, primero corré el plazo."
                  : "Si cambió el día o el horario, el correo pide responder de nuevo; si no, es solo un aviso."}
              </p>
              {!frenaElPlazo && (
                <form action={avisarCambios} className="mt-3">
                  {ocultos}
                  <button type="submit" className={botonPrimario}>
                    <Send className="h-4 w-4" />
                    Informar cambios realizados
                  </button>
                </form>
              )}
            </section>
          )}

          {/* ------------------------------------------------ Mandar */}
          <section className={`${tarjeta} space-y-5 p-5 text-sm`}>
            <form action={guardarPlazo} className="flex flex-wrap items-end gap-3">
              {ocultos}
              <div>
                <label htmlFor="plazo" className={etiqueta}>Pueden responder hasta el</label>
                <input
                  id="plazo"
                  type="date"
                  name="plazo"
                  key={c.plazo ?? ""}
                  defaultValue={c.plazo ?? ""}
                  min={hoy()}
                  max={turno.llamados[0].mesas_desde}
                  required
                  className={`${campo} w-auto`}
                />
              </div>
              <button type="submit" className={botonSecundario}>Guardar el plazo</button>
              {vencido && (
                <p className="pb-2 text-amber-800 dark:text-amber-300">
                  Terminó el {fechaLarga(c.plazo!)}: ya no pueden responder. Si hace falta, corré la fecha.
                </p>
              )}
            </form>

            {correo.habilitado && sinMandar.length > 0 && (
              <form action={mandarATodos} className="space-y-3 border-t border-zinc-200 pt-5 dark:border-zinc-800">
                {ocultos}
                <div className="max-w-sm">
                  <label htmlFor="responder_a" className={etiqueta}>Correo de la coordinación (ahí llegan las respuestas)</label>
                  <input
                    id="responder_a"
                    type="email"
                    name="responder_a"
                    required
                    defaultValue={mandadas[0]?.propuesta?.responder_a ?? carrera.email ?? usuario.email}
                    className={campo}
                  />
                </div>
                <label className="flex items-start gap-2">
                  <input type="checkbox" name="confirmar" value="si" required className="mt-0.5 h-4 w-4 accent-emerald-600" />
                  <span>
                    Revisé las mesas y los nombres. Mandar el correo a{" "}
                    {sinMandar.length === 1 ? sinMandar[0].docente.nombre : `${sinMandar.length} docentes`}
                    {mandadas.length > 0 && " que todavía no lo recibieron"}.
                  </span>
                </label>
                <button type="submit" className={botonPrimario}>
                  <Send className="h-4 w-4" />
                  Mandar la propuesta
                </button>
              </form>
            )}

            {mandadas.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 border-t border-zinc-200 pt-5 dark:border-zinc-800">
                {faltan.length > 0 && !vencido && correo.habilitado && (
                  <form action={recordar}>
                    {ocultos}
                    <button type="submit" className={botonSecundario}>
                      <BellRing className="h-4 w-4" />
                      Recordarles a los que faltan ({faltan.length})
                    </button>
                  </form>
                )}
                <a href={`/mesas/propuesta/excel?turno=${turno.id}&carrera=${carrera.id}`} className={botonSecundario}>
                  <Download className="h-4 w-4" />
                  Descargar las respuestas
                </a>
              </div>
            )}
          </section>

          {/* ------------------------------------------------ Probar */}
          {total && (
            <details className={tarjeta} open={!correo.habilitado}>
              <summary className="flex cursor-pointer items-center gap-2 px-5 py-3 text-sm font-medium">
                <FlaskConical className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                Probar sin escribirle a nadie
              </summary>
              <div className="space-y-4 border-t border-zinc-200 p-5 text-sm dark:border-zinc-800">
                <p className="text-zinc-600 dark:text-zinc-300">
                  Elegí un docente: el correo que le llegaría sale a <strong>{correo.prueba ?? "(falta el correo de prueba)"}</strong>,
                  y desde ahí se puede responder. No cuenta para nada y se puede borrar.
                </p>
                <form action={probar} className="flex flex-wrap items-end gap-3">
                  {ocultos}
                  <div className="min-w-56 flex-1 sm:max-w-sm">
                    <label htmlFor="docente_id" className={etiqueta}>Docente</label>
                    <select id="docente_id" name="docente_id" required defaultValue="" className={campo}>
                      <option value="">Elegí…</option>
                      {c.citados.filter((x) => x.mesas.length > 0).map((x) => (
                        <option key={x.docente.id} value={x.docente.id}>
                          {x.docente.nombre} ({cuantasMesas(x.mesas.length)})
                        </option>
                      ))}
                    </select>
                  </div>
                  <button type="submit" disabled={!correo.prueba || !correo.permiso} className={`${botonPrimario} disabled:opacity-50`}>
                    <Mail className="h-4 w-4" />
                    Mandar la prueba
                  </button>
                </form>
                {c.pruebas.length > 0 && (
                  <>
                    <ul className="divide-y divide-zinc-100 rounded-lg border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
                      {c.pruebas.map((x) => (
                        <FilaDocente key={x.propuesta.id} nombre={x.propuesta.nombre} propuesta={x.propuesta} mesas={x.mesas} salidas={x.salidas} ocultos={ocultos} vencido={vencido} puedeEscribir={correo.permiso} />
                      ))}
                    </ul>
                    <form action={borrarPruebas}>
                      {ocultos}
                      <button type="submit" className={botonSecundario}>Borrar las pruebas</button>
                    </form>
                  </>
                )}
              </div>
            </details>
          )}

          {/* ------------------------------------------------ Cómo viene cada uno */}
          <section className={tarjeta}>
            <div className="border-b border-zinc-200 px-5 py-3 text-sm dark:border-zinc-800">
              <h2 className="font-semibold">Docentes ({c.citados.length})</h2>
              {mandadas.length > 0 && (
                <p className="mt-0.5 text-zinc-600 dark:text-zinc-300">
                  {[
                    `${completos.length} aceptaron todo`,
                    conCambio.length > 0 && `${conCambio.length} con pedidos de cambio`,
                    faltan.length > 0 && `${faltan.length} con respuestas pendientes`,
                    sinMandar.length > 0 && `${sinMandar.length} sin recibir el correo`,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              )}
            </div>
            <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {lista.map((x) => (
                <FilaDocente
                  key={x.docente.id}
                  nombre={x.docente.nombre}
                  email={x.docente.email}
                  propuesta={x.propuesta}
                  mesas={x.mesas}
                  salidas={x.salidas}
                  ocultos={ocultos}
                  vencido={vencido}
                  puedeEscribir={correo.habilitado}
                />
              ))}
            </ul>
          </section>
        </>
      )}
    </div>
  );
}

function Nombres({ lista, docentes, ocultos }: { lista: [string, NombreEnMesas][]; docentes: Docente[]; ocultos: React.ReactNode }) {
  return (
    <form action={aclararNombres} className="space-y-3 px-5 pb-5 pt-3">
      {ocultos}
      <ul className="space-y-2">
        {lista.map(([clave, n]) => (
          <li key={clave} className="grid items-center gap-x-4 gap-y-1 sm:grid-cols-[minmax(0,15rem)_minmax(0,1fr)]">
            <label htmlFor={`n-${clave}`}>
              <span className="font-medium">{n.escrito}</span>{" "}
              <span className="text-xs opacity-75">({cuantasMesas(n.mesas)})</span>
            </label>
            <select
              id={`n-${clave}`}
              name={`n:${clave}`}
              key={n.aclarado ? n.docente?.id ?? "externo" : ""}
              defaultValue={n.aclarado ? n.docente?.id ?? "externo" : ""}
              className={campo}
            >
              <option value="">
                {n.docente && !n.aclarado ? `${n.docente.nombre} (${n.docente.email})` : n.aclarado ? "Que lo reconozca la app" : "Elegí quién es…"}
              </option>
              <option value="externo">Es de afuera de la facultad: no escribirle</option>
              {n.candidatos.length > 0 && (
                <optgroup label="Puede ser">
                  {n.candidatos.map((d) => (
                    <option key={d.id} value={d.id}>{d.nombre} ({d.email})</option>
                  ))}
                </optgroup>
              )}
              <optgroup label="Todos los docentes">
                {docentes.filter((d) => !n.candidatos.includes(d)).map((d) => (
                  <option key={d.id} value={d.id}>{d.nombre} ({d.email})</option>
                ))}
              </optgroup>
            </select>
          </li>
        ))}
      </ul>
      <button type="submit" className={botonSecundario}>Guardar los nombres</button>
    </form>
  );
}

const POR_AVISAR = { texto: "Falta avisarle", clase: "font-medium text-amber-800 dark:text-amber-300" };

const ESTADOS: Record<EstadoDeMesa, { texto: string; clase: string }> = {
  aceptada: { texto: "Aceptada", clase: "text-emerald-700 dark:text-emerald-400" },
  cambio: { texto: "Pide un cambio", clase: "text-amber-800 dark:text-amber-300" },
  pendiente: { texto: "Sin respuesta", clase: "text-zinc-500 dark:text-zinc-400" },
  // Cambió después de que respondiera, y ya se le avisó.
  distinta: { texto: "Falta que responda al cambio", clase: "text-zinc-500 dark:text-zinc-400" },
};

function FilaDocente({
  nombre,
  email,
  propuesta,
  mesas,
  salidas,
  ocultos,
  vencido,
  puedeEscribir,
}: {
  nombre: string;
  email?: string;
  propuesta: Propuesta | null;
  mesas: MesaDeDocente[];
  salidas: Salida[];
  ocultos: React.ReactNode;
  vencido: boolean;
  puedeEscribir: boolean;
}) {
  const cuantas = (e: EstadoDeMesa) => mesas.filter((m) => m.estado === e).length;
  const pendientes = mesas.filter(faltaResponder).length;
  const porAvisar = mesas.filter((m) => m.novedad).length + salidas.length;
  const mandada = Boolean(propuesta?.enviado_ms);
  return (
    <li className="text-sm">
      <details open={cuantas("cambio") > 0 || porAvisar > 0}>
        <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-x-4 gap-y-1 px-5 py-3 hover:bg-zinc-50 dark:hover:bg-zinc-800/50">
          <span>
            <span className="font-medium">{nombre}</span>
            <span className="text-zinc-500 dark:text-zinc-400"> · {cuantasMesas(mesas.length)}</span>
          </span>
          <span className="flex flex-wrap items-center gap-x-3">
            {propuesta?.error && (
              <span className="inline-flex items-center gap-1 font-medium text-red-700 dark:text-red-400">
                <AlertTriangle className="h-3.5 w-3.5" /> No salió el correo
              </span>
            )}
            {!mandada && !propuesta?.error && <span className="text-zinc-500 dark:text-zinc-400">Sin mandar</span>}
            {mandada && cuantas("cambio") > 0 && (
              <span className="inline-flex items-center gap-1 font-medium text-amber-800 dark:text-amber-300">
                <Clock className="h-3.5 w-3.5" /> Pide cambiar {cuantas("cambio")}
              </span>
            )}
            {porAvisar > 0 && (
              <span className="inline-flex items-center gap-1 font-medium text-amber-800 dark:text-amber-300">
                <CalendarClock className="h-3.5 w-3.5" /> Falta avisarle {porAvisar === 1 ? "un cambio" : `${porAvisar} cambios`}
              </span>
            )}
            {mandada && pendientes > 0 && (
              <span className="text-zinc-600 dark:text-zinc-300">
                {pendientes === mesas.length ? (propuesta?.visto_ms ? "Lo vio, sin responder" : "Sin responder") : `Le faltan ${pendientes}`}
              </span>
            )}
            {mandada && porAvisar === 0 && mesas.length > 0 && cuantas("aceptada") === mesas.length && (
              <span className="inline-flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-400">
                <CheckCircle2 className="h-3.5 w-3.5" /> Aceptó todo
              </span>
            )}
          </span>
        </summary>
        <div className="space-y-3 px-5 pb-4">
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            {[
              propuesta?.email ?? email,
              propuesta?.enviado_ms && `enviado el ${momentoLegible(propuesta.enviado_ms)}`,
              propuesta?.recordado_ms && `último correo el ${momentoLegible(propuesta.recordado_ms)}`,
              propuesta?.visto_ms && `lo abrió el ${momentoLegible(propuesta.visto_ms)}`,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
          {propuesta?.error && <p className="text-red-700 dark:text-red-400">{propuesta.error}</p>}
          <ul className="space-y-2">
            {mesas.map((m) => (
              <li key={m.mesa.id} className="rounded-lg border border-zinc-200 px-3 py-2 dark:border-zinc-800">
                <div className="flex flex-wrap items-baseline justify-between gap-x-4">
                  <Link href={`/asignaciones/${m.mesa.asignacion_id}`} className="hover:underline">
                    <span className="tabular-nums font-medium">{fechaConDia(m.mesa.fecha)} {m.mesa.hora_inicio}</span>{" "}
                    {nombreDeMesa(m.mesa)}
                  </Link>
                  {mandada && (
                    <span className={(m.novedad ? POR_AVISAR : ESTADOS[m.estado]).clase}>
                      {(m.novedad ? POR_AVISAR : ESTADOS[m.estado]).texto}
                      {!m.novedad && (m.estado === "aceptada" || m.estado === "cambio") && ` el ${momentoLegible(m.respuesta!.momento_ms)}`}
                      {!m.novedad && m.estado === "aceptada" && !m.respuesta!.identidad && " (solo con el enlace)"}
                    </span>
                  )}
                </div>
                {m.estado === "cambio" && (
                  <div className="mt-2 space-y-2">
                    <p className="whitespace-pre-line rounded bg-amber-50 px-3 py-2 text-amber-950 dark:bg-amber-950/40 dark:text-amber-100">
                      {m.respuesta!.motivo}
                    </p>
                    <div className="flex flex-wrap items-start gap-2">
                      <Link href={`/asignaciones/${m.mesa.asignacion_id}`} className={botonChico}>
                        <Pencil className="h-3.5 w-3.5" />
                        Cambiar la mesa
                      </Link>
                      <details className="open:w-full">
                        <summary className={`${botonChico} cursor-pointer`}>Mantener la fecha</summary>
                        <form action={mantenerFecha} className="mt-2 space-y-2">
                          {ocultos}
                          <input type="hidden" name="respuesta_id" value={m.respuesta!.id} />
                          <label htmlFor={`res-${m.respuesta!.id}`} className={etiqueta}>
                            Qué le contestás (le llega por correo y tiene que responder de nuevo)
                          </label>
                          <textarea id={`res-${m.respuesta!.id}`} name="resolucion" rows={2} maxLength={1000} required className={campo} />
                          <button type="submit" className={botonSecundario}>Contestar</button>
                        </form>
                      </details>
                    </div>
                  </div>
                )}
                {(m.novedad || m.estado === "distinta") && (
                  <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-300">
                    {m.novedad?.nueva && "Se sumó después de su último correo. "}
                    {/* Si es la misma fecha que respondió, alcanza con lo que sigue. */}
                    {m.novedad?.cuando && !(m.respuesta && m.novedad.cuando === versionDe(m.respuesta)) &&
                      `Lo último que sabe es que era ${cuandoEra(m.novedad.cuando)}. `}
                    {m.novedad?.integrantes &&
                      `Cambiaron los integrantes. Antes: ${m.novedad.integrantes}.${m.estado === "aceptada" ? " Ya la aceptó: no tiene que responder de nuevo. " : " "}`}
                    {m.estado === "distinta" &&
                      `${m.respuesta!.acepta ? "Había aceptado" : "Había pedido cambiar"} ${fechaConDia(m.respuesta!.fecha)} ${m.respuesta!.hora_inicio}${
                        m.respuesta!.motivo ? `: «${m.respuesta!.motivo}»` : "."
                      }`}
                  </p>
                )}
                {m.estado === "pendiente" && m.respuesta?.resolucion && (
                  <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                    Pidió un cambio y {m.respuesta.resuelto_por} contestó: «{m.respuesta.resolucion}». Falta su respuesta.
                  </p>
                )}
              </li>
            ))}
            {salidas.map((s) => (
              <li key={s.asignacion_id} className="rounded-lg border border-dashed border-zinc-300 px-3 py-2 dark:border-zinc-700">
                <div className="flex flex-wrap items-baseline justify-between gap-x-4">
                  <span className="text-zinc-500 line-through dark:text-zinc-400">{s.mesa}</span>
                  <span className={POR_AVISAR.clase}>{POR_AVISAR.texto}</span>
                </div>
                <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-300">Ya no la toma, y todavía no lo sabe.</p>
              </li>
            ))}
          </ul>
          {puedeEscribir && mandada && porAvisar > 0 && !(vencido && mesas.some(cambioParaResponder)) && (
            <form action={avisarCambios} className="flex flex-wrap items-center gap-3">
              {ocultos}
              <input type="hidden" name="propuesta_id" value={propuesta!.id} />
              <button type="submit" className={botonPrimario}>
                <Send className="h-4 w-4" />
                Informar cambios realizados
              </button>
              <span className="text-xs text-zinc-500 dark:text-zinc-400">
                {mesas.some(cambioParaResponder) ? "Le llega un correo para aceptar o pedir otro cambio." : "Le llega un correo. No tiene que responder nada."}
              </span>
            </form>
          )}
          {puedeEscribir && !vencido && mandada && porAvisar === 0 && pendientes > 0 && (
            <form action={recordar}>
              {ocultos}
              <input type="hidden" name="propuesta_id" value={propuesta!.id} />
              <button type="submit" className={botonChico}>
                <BellRing className="h-3.5 w-3.5" />
                Volver a escribirle
              </button>
            </form>
          )}
        </div>
      </details>
    </li>
  );
}
