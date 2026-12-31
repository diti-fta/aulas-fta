import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AlertTriangle, Ban, CalendarCheck2, CalendarClock, EyeOff, Lock, MoveRight, Pencil, RotateCcw, Send, Trash2, Wand2 } from "lucide-react";
import { usuarioActual } from "@/lib/auth";
import { areasPermitidas, puedeArea, puedeCuentas } from "@/lib/permisos";
import { historialDe, momentoLegible } from "@/lib/registro";
import {
  asignacionPorId,
  listarAreas,
  listarAulas,
  listarMaterias,
  ocurrenciasDeAsignacion,
  titulo,
} from "@/lib/datos";
import { DIAS_PLURAL, capitalizar, fechaConDia, fechaCorta, fechaLarga, hoy } from "@/lib/fechas";
import {
  cancelarFecha,
  editarAsignacion,
  eliminarAsignacion,
  moverFecha,
  reactivarFecha,
  reintentarCalendario,
} from "@/app/acciones";
import { calendarioDeAsignacion, calendarioListo } from "@/lib/google";
import { personasParaInvitar } from "@/lib/usuarios";
import { estadoCorreo } from "@/lib/correo";
import { sinAvisarDe } from "@/lib/propuestas";
import { avisarCambios } from "@/app/(sitio)/mesas/propuesta/acciones";
import { CamposCalendario } from "@/components/CamposCalendario";
import { Aviso } from "@/components/Aviso";
import {
  botonChico,
  botonPeligro,
  botonPrimario,
  botonSecundario,
  campo,
  etiqueta,
  puntoDeArea,
  tarjeta,
} from "@/components/ui";
import { CasillaPublica } from "@/components/CasillaPublica";
import { CasillaExamen } from "@/components/CasillaExamen";
import { CampoVolver, Volver } from "@/components/Volver";

export const metadata: Metadata = { title: "Asignación" };
export const dynamic = "force-dynamic";

