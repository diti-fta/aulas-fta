import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AlertTriangle, CheckCheck, Clock, Download, Eye, EyeOff, Info, Lightbulb, MailCheck, Plus, Scale, Send, Trash2, Users } from "lucide-react";
import { usuarioActual } from "@/lib/auth";
import { avisosVistos, paraRevisar, type Observacion } from "@/lib/avisos";
import { areasPermitidas, puedeAulasYFeriados, puedeCuentas } from "@/lib/permisos";
import { estadoCorreo } from "@/lib/correo";
import { listarAreas, listarMaterias, mesasDeTurno, type Ocurrencia } from "@/lib/datos";
import { aniosDeClase, comisionesDe, comisionesEn, nombreCorto, slugCarrera, textoDeAnios } from "@/lib/clases";
import { hoy, periodo } from "@/lib/fechas";
import { cuantasMesas, nombreDeMesa, ordinal, type TipoDeAviso } from "@/lib/mesas";
import { listarTurnos, publicacionesDe, turnoActual, type Turno } from "@/lib/turnos";
import { momentoLegible } from "@/lib/registro";
import { borrarMesas, guardarNotas, ocultarMesas, publicarMesas } from "./acciones";
import type { MesaBuscable } from "@/lib/buscar-mesas";
import { Aviso } from "@/components/Aviso";
import { BotonDeAviso } from "@/components/BotonDeAviso";
import { BuscadorDeMesas } from "@/components/BuscadorDeMesas";
import { CargarMesas } from "@/components/CargarMesas";
import { Contacto } from "@/components/Contacto";
import { SelectQueEnvia } from "@/components/EnvioAutomatico";
import { FilaDeMesa } from "@/components/FilaDeMesa";
import { botonPeligro, botonPrimario, botonSecundario, botonVerOpciones, campo, etiqueta, tarjeta } from "@/components/ui";

export const metadata: Metadata = { title: "Exámenes" };
export const dynamic = "force-dynamic";

type Params = Record<string, string | undefined>;

/**
 * Las mesas de examen de una carrera, para su coordinación: cargarlas desde un
 * Excel, revisarlas y publicarlas. Cada mesa es una asignación común, con su
 * aula reservada, así que se modifica en su ficha.
 *
 * Con «Todas las carreras» se miran juntas las que maneja la cuenta. Publicar,
 * cargar un Excel o borrar se hace en cada una.
 */
export default async function Mesas({ searchParams }: { searchParams: Promise<Params> }) {
  const p = await searchParams;
  const usuario = await usuarioActual();
  if (!usuario) redirect("/ingresar?siguiente=/mesas");

  const [turnos, areas] = await Promise.all([listarTurnos(), listarAreas(true)]);
  const carreras = areasPermitidas(usuario, areas)
    .filter((a) => a.tipo === "carrera")
    .sort((a, b) => nombreCorto(a.nombre).localeCompare(nombreCorto(b.nombre), "es"));
  const turno =
    turnos.find((t) => String(t.id) === p.turno || t.llamados.some((l) => String(l.id) === p.llamado)) ??
    turnoActual(turnos, hoy());

  if (carreras.length === 0 || !turno) {
    return (
      <div className={`${tarjeta} mx-auto max-w-md p-6 text-sm`}>
        <h1 className="font-semibold">Exámenes</h1>
        <p className="mt-2 text-zinc-600 dark:text-zinc-300">
          {carreras.length === 0 ? (
            <>
              Las mesas de examen las maneja la coordinación de cada carrera, y tu cuenta no tiene ninguna a cargo. Si
              falta, escribile a <Contacto />.
            </>
          ) : puedeAulasYFeriados(usuario) ? (
            <>
              Todavía no hay turnos de examen.{" "}
              <Link href="/admin/turnos" className="font-medium text-emerald-700 hover:underline dark:text-emerald-400">
                Agregar uno
              </Link>
            </>
          ) : (
            "Todavía no hay turnos de examen. Los carga la Secretaría Académica."
          )}
        </p>
      </div>
    );
  }

  /** NULL: todas las que maneja la cuenta. */
  const carrera =
    p.carrera === "todas" && carreras.length > 1 ? null : (carreras.find((c) => String(c.id) === p.carrera) ?? carreras[0]);
  const [todas, publicaciones, materias, correo, vistos] = await Promise.all([
    mesasDeTurno(turno.id),
    publicacionesDe(turno.id),
    listarMaterias(true),
    estadoCorreo(),
    avisosVistos(turno.id),
  ]);
  const mesasDe = (areaId: number) => todas.filter((m) => m.area_id === areaId);
  const mesas = carrera ? mesasDe(carrera.id) : todas.filter((m) => carreras.some((c) => c.id === m.area_id));
  const listar = (lista: Ocurrencia[]) => lista.map((m) => paraBuscar(m, turno, !carrera));
  const publicacion = carrera ? publicaciones.get(carrera.id) : undefined;
  const publicada = Boolean(publicacion?.publicado_ms);

  /* ---------- filtros de la lista ---------- */
  const anios = [...new Set(mesas.flatMap(aniosDeClase))].sort();
  const comisiones = comisionesEn(mesas);
  const anio = anios.includes(Number(p.anio)) ? Number(p.anio) : null;
  const comision = comisiones.includes(p.comision ?? "") ? p.comision! : null;
  const visibles = mesas.filter(
    (m) => (!anio || aniosDeClase(m).includes(anio)) && (!comision || comisionesDe(m.comision).includes(comision))
  );

  const ocultos = carrera && (
    <>
      <input type="hidden" name="turno_id" value={turno.id} />
      <input type="hidden" name="area_id" value={carrera.id} />
      <input type="hidden" name="volver" value={`/mesas?turno=${turno.id}&carrera=${carrera.id}`} />
    </>
  );
  const observaciones = paraRevisar(mesas, todas, turno, { vistos, conCarrera: !carrera });
  const de = (tipo: TipoDeAviso) => observaciones.filter((o) => o.tipo === tipo && !o.visto);
  const [aLaVez, cerca, datos, aulas] = [de("docente"), de("cerca"), de("dato"), de("aula")];
  const dejados = observaciones.filter((o) => o.visto);

  return (
    <div className="space-y-6">
      <Aviso aviso={p.aviso} tipo={p.tipo} />

      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold">Exámenes</h1>
          <p className="mt-1 max-w-2xl text-sm text-zinc-500 dark:text-zinc-400">
            Las mesas de examen de cada carrera. Se cargan con su aula reservada y los estudiantes las ven cuando la
            coordinación las publica.
          </p>
        </div>
        <form id="f-mesas" method="get" className="grid w-full gap-3 sm:w-auto sm:grid-cols-[15rem_15rem]">
          <div>
            <label className={etiqueta} htmlFor="f-turno">Turno</label>
            <SelectQueEnvia id="f-turno" name="turno" key={`t${turno.id}`} defaultValue={turno.id} className={campo}>
              {[...turnos].reverse().map((t) => (
                <option key={t.id} value={t.id}>{t.nombre}</option>
              ))}
            </SelectQueEnvia>
          </div>
          <div>
            <label className={etiqueta} htmlFor="f-carrera">Carrera</label>
            <SelectQueEnvia id="f-carrera" name="carrera" key={`c${carrera?.id}`} defaultValue={carrera?.id ?? "todas"} className={campo}>
              {carreras.length > 1 && <option value="todas">Todas las carreras</option>}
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

      <BuscadorDeMesas
        turnoId={turno.id}
        carrera={carrera && nombreCorto(carrera.nombre)}
        llamados={turno.llamados.map((l) => ({ numero: l.numero, titulo: `${ordinal(l.numero)} llamado` }))}
        mesas={listar(mesas)}
        otras={
          carrera
            ? carreras.filter((c) => c.id !== carrera.id).map((c) => ({ id: c.id, nombre: nombreCorto(c.nombre), mesas: listar(mesasDe(c.id)) }))
            : []
        }
        formulario="f-mesas"
      >
      {/* ------------------------------------------------ Estado */}
      {!carrera && (
        <section className={tarjeta}>
          <h2 className="border-b border-zinc-200 px-5 py-3 font-semibold dark:border-zinc-800">
            Todas las carreras · {turno.nombre} <span className="font-normal text-zinc-500 dark:text-zinc-400">· {cuantasMesas(mesas.length)}</span>
          </h2>
          <ul className="divide-y divide-zinc-100 text-sm dark:divide-zinc-800">
            {carreras.map((c) => {
              const desde = publicaciones.get(c.id)?.publicado_ms;
              return (
                <li key={c.id}>
                  <Link
                    href={`/mesas?turno=${turno.id}&carrera=${c.id}`}
                    className="flex flex-wrap items-center justify-between gap-x-4 gap-y-0.5 px-5 py-2.5 transition hover:bg-zinc-50 dark:hover:bg-zinc-800/50"
                  >
                    <span>
                      <span className="font-medium">{nombreCorto(c.nombre)}</span>
                      <span className="text-zinc-500 dark:text-zinc-400"> · {cuantasMesas(mesasDe(c.id).length)}</span>
                    </span>
                    <span className={desde && !turno.especial ? "text-emerald-700 dark:text-emerald-400" : "text-zinc-500 dark:text-zinc-400"}>
                      {turno.especial ? "Turno especial: no se publica" : desde ? `Publicadas el ${momentoLegible(desde)}` : "Sin publicar"}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-zinc-200 px-5 py-3 dark:border-zinc-800">
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Para publicar, cargar un Excel o agregar mesas, entrá a la carrera.
            </p>
            {mesas.length > 0 && (
              <Link href={`/mesas/vocalias?turno=${turno.id}`} className={botonSecundario}>
                <Scale className="h-4 w-4" />
                Vocalías
              </Link>
            )}
          </div>
        </section>
      )}
      {carrera && (
      <section className={`${tarjeta} p-5`}>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="font-semibold">
              {nombreCorto(carrera.nombre)} · {turno.nombre}
            </h2>
            <ul className="mt-1 space-y-0.5 text-sm text-zinc-600 dark:text-zinc-300">
              {turno.llamados.map((l) => (
                <li key={l.id}>
                  {ordinal(l.numero)} llamado: mesas {periodo(l.mesas_desde, l.mesas_hasta)}
                  {l.inscripcion_desde && l.inscripcion_hasta && `, inscripción ${periodo(l.inscripcion_desde, l.inscripcion_hasta)}`}
                  {" · "}
                  <strong>{cuantasMesas(mesas.filter((m) => m.llamado_id === l.id).length)}</strong>
                </li>
              ))}
            </ul>
          </div>
          <p
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium ${
              publicada
                ? "bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200"
                : "bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300"
            }`}
          >
            {publicada ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
            {turno.especial
              ? "Turno especial: no se publica"
              : publicada
                ? `Publicadas el ${momentoLegible(publicacion?.publicado_ms)}`
                : "Sin publicar: los estudiantes no las ven"}
          </p>
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          {mesas.length > 0 && !turno.especial && !publicada && (
            <form action={publicarMesas}>
              {ocultos}
              <button type="submit" className={botonPrimario}>
                <Send className="h-4 w-4" />
                Publicar para estudiantes
              </button>
            </form>
          )}
          {mesas.length > 0 && !turno.especial && (
            <Link
              href={`/examenes?carrera=${slugCarrera(carrera.nombre)}${publicada ? "" : `&previa=${turno.id}`}`}
              className={botonSecundario}
            >
              <Eye className="h-4 w-4" />
              {publicada ? "Ver como estudiante" : "Ver cómo va a quedar"}
            </Link>
          )}
          <Link
            href={`/asignar?modo=fecha&examen=1&area=${carrera.id}&fecha=${turno.llamados[0].mesas_desde}`}
            className={botonSecundario}
          >
            <Plus className="h-4 w-4" />
            Agregar una mesa
          </Link>
          {mesas.length > 0 && (
            <a href={`/mesas/excel?turno=${turno.id}&carrera=${carrera.id}`} className={botonSecundario}>
              <Download className="h-4 w-4" />
              Descargar Excel
            </a>
          )}
          {mesas.length > 0 && (
            <Link href={`/mesas/vocalias?turno=${turno.id}&carrera=${carrera.id}`} className={botonSecundario}>
              <Scale className="h-4 w-4" />
              Vocalías
            </Link>
          )}
          {/* Hasta que se habiliten los envíos, solo para probarla. */}
          {mesas.length > 0 && (correo.habilitado || puedeCuentas(usuario)) && (
            <Link href={`/mesas/propuesta?turno=${turno.id}&carrera=${carrera.id}`} className={botonSecundario}>
              <MailCheck className="h-4 w-4" />
              Propuesta a los docentes{!correo.habilitado && " (prueba)"}
            </Link>
          )}
          {publicada && (
            <form action={ocultarMesas}>
              {ocultos}
              <button type="submit" className={botonSecundario}>
                <EyeOff className="h-4 w-4" />
                Dejar de publicar
              </button>
            </form>
          )}
        </div>
      </section>
      )}

      {/* ------------------------------------------------ Para revisar, de lo más serio a lo que solo se informa */}
      {aLaVez.length > 0 && (
        <section className="rounded-xl border-2 border-red-400 bg-red-50 px-5 py-4 text-sm text-red-950 dark:border-red-700 dark:bg-red-950/40 dark:text-red-100">
          <h2 className="flex items-center gap-2 text-base font-semibold">
            <AlertTriangle className="h-5 w-5 shrink-0" />
            Docentes citados en dos mesas a la misma hora ({aLaVez.length})
          </h2>
          <p className="mt-1 text-red-900 dark:text-red-200">
            Figuran el mismo día y a la misma hora en dos aulas distintas. Se decide caso por caso: «Ver opciones» ayuda a
            resolverlo antes de publicar, y «Dejar así» saca ese aviso si la mesa va a quedar como está.
          </p>
          <Observaciones lista={aLaVez} turnoId={turno.id} />
        </section>
      )}
      {cerca.length > 0 && (
        <details className="rounded-xl border border-amber-300 bg-amber-50 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100">
          <summary className="flex cursor-pointer items-start gap-2 px-5 py-3">
            <Clock className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              <strong className="font-semibold">Docentes con mesas que se pisan en parte ({cerca.length})</strong> · una empieza antes de
              que termine la otra
            </span>
          </summary>
          <div className="border-t border-amber-300 px-5 pb-4 pt-1 dark:border-amber-800">
            <Observaciones lista={cerca} turnoId={turno.id} />
          </div>
        </details>
      )}
      {datos.length > 0 && (
        <section className="rounded-xl border border-amber-300 bg-amber-50 px-5 py-4 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100">
          <h2 className="flex items-center gap-2 font-semibold">
            <Info className="h-4 w-4 shrink-0" />
            Datos para revisar ({datos.length})
          </h2>
          <Observaciones lista={datos} turnoId={turno.id} />
        </section>
      )}
      {aulas.length > 0 && (
        <details className={`${tarjeta} text-sm`}>
          <summary className="flex cursor-pointer items-start gap-2 px-5 py-3">
            <Users className="mt-0.5 h-4 w-4 shrink-0 text-zinc-500 dark:text-zinc-400" />
            <span>
              <strong className="font-medium">Mesas que comparten el aula ({aulas.length})</strong>{" "}
              <span className="text-zinc-500 dark:text-zinc-400">· es habitual, queda como información</span>
            </span>
          </summary>
          <div className="border-t border-zinc-200 px-5 pb-4 pt-1 dark:border-zinc-800">
            <Observaciones lista={aulas} turnoId={turno.id} />
          </div>
        </details>
      )}
      {dejados.length > 0 && (
        <details className={`${tarjeta} text-sm`}>
          <summary className="flex cursor-pointer items-start gap-2 px-5 py-3">
            <CheckCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <span>
              <strong className="font-medium">Avisos que se dejaron así ({dejados.length})</strong>{" "}
              <span className="text-zinc-500 dark:text-zinc-400">· ya se tuvieron en cuenta</span>
            </span>
          </summary>
          <div className="border-t border-zinc-200 px-5 pb-4 pt-3 dark:border-zinc-800">
            <p className="text-zinc-500 dark:text-zinc-400">
              Vuelven a aparecer solos si cambia el día, la hora, el aula o los docentes de esas mesas.
            </p>
            <Observaciones lista={dejados} turnoId={turno.id} />
          </div>
        </details>
      )}

      {/* ------------------------------------------------ Excel */}
      {carrera && (
      <CargarMesas
        key={`${turno.id}-${carrera.id}`}
        turnoId={turno.id}
        areaId={carrera.id}
        abiertaAlEntrar={mesas.length === 0}
      >
        <ol className="list-decimal space-y-1 pl-5 text-sm text-zinc-600 dark:text-zinc-300">
          <li>
            Descargá{" "}
            <a
              href={`/mesas/excel?turno=${turno.id}&carrera=${carrera.id}&modelo=1`}
              className="font-medium text-emerald-700 hover:underline dark:text-emerald-400"
            >
              el modelo de Excel
            </a>
            , que ya trae las materias de la carrera, una vez por llamado. Si hay más de una comisión, copiá las filas.
          </li>
          <li>
            Completá la fecha, la hora, el aula y la mesa examinadora. Si no ponés «Hasta», el examen dura{" "}
            {enPalabras(carrera.examen_minutos)}. Lo que dejes sin fecha, hora ni aula no se carga.
          </li>
          <li>Subilo: antes de guardar, vas a ver qué se carga y qué hay que corregir.</li>
        </ol>
      </CargarMesas>
      )}

      {/* ------------------------------------------------ Información */}
      {carrera && !turno.especial && (
        <details className={tarjeta}>
          <summary className="flex cursor-pointer items-center gap-2 px-5 py-4 text-sm font-medium">
            <Info className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            Información para estudiantes
            <span className="font-normal text-zinc-500 dark:text-zinc-400">
              {publicacion?.notas ? "· cargada" : "· requisitos, contactos, mesas a pedido"}
            </span>
          </summary>
          <form action={guardarNotas} className="space-y-3 border-t border-zinc-200 p-5 dark:border-zinc-800">
            {ocultos}
            <label className="sr-only" htmlFor="notas">Información para estudiantes</label>
            <textarea
              id="notas"
              name="notas"
              rows={12}
              maxLength={6000}
              key={publicacion?.notas ?? ""}
              defaultValue={publicacion?.notas ?? ""}
              placeholder={"# Antes de inscribirte\n- Tenés que tener la matriculación anual al día.\n- Presentate con la libreta de estudiante."}
              className={campo}
            />
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Aparece debajo de las mesas. Un renglón que empieza con «#» es un título y uno con «-», un punto de una
              lista. Los correos y las direcciones se vuelven enlaces solos; para ponerle nombre a uno:
              [Formulario](https://…).
            </p>
            <button type="submit" className={botonPrimario}>Guardar</button>
          </form>
        </details>
      )}

      {/* ------------------------------------------------ Lista */}
      {mesas.length > 0 && (
        <>
          {(anios.length > 1 || comisiones.length > 1) && (
            <form method="get" className="flex flex-wrap gap-3">
              <input type="hidden" name="turno" value={turno.id} />
              <input type="hidden" name="carrera" value={carrera?.id ?? "todas"} />
              <SelectQueEnvia name="anio" key={`a${anio}`} defaultValue={anio ?? ""} aria-label="Año" className={`${campo} w-auto`}>
                <option value="">Todos los años</option>
                {anios.map((a) => (
                  <option key={a} value={a}>{a}° año</option>
                ))}
              </SelectQueEnvia>
              <SelectQueEnvia name="comision" key={`m${comision}`} defaultValue={comision ?? ""} aria-label="Comisión" className={`${campo} w-auto`}>
                <option value="">Todas las comisiones</option>
                {comisiones.map((c) => (
                  <option key={c} value={c}>Comisión {c}</option>
                ))}
              </SelectQueEnvia>
            </form>
          )}
          {turno.llamados.map((l) => (
            <ListaDeMesas
              key={l.id}
              titulo={`${ordinal(l.numero)} llamado`}
              mesas={listar(visibles.filter((m) => m.llamado_id === l.id))}
              faltan={
                anio || comision || !carrera
                  ? []
                  : materias
                      .filter((m) => m.area_id === carrera.id && !mesas.some((x) => x.llamado_id === l.id && x.materia === m.nombre))
                      .map((m) => m.nombre)
              }
            />
          ))}

          {carrera && !publicada && (
            <details>
              <summary className={`${botonSecundario} cursor-pointer text-red-700 dark:text-red-400`}>
                <Trash2 className="h-4 w-4" />
                Borrar todas las mesas
              </summary>
              <form action={borrarMesas} className="mt-3 flex flex-wrap items-center gap-3 rounded-lg bg-red-50 p-3 text-sm dark:bg-red-950/40">
                {ocultos}
                <label className="flex items-center gap-2">
                  <input type="checkbox" name="confirmar" value="si" required className="h-4 w-4 accent-red-600" />
                  Sí, borrar {cuantasMesas(mesas.length)} de {nombreCorto(carrera.nombre)} de este turno y liberar sus aulas. No
                  se puede deshacer.
                </label>
                <button type="submit" className={botonPeligro}>Borrar</button>
              </form>
            </details>
          )}
        </>
      )}
      </BuscadorDeMesas>
    </div>
  );
}

/** 30 → «media hora», 90 → «una hora y media», 45 → «45 minutos». */
const enPalabras = (minutos: number) =>
  ({ 30: "media hora", 60: "una hora", 90: "una hora y media", 120: "dos horas" })[minutos] ?? `${minutos} minutos`;

function paraBuscar(m: Ocurrencia, turno: Turno, conCarrera: boolean): MesaBuscable {
  const anios = aniosDeClase(m);
  return {
    id: m.id,
    asignacion_id: m.asignacion_id,
    fecha: m.fecha,
    hora_inicio: m.hora_inicio,
    aula: m.aula,
    nombre: nombreDeMesa({ ...m, comision: null }),
    detalle: [anios.length > 0 && textoDeAnios(anios), m.comision && `com. ${m.comision}`].filter(Boolean).join(" · "),
    integrantes: [m.docente, m.acompanantes].filter(Boolean).join("; "),
    carrera: conCarrera ? nombreCorto(m.area) : null,
    suspendida: m.estado === "cancelada",
    llamado: turno.llamados.find((l) => l.id === m.llamado_id)?.numero ?? null,
    anios,
    comisiones: comisionesDe(m.comision),
    otros: [m.observaciones, m.motivo].filter(Boolean).join(" "),
  };
}

function Observaciones({ lista, turnoId }: { lista: Observacion[]; turnoId: number }) {
  return (
    <ul className="mt-2 max-h-96 divide-y divide-zinc-500/25 overflow-y-auto pr-3">
      {lista.map((o) => (
        <li key={`${o.asignacion_id}|${o.pares[0].clave}`} className="gap-4 py-2.5 sm:flex sm:items-center sm:justify-between">
          <div className="min-w-0">
            <Link href={`/asignaciones/${o.asignacion_id}`} className="font-medium underline underline-offset-2">
              {o.mesa}
            </Link>
            <br />
            {o.texto}
            {o.decidieron.length > 0 && ` ${o.decidieron.join(" y ")} ya decidió dejarlo así.`}
            {o.visto && (
              <span className="text-zinc-500 dark:text-zinc-400">
                {" "}
                Lo decidió {o.visto.usuario} el {momentoLegible(o.visto.ms)}.
              </span>
            )}
          </div>
          <div className="mt-2 flex shrink-0 flex-wrap gap-2 sm:mt-0">
            {o.conOpciones && !o.visto && (
              <Link href={`/mesas/opciones?mesa=${o.asignacion_id}`} className={botonVerOpciones}>
                <Lightbulb className="h-3.5 w-3.5" aria-hidden />
                Ver opciones
              </Link>
            )}
            <BotonDeAviso turnoId={turnoId} claves={o.pares.map((p) => p.clave)} visto={o.visto !== null} mesa={o.mesa} />
          </div>
        </li>
      ))}
    </ul>
  );
}

function ListaDeMesas({ titulo, mesas, faltan }: { titulo: string; mesas: MesaBuscable[]; faltan: string[] }) {
  return (
    <section className={tarjeta}>
      <h2 className="border-b border-zinc-200 px-5 py-3 text-sm font-semibold dark:border-zinc-800">
        {titulo} <span className="font-normal text-zinc-500 dark:text-zinc-400">· {cuantasMesas(mesas.length)}</span>
      </h2>
      {mesas.length > 0 && (
        <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
          {mesas.map((m) => (
            <FilaDeMesa key={m.id} mesa={m} />
          ))}
        </ul>
      )}
      {faltan.length > 0 && (
        <details className="border-t border-zinc-200 px-5 py-3 text-sm dark:border-zinc-800">
          <summary className="cursor-pointer text-zinc-600 dark:text-zinc-300">
            {faltan.length === 1 ? "1 materia del plan no tiene mesa" : `${faltan.length} materias del plan no tienen mesa`}
          </summary>
          <p className="mt-1.5 text-zinc-500 dark:text-zinc-400">{faltan.join(" · ")}</p>
        </details>
      )}
    </section>
  );
}