export default async function DetalleAsignacion({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  if (!/^\d+$/.test(id)) notFound();

  const hoyStr = hoy();
  const a = await asignacionPorId(Number(id), hoyStr);
  if (!a) notFound();

  const usuario = await usuarioActual();
  // Una reserva interna no se muestra a quien no ingresó: ni qué es ni de quién.
  if (!usuario && !a.publica) return <ReservaInterna id={a.id} />;
  const fechas = await ocurrenciasDeAsignacion(a.id);
  // Edita solo quien tiene a cargo la carrera o el área de esta clase. El
  // resto de las cuentas la ve, con su historial, pero sin poder tocarla.
  const admin = puedeArea(usuario, a.area_id);
  const [aulas, todasLasAreas, todasLasMaterias, historial, cal, calendario] = await Promise.all([
    admin ? listarAulas(true) : [],
    admin ? listarAreas(true) : [],
    admin ? listarMaterias(true) : [],
    usuario ? historialDe("asignacion", a.id) : [],
    // Los invitados y el evento los ven solo las cuentas de la facultad.
    usuario ? calendarioDeAsignacion(a.id) : null,
    admin && a.tipo === "especifica" ? calendarioListo() : null,
  ]);
  // La casilla aparece si hay calendario conectado, o si la reserva ya tenía evento.
  const nombreCalendario = calendario?.nombre ?? (cal?.en_calendario || cal?.url ? "el calendario de la facultad" : null);
  const personas = admin && a.tipo === "especifica" && nombreCalendario ? await personasParaInvitar() : [];
  const areas = areasPermitidas(usuario, todasLasAreas);
  const materias = todasLasMaterias.filter((m) => puedeArea(usuario, m.area_id));

  // Si a sus docentes ya se les mandó la propuesta y esta mesa cambió, falta decírselo.
  const correo = admin && a.examen && a.llamado_id !== null ? await estadoCorreo() : null;
  const sinAvisar =
    correo && (correo.habilitado || puedeCuentas(usuario)) ? await sinAvisarDe(a, correo.habilitado ? "docentes" : "pruebas") : null;

  const base = `/asignaciones/${a.id}`;
  const pendientes = fechas.filter((f) => f.fecha >= hoyStr);

  return (
    <div className="space-y-6">
      <Aviso aviso={sp.aviso} tipo={sp.tipo} />

      <Volver />

      {sinAvisar && (
        <section className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-xl border border-amber-300 bg-amber-50 px-5 py-4 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100">
          <p className="flex min-w-0 flex-1 basis-72 items-start gap-2">
            <CalendarClock className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              <strong>{sinAvisar.nombres.join(", ")}</strong> todavía no {sinAvisar.nombres.length === 1 ? "sabe" : "saben"} de este
              cambio. Se {sinAvisar.nombres.length === 1 ? "le" : "les"} informa por correo y, si cambió el día o el horario,{" "}
              {sinAvisar.nombres.length === 1 ? "responde" : "responden"} de nuevo.
            </span>
          </p>
          <form action={avisarCambios}>
            <input type="hidden" name="turno_id" value={sinAvisar.turnoId} />
            <input type="hidden" name="area_id" value={a.area_id} />
            <input type="hidden" name="asignacion_id" value={a.id} />
            <input type="hidden" name="volver" value={base} />
            <button type="submit" className={botonPrimario}>
              <Send className="h-4 w-4" />
              Informar cambios realizados
            </button>
          </form>
        </section>
      )}

      {/* ------------------------------------------------ Encabezado */}
      <section className={`${tarjeta} p-5`}>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="flex items-center gap-2 text-xs font-medium uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
              <span className={`h-2.5 w-2.5 rounded-full ${puntoDeArea({ id: a.area_id, tipo: a.area_tipo })}`} />
              {a.area}
            </p>
            <h1 className="mt-1 text-xl font-semibold">{titulo(a)}</h1>
            {!a.publica && (
              <p className="mt-1.5 inline-flex items-center gap-1.5 rounded-full bg-zinc-100 px-2.5 py-0.5 text-xs font-medium text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
                <EyeOff className="h-3.5 w-3.5 shrink-0" />
                {a.publica_marcada ? (
                  <span>
                    Los estudiantes no la ven:{" "}
                    <Link href={`/mesas?carrera=${a.area_id}&llamado=${a.llamado_id}`} className="underline underline-offset-2">
                      las mesas de ese turno
                    </Link>{" "}
                    no están publicadas
                  </span>
                ) : (
                  "Interna: no la ven los estudiantes"
                )}
              </p>
            )}
            <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-300">
              {a.tipo === "especifica"
                ? `${capitalizar(fechaLarga(a.fecha_inicio, true))}, de ${a.hora_inicio} a ${a.hora_fin}`
                : `${DIAS_PLURAL[a.dia_semana ?? 1]} de ${a.hora_inicio} a ${a.hora_fin}, del ${fechaCorta(a.fecha_inicio)} al ${fechaCorta(a.fecha_fin)}`}{" "}
              · {a.aula}
            </p>
          </div>
          <div className="text-right text-sm text-zinc-500 dark:text-zinc-400">
            <p>
              {a.activas} de {a.total} fecha(s) activas
            </p>
            {a.proxima && <p>Próxima: {fechaConDia(a.proxima)}</p>}
          </div>
        </div>

        <dl className="mt-4 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2 lg:grid-cols-4">
          <Dato titulo="Comisión" valor={a.comision} />
          <Dato titulo={a.examen ? "Preside la mesa" : "Docente o responsable"} valor={a.docente} />
          {a.examen && <Dato titulo="Acompañantes" valor={a.acompanantes} />}
          <Dato
            titulo={a.area_tipo === "carrera" ? "Coordinación de la carrera" : "Responsable del área"}
            valor={[a.responsable, a.email].filter(Boolean).join(" · ") || null}
          />
          <Dato titulo="Observaciones" valor={a.observaciones} />
        </dl>

        {cal && (cal.url || cal.en_calendario) && (
          <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
            {cal.url ? (
              <a
                href={cal.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 font-medium text-emerald-700 hover:underline dark:text-emerald-400"
              >
                <CalendarCheck2 className="h-4 w-4" />
                Ver evento
              </a>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-zinc-500 dark:text-zinc-400">
                <CalendarCheck2 className="h-4 w-4" />
                Evento en el calendario: todavía sin crear
              </span>
            )}
            {cal.invitados.length > 0 && (
              <span className="text-zinc-600 dark:text-zinc-300">Invitados: {cal.invitados.join(", ")}</span>
            )}
          </div>
        )}

        {cal?.error && (
          <div className="mt-4 flex flex-wrap items-start justify-between gap-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-950 dark:bg-amber-950/50 dark:text-amber-100">
            <p className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>El evento del calendario no está al día. {cal.error}</span>
            </p>
            {admin && (
              <form action={reintentarCalendario}>
                <input type="hidden" name="asignacion_id" value={a.id} />
                <input type="hidden" name="volver" value={base} />
                <button type="submit" className={`${botonChico} border border-amber-400 py-1.5 hover:bg-amber-100 dark:hover:bg-amber-900`}>
                  <RotateCcw className="h-3.5 w-3.5" />
                  Reintentar
                </button>
              </form>
            )}
          </div>
        )}

        {usuario && !admin && (
          <p className="mt-5 border-t border-zinc-200 pt-4 text-sm text-zinc-500 dark:border-zinc-800 dark:text-zinc-400">
            Solo lectura: esta clase es de {a.area}, que no está entre tus carreras o áreas.
          </p>
        )}

        {admin && (
          <div className="mt-5 space-y-3 border-t border-zinc-200 pt-4 dark:border-zinc-800">
            {a.examen && a.llamado_id !== null && a.tipo === "especifica" && pendientes.some((f) => f.estado === "activa") && (
              <Link href={`/mesas/opciones?mesa=${a.id}`} className={botonSecundario}>
                <Wand2 className="h-4 w-4" />
                Buscar otro vocal u horario
              </Link>
            )}
            <details className="group">
              <summary className={`${botonSecundario} cursor-pointer`}>
                <Pencil className="h-4 w-4" />
                Editar
              </summary>
              <form action={editarAsignacion} className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <input type="hidden" name="asignacion_id" value={a.id} />
                <input type="hidden" name="volver" value={base} />
                <div>
                  <label className={etiqueta} htmlFor="e-area">Carrera o área</label>
                  <select id="e-area" name="area_id" defaultValue={a.area_id} className={campo}>
                    {areas.map((x) => (
                      <option key={x.id} value={x.id}>{x.nombre}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={etiqueta} htmlFor="e-materia">Materia</label>
                  <select id="e-materia" name="materia_id" defaultValue={a.materia_id ?? ""} className={campo}>
                    <option value="">Otra actividad (sin materia)</option>
                    {areas
                      .filter((x) => materias.some((m) => m.area_id === x.id))
                      .map((x) => (
                        <optgroup key={x.id} label={x.nombre}>
                          {materias
                            .filter((m) => m.area_id === x.id)
                            .map((m) => (
                              <option key={m.id} value={m.id}>{m.nombre}</option>
                            ))}
                        </optgroup>
                      ))}
                  </select>
                </div>
                <div>
                  <label className={etiqueta} htmlFor="e-actividad">Actividad o detalle</label>
                  <input id="e-actividad" name="actividad" defaultValue={a.actividad ?? ""} className={campo} />
                </div>
                <div>
                  <label className={etiqueta} htmlFor="e-comision">Comisión</label>
                  <input id="e-comision" name="comision" defaultValue={a.comision ?? ""} className={campo} />
                </div>
                <div>
                  <label className={etiqueta} htmlFor="e-docente">{a.examen ? "Preside la mesa" : "Docente o responsable"}</label>
                  <input id="e-docente" name="docente" defaultValue={a.docente ?? ""} className={campo} />
                </div>
                {a.examen && (
                  <div>
                    <label className={etiqueta} htmlFor="e-acompanantes">Acompañantes</label>
                    <input id="e-acompanantes" name="acompanantes" defaultValue={a.acompanantes ?? ""} placeholder="Apellido, Nombre; Apellido, Nombre" className={campo} />
                  </div>
                )}
                <div>
                  <label className={etiqueta} htmlFor="e-obs">Observaciones</label>
                  <input id="e-obs" name="observaciones" defaultValue={a.observaciones ?? ""} className={campo} />
                </div>
                <div className="flex flex-wrap gap-x-10 gap-y-4 sm:col-span-2 lg:col-span-3">
                  <CasillaPublica inicial={a.publica_marcada} />
                  {a.tipo === "especifica" && a.fecha_inicio >= hoyStr && (a.area_tipo === "carrera" || a.examen) && (
                    <CasillaExamen inicial={a.examen} />
                  )}
                </div>
                {a.tipo === "especifica" && nombreCalendario && (
                  <div className="sm:col-span-2 lg:col-span-3">
                    <CamposCalendario
                      calendario={nombreCalendario}
                      marcada={cal?.en_calendario ?? false}
                      invitados={cal?.invitados.join(", ") ?? ""}
                      idBase="e-cal"
                      personas={personas}
                    />
                  </div>
                )}
                <div>
                  <label className={etiqueta} htmlFor="e-aula">Aula</label>
                  <select id="e-aula" name="aula_id" defaultValue={a.aula_id} className={campo}>
                    {aulas.map((x) => (
                      <option key={x.id} value={x.id}>{x.nombre}</option>
                    ))}
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className={etiqueta} htmlFor="e-hi">De</label>
                    <input id="e-hi" name="hora_inicio" type="time" step={300} defaultValue={a.hora_inicio} className={campo} />
                  </div>
                  <div>
                    <label className={etiqueta} htmlFor="e-hf">A</label>
                    <input id="e-hf" name="hora_fin" type="time" step={300} defaultValue={a.hora_fin} className={campo} />
                  </div>
                </div>
                {a.tipo === "especifica" && a.fecha_inicio >= hoyStr && (
                  <div>
                    <label className={etiqueta} htmlFor="e-fecha">Fecha</label>
                    <input id="e-fecha" name="fecha" type="date" required min={hoyStr} defaultValue={a.fecha_inicio} className={campo} />
                  </div>
                )}
                {a.tipo === "recurrente" && (
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className={etiqueta} htmlFor="e-serie-desde">La serie empieza</label>
                      <input
                        id="e-serie-desde"
                        name="serie_desde"
                        type="date"
                        required
                        min={hoyStr}
                        defaultValue={a.fecha_inicio}
                        // Lo que ya pasó no se modifica: si empezó, solo se cambia el final.
                        disabled={a.fecha_inicio < hoyStr}
                        className={campo}
                      />
                    </div>
                    <div>
                      <label className={etiqueta} htmlFor="e-serie-hasta">y termina</label>
                      <input
                        id="e-serie-hasta"
                        name="serie_hasta"
                        type="date"
                        required
                        min={a.fecha_fin < hoyStr ? undefined : hoyStr}
                        defaultValue={a.fecha_fin}
                        className={campo}
                      />
                    </div>
                  </div>
                )}
                {a.tipo === "recurrente" && (
                  <div>
                    <label className={etiqueta} htmlFor="e-desde">Aula y horario nuevos desde</label>
                    <input id="e-desde" name="aplicar_desde" type="date" min={hoyStr} defaultValue={hoyStr} className={campo} />
                  </div>
                )}
                <p className="text-xs text-zinc-500 sm:col-span-2 lg:col-span-3 dark:text-zinc-400">
                  Si cambiás el aula o el horario, se aplica a las fechas que vienen. Las fechas que ya pasaron y las que
                  cambiaste una por una quedan como están.
                  {a.tipo === "recurrente" &&
                    " Si cambiás cuándo empieza o termina la serie, se agregan las fechas que falten (salvo feriados) y se quitan las que queden afuera."}{" "}
                  Si el aula está ocupada en alguna fecha, no se guarda nada.
                </p>
                <div className="sm:col-span-2 lg:col-span-3">
                  <button type="submit" className={botonPrimario}>Guardar cambios</button>
                </div>
              </form>
            </details>

            <details>
              <summary className={`${botonSecundario} cursor-pointer text-red-700 dark:text-red-400`}>
                <Trash2 className="h-4 w-4" />
                Eliminar
              </summary>
              <form action={eliminarAsignacion} className="mt-3 flex flex-wrap items-center gap-3 rounded-lg bg-red-50 p-3 text-sm dark:bg-red-950/40">
                <input type="hidden" name="asignacion_id" value={a.id} />
                <input type="hidden" name="volver" value={base} />
                <CampoVolver name="al_terminar" />
                <label className="flex items-center gap-2">
                  <input type="checkbox" name="confirmar" value="si" required className="h-4 w-4 accent-red-600" />
                  Sí, eliminar esta asignación y sus {a.total} fecha(s){cal?.url ? ", y su evento del calendario (se avisa a los invitados)" : ""}. No se puede deshacer.
                </label>
                <button type="submit" className={botonPeligro}>Eliminar</button>
              </form>
            </details>
          </div>
        )}
      </section>

      {/* ------------------------------------------------ Fechas */}
      <section className={tarjeta}>
        <h2 className="border-b border-zinc-200 px-5 py-3 text-sm font-semibold dark:border-zinc-800">
          Fechas
          {admin && pendientes.length > 0 && (
            <span className="font-normal text-zinc-500 dark:text-zinc-400">
              {" "}· tocá «Cambiar» para mover una sola fecha a otra aula o suspenderla
            </span>
          )}
        </h2>
        <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
          {fechas.map((f) => {
            const pasada = f.fecha < hoyStr;
            const volver = `${base}#o-${f.id}`;
            return (
              <li
                key={f.id}
                id={`o-${f.id}`}
                className={`scroll-mt-32 px-5 py-3 target:bg-amber-50 dark:target:bg-amber-950/30 ${pasada ? "opacity-60" : ""}`}
              >
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
                  <span className="w-24 font-medium tabular-nums">{fechaConDia(f.fecha)}</span>
                  <span className="w-28 tabular-nums text-zinc-600 dark:text-zinc-300">
                    {f.hora_inicio}–{f.hora_fin}
                  </span>
                  <span className={f.estado === "cancelada" ? "text-zinc-400 line-through" : ""}>{f.aula}</span>
                  {f.estado === "cancelada" && (
                    <span className="rounded bg-zinc-200 px-1.5 py-0.5 text-[11px] font-medium dark:bg-zinc-700">
                      Suspendida
                    </span>
                  )}
                  {f.estado === "activa" && f.modificada && (
                    <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-medium text-amber-800 dark:bg-amber-900/60 dark:text-amber-200">
                      Cambio solo este día
                    </span>
                  )}
                  {f.motivo && <span className="text-xs text-zinc-500 dark:text-zinc-400">{f.motivo}</span>}
                  {pasada && <span className="text-xs text-zinc-400">Ya pasó</span>}
                </div>

                {admin && !pasada && (
                  <details className="mt-2">
                    <summary className={`${botonChico} cursor-pointer border border-zinc-300 hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800`}>
                      Cambiar
                    </summary>
                    <div className="mt-3 grid gap-4 lg:grid-cols-[2fr_1fr]">
                      <form action={moverFecha} className="grid gap-3 rounded-lg bg-zinc-50 p-3 sm:grid-cols-2 lg:grid-cols-4 dark:bg-zinc-800/50">
                        <input type="hidden" name="ocurrencia_id" value={f.id} />
                        <input type="hidden" name="volver" value={volver} />
                        <div className="sm:col-span-2 lg:col-span-1">
                          <label className={etiqueta} htmlFor={`m-aula-${f.id}`}>Aula para este día</label>
                          <select id={`m-aula-${f.id}`} name="aula_id" defaultValue={f.aula_id} className={campo}>
                            {aulas.map((x) => (
                              <option key={x.id} value={x.id}>{x.nombre}</option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className={etiqueta} htmlFor={`m-hi-${f.id}`}>De</label>
                          <input id={`m-hi-${f.id}`} name="hora_inicio" type="time" step={300} defaultValue={f.hora_inicio} className={campo} />
                        </div>
                        <div>
                          <label className={etiqueta} htmlFor={`m-hf-${f.id}`}>A</label>
                          <input id={`m-hf-${f.id}`} name="hora_fin" type="time" step={300} defaultValue={f.hora_fin} className={campo} />
                        </div>
                        <div>
                          <label className={etiqueta} htmlFor={`m-nota-${f.id}`}>Nota (opcional)</label>
                          <input id={`m-nota-${f.id}`} name="motivo" placeholder="Ej.: práctica en el gabinete" className={campo} />
                        </div>
                        <div className="sm:col-span-2 lg:col-span-4">
                          <button type="submit" className={`${botonChico} bg-emerald-600 py-1.5 text-white hover:bg-emerald-700`}>
                            <MoveRight className="h-3.5 w-3.5" />
                            {f.estado === "cancelada" ? "Reactivar con estos datos" : "Mover solo esta fecha"}
                          </button>
                        </div>
                      </form>

                      {f.estado === "activa" ? (
                        <form action={cancelarFecha} className="flex flex-col gap-3 rounded-lg bg-zinc-50 p-3 dark:bg-zinc-800/50">
                          <input type="hidden" name="ocurrencia_id" value={f.id} />
                          <input type="hidden" name="volver" value={volver} />
                          <div>
                            <label className={etiqueta} htmlFor={`c-motivo-${f.id}`}>Motivo de la suspensión</label>
                            <input id={`c-motivo-${f.id}`} name="motivo" placeholder="Ej.: salida de campo" className={campo} />
                          </div>
                          <button type="submit" className={`${botonChico} self-start bg-zinc-700 py-1.5 text-white hover:bg-zinc-800 dark:bg-zinc-600 dark:hover:bg-zinc-500`}>
                            <Ban className="h-3.5 w-3.5" />
                            Suspender esta fecha
                          </button>
                        </form>
                      ) : (
                        <form action={reactivarFecha} className="flex flex-col justify-center gap-2 rounded-lg bg-zinc-50 p-3 dark:bg-zinc-800/50">
                          <input type="hidden" name="ocurrencia_id" value={f.id} />
                          <input type="hidden" name="volver" value={volver} />
                          <p className="text-xs text-zinc-500 dark:text-zinc-400">Vuelve con el aula y el horario que tenía, si siguen libres.</p>
                          <button type="submit" className={`${botonChico} self-start bg-emerald-600 py-1.5 text-white hover:bg-emerald-700`}>
                            <RotateCcw className="h-3.5 w-3.5" />
                            Reactivar
                          </button>
                        </form>
                      )}
                    </div>
                  </details>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      {/* ------------------------------------------------ Historial (solo con sesión) */}
      {usuario && (
        <section className={tarjeta}>
          <h2 className="border-b border-zinc-200 px-5 py-3 text-sm font-semibold dark:border-zinc-800">Historial de cambios</h2>
          {historial.length === 0 ? (
            <p className="px-5 py-3 text-sm text-zinc-500 dark:text-zinc-400">
              Sin cambios anotados. El registro empezó a llevarse con las cuentas personales; lo cargado antes no tiene autor.
            </p>
          ) : (
            <ul className="divide-y divide-zinc-100 text-sm dark:divide-zinc-800">
              {historial.map((h) => (
                <li key={h.id} className="grid gap-x-4 gap-y-0.5 px-5 py-2.5 md:grid-cols-[9rem_12rem_1fr]">
                  <span className="tabular-nums text-zinc-500 dark:text-zinc-400">{momentoLegible(h.ms)}</span>
                  <span className="truncate font-medium" title={h.usuario}>{h.usuario.replace(/\s*\(.*\)$/, "")}</span>
                  <span>{h.detalle}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}

function ReservaInterna({ id }: { id: number }) {
  return (
    <div className="space-y-6">
      <Volver />
      <section className={`${tarjeta} flex items-start gap-3 p-5`}>
        <Lock className="mt-0.5 h-5 w-5 shrink-0 text-zinc-400" />
        <div>
          <h1 className="font-semibold">Reserva de uso institucional</h1>
          <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-300">
            El detalle lo ven solo las cuentas de la facultad.{" "}
            <Link href={`/ingresar?siguiente=${encodeURIComponent(`/asignaciones/${id}`)}`} className="font-medium text-emerald-700 hover:underline dark:text-emerald-400">
              Ingresar
            </Link>
          </p>
        </div>
      </section>
    </div>
  );
}

function Dato({ titulo, valor }: { titulo: string; valor: string | null }) {
  return (
    <div>
      <dt className="text-xs text-zinc-500 dark:text-zinc-400">{titulo}</dt>
      <dd className={valor ? "" : "text-zinc-400"}>{valor ?? "—"}</dd>
    </div>
  );
}
