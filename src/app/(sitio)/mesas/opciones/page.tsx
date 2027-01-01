import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { AlertTriangle, CalendarClock, CheckCircle2, Clock, MoveRight, UserPlus, Users } from "lucide-react";
import { usuarioActual } from "@/lib/auth";
import { avisosVistos, claveDeVocales, paraRevisar, vocalesVistos, type Observacion, type Vistos } from "@/lib/avisos";
import { nombreCorto } from "@/lib/clases";
import type { Ocurrencia } from "@/lib/datos";
import { capitalizar, fechaLarga } from "@/lib/fechas";
import { conAviso } from "@/lib/formularios";
import { cuantasMesas, nombreDeMesa } from "@/lib/mesas";
import { estadoDe, horarioOfrecido, mesaPorAsignacion, opcionesDeMesa, type Cruce, type Dia, type Opciones, type VocalPosible } from "@/lib/opciones";
import { puedeArea, type Usuario } from "@/lib/permisos";
import { momentoLegible } from "@/lib/registro";
import { publicacionesDe } from "@/lib/turnos";
import { Aviso } from "@/components/Aviso";
import { BotonDeAviso } from "@/components/BotonDeAviso";
import { Reparto } from "@/components/Reparto";
import { Volver } from "@/components/Volver";
import { botonChico, botonPrimario, botonSecundario, campo, etiqueta, tarjeta } from "@/components/ui";
import { cambiarHorario, cambiarVocal } from "./acciones";

export const metadata: Metadata = { title: "Opciones para una mesa" };
export const dynamic = "force-dynamic";

const DIAS_A_LA_VISTA = 4;
const VOCALES_A_LA_VISTA = 6;

const enlaceVerde = "font-medium text-emerald-700 hover:underline dark:text-emerald-400";
const chico = `${botonChico} border border-zinc-300 bg-white py-1.5 text-zinc-800 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800`;

type Params = Record<string, string | undefined>;

/**
 * Qué se puede hacer con una mesa que tiene un problema: a quién poner de vocal
 * y a qué hora moverla. La coordinación elige, ve cómo quedaría y confirma.
 */
export default async function OpcionesDeUnaMesa({ searchParams }: { searchParams: Promise<Params> }) {
  const p = await searchParams;
  const id = /^\d{1,9}$/.test(p.mesa ?? "") ? Number(p.mesa) : null;
  const usuario = await usuarioActual();
  if (!usuario) redirect(`/ingresar?siguiente=${encodeURIComponent(id ? `/mesas/opciones?mesa=${id}` : "/mesas")}`);
  const mesa = await mesaPorAsignacion(id);
  if (!mesa) notFound();
  if (!puedeArea(usuario, mesa.area_id)) {
    const ficha = `/asignaciones/${mesa.asignacion_id}`;
    redirect(p.aviso ? conAviso(ficha, p.aviso, "error") : ficha);
  }

  const o = await opcionesDeMesa(mesa, { solo: p.solo === "1", sale: p.sale ?? null });
  if ("problema" in o) {
    return (
      <div className="space-y-6">
        <Aviso aviso={p.aviso} tipo={p.tipo} />
        <Volver porDefecto="/mesas" />
        <p className={`${tarjeta} p-5 text-sm`}>
          {o.problema}{" "}
          <Link href={`/asignaciones/${mesa.asignacion_id}`} className={enlaceVerde}>Ver su ficha</Link>
        </p>
      </div>
    );
  }

  const vistos = await avisosVistos(o.turno.id);
  const publicada = !o.turno.especial && mesa.publica_marcada && Boolean((await publicacionesDe(o.turno.id)).get(mesa.area_id)?.publicado_ms);
  /** La misma página con algo elegido. Lo que no se nombra se conserva. */
  const enlace = (cambios: Params = {}, ancla = "") => {
    const q = new URLSearchParams();
    const todo: Params = { mesa: String(mesa.asignacion_id), solo: o.solo ? "1" : undefined, sale: p.sale, ...cambios };
    for (const [k, v] of Object.entries(todo)) if (v) q.set(k, v);
    return `/mesas/opciones?${q}${ancla}`;
  };

  const entra = p.entra ? o.posibles.find((v) => v.clave === p.entra) : undefined;
  const elegido = p.fecha && p.hora ? horarioOfrecido(o, p.fecha, p.hora, /^\d{1,9}$/.test(p.aula ?? "") ? Number(p.aula) : null) : null;
  const perdida = (p.entra && !entra) || (p.fecha && p.hora && !elegido);

  // Primero lo que resuelve el problema. A quien preside no se lo reemplaza: se mueve la mesa.
  const aLaVez = o.cruces.filter((c) => c.mismaHora);
  const primeroVocal = Boolean(
    p.sale || (aLaVez.length > 0 ? aLaVez.every((c) => c.persona.clave === o.sale?.clave && !presideAlguna(o, c)) : o.incompletas > 0)
  );

  const ocultos = (
    <>
      <input type="hidden" name="mesa" value={mesa.asignacion_id} />
      <input type="hidden" name="solo" value={o.solo ? "1" : ""} />
      <input type="hidden" name="sale" value={o.sale?.clave ?? "nadie"} />
      <input type="hidden" name="estado" value={estadoDe(o.tanda)} />
      <input type="hidden" name="volver" value={enlace()} />
    </>
  );
  const alConfirmar = (
    <p className="text-xs text-zinc-600 dark:text-zinc-300">
      {publicada && "Las mesas de la carrera están publicadas: los estudiantes ven el cambio en el momento. "}
      Al confirmar no se manda ningún correo.
    </p>
  );

  return (
    <div className="space-y-6">
      <Aviso aviso={p.aviso} tipo={p.tipo} />
      <div>
        <Volver porDefecto="/mesas" />
        <h1 className="mt-2 text-xl font-semibold">Opciones para esta mesa</h1>
        <p className="mt-1 max-w-2xl text-sm text-zinc-500 dark:text-zinc-400">
          Salen de lo que está cargado: mesas de todas las carreras y clases. La app no sabe quién domina cada materia ni qué
          otros trabajos tiene cada docente. Nada cambia hasta que lo confirmes.
        </p>
      </div>

      {/* ------------------------------------------------ La mesa */}
      <section className={`${tarjeta} p-5 text-sm`}>
        <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
          <div>
            <h2 className="text-base font-semibold">{nombreDeMesa(mesa)}</h2>
            <p className="text-zinc-600 dark:text-zinc-300">
              {nombreCorto(mesa.area)} · {capitalizar(fechaLarga(mesa.fecha))}, de {mesa.hora_inicio} a {mesa.hora_fin} · {mesa.aula}
            </p>
            <p className="mt-1 text-zinc-600 dark:text-zinc-300">
              Preside {mesa.docente ?? "—"} · Vocales: {mesa.acompanantes ?? "ninguno"}
            </p>
          </div>
          <Link href={`/asignaciones/${mesa.asignacion_id}`} className={enlaceVerde}>Ver su ficha</Link>
        </div>
        {o.juntas.length > 0 && (
          <div className="mt-3 flex items-start gap-2 border-t border-zinc-200 pt-3 dark:border-zinc-800">
            <Users className="mt-0.5 h-4 w-4 shrink-0 text-zinc-500 dark:text-zinc-400" />
            <p>
              Se toma junto con {o.juntas.map((m) => nombreDeMesa(m)).join(" y ")}, a la misma hora y en la misma aula.{" "}
              {o.solo ? "Vas a cambiar solo esta. " : "Se cambian juntas. "}
              <Link href={enlace({ solo: o.solo ? undefined : "1" })} className={enlaceVerde}>
                {o.solo ? "Cambiarlas juntas" : "Cambiar solo esta"}
              </Link>
            </p>
          </div>
        )}
      </section>

      <Cruces o={o} usuario={usuario} enlace={enlace} vistos={vistos} />
      <FaltanVocales o={o} vistos={vistos} />

      {perdida && (
        <p role="alert" className="rounded-xl border border-amber-300 bg-amber-50 px-5 py-3 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100">
          Esa opción ya no está libre. Elegí otra.
        </p>
      )}

      {/* ------------------------------------------------ Confirmar */}
      {entra && (
        <form action={cambiarVocal} id="confirmar" className={confirmacion}>
          {ocultos}
          <input type="hidden" name="entra" value={entra.clave} />
          <h2 className="text-base font-semibold">
            {entra.nombre} como vocal{o.sale && `, en lugar de ${o.sale.nombre}`}
          </h2>
          <Mesas lista={o.afectadas} />
          <p>
            {entra.yaViene.length > 0
              ? `Ese día ya viene: tiene algo a las ${entra.yaViene.join(", ")}.`
              : "Ese día vendría solo por esta mesa."}
          </p>
          {alConfirmar}
          <Botones cancelar={enlace()} />
        </form>
      )}
      {elegido && (
        <form action={cambiarHorario} id="confirmar" className={confirmacion}>
          {ocultos}
          <input type="hidden" name="fecha" value={elegido.fecha} />
          <input type="hidden" name="hora" value={elegido.hora} />
          <h2 className="text-base font-semibold">
            {elegido.fecha === mesa.fecha && elegido.hora === mesa.hora_inicio
              ? "El mismo día y a la misma hora, en otra aula"
              : `Pasar al ${fechaLarga(elegido.fecha)}, a las ${elegido.hora}`}
          </h2>
          <Mesas lista={o.tanda} />
          {elegido.junto ? (
            <p>
              Queda en {elegido.aula.nombre}, junto con {nombreDeMesa(elegido.junto)}.
              <input type="hidden" name="aula_id" value={elegido.aula.id} />
            </p>
          ) : (
            <div className="max-w-xs">
              <label className={etiqueta} htmlFor="c-aula">Aula (las libres a esa hora)</label>
              <select id="c-aula" name="aula_id" defaultValue={elegido.aula.id} className={campo}>
                {elegido.aulas.map((a) => (
                  <option key={a.id} value={a.id}>{a.nombre}{a.id === mesa.aula_id ? " (la de ahora)" : ""}</option>
                ))}
              </select>
            </div>
          )}
          {elegido.dia && !elegido.dia.mismoDia && <p>{quienesVienen(elegido.dia, o.integrantes.length)}</p>}
          {elegido.coincide && (
            <p className="text-amber-800 dark:text-amber-200">
              A esa hora rinde el mismo año y comisión: {elegido.coincide}.
            </p>
          )}
          {alConfirmar}
          <Botones cancelar={enlace()} />
        </form>
      )}

      {/* ------------------------------------------------ Las opciones */}
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <section className={`${tarjeta} ${primeroVocal ? "" : "lg:order-2"}`}>
          <h2 className="flex items-center gap-2 px-5 pt-4 font-semibold">
            <UserPlus className="h-4 w-4 shrink-0" />
            A quién poner de vocal
          </h2>
          <div className="space-y-2 border-b border-zinc-200 px-5 pb-3 pt-1 text-sm text-zinc-500 dark:border-zinc-800 dark:text-zinc-400">
            <p>Docentes de {nombreCorto(mesa.area)} libres a esa hora, primero los que tienen menos vocalías.</p>
            <QuienSale o={o} enlace={enlace} />
          </div>
          {o.posibles.length === 0 ? (
            <p className="px-5 py-4 text-sm">No hay ningún docente de la carrera libre a esa hora.</p>
          ) : (
            <>
              <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {o.posibles.slice(0, VOCALES_A_LA_VISTA).map((v) => <Vocal key={v.clave} v={v} href={enlace({ entra: v.clave }, "#confirmar")} />)}
              </ul>
              {o.posibles.length > VOCALES_A_LA_VISTA && (
                <details className="border-t border-zinc-100 dark:border-zinc-800">
                  <summary className="cursor-pointer px-5 py-3 text-sm font-medium">
                    Ver {o.posibles.length - VOCALES_A_LA_VISTA} más
                  </summary>
                  <ul className="divide-y divide-zinc-100 border-t border-zinc-100 dark:divide-zinc-800 dark:border-zinc-800">
                    {o.posibles.slice(VOCALES_A_LA_VISTA).map((v) => <Vocal key={v.clave} v={v} href={enlace({ entra: v.clave }, "#confirmar")} />)}
                  </ul>
                </details>
              )}
            </>
          )}
        </section>

        <section className={tarjeta}>
          <h2 className="flex items-center gap-2 px-5 pt-4 font-semibold">
            <CalendarClock className="h-4 w-4 shrink-0" />
            A qué hora moverla
          </h2>
          <p className="border-b border-zinc-200 px-5 pb-3 pt-1 text-sm text-zinc-500 dark:border-zinc-800 dark:text-zinc-400">
            Horarios del mismo llamado en que toda la mesa y un aula están libres. En verde, el que menos espera les deja
            a los docentes.
            {o.dias.some((d) => d.horarios.some((h) => h.coincide)) && " Con borde ámbar, a esa hora rinde el mismo año y comisión."}
          </p>
          {o.dias.length === 0 ? (
            <p className="px-5 py-4 text-sm">En las fechas del llamado no hay ningún horario en que estén todos libres.</p>
          ) : (
            <>
              <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {o.dias.slice(0, DIAS_A_LA_VISTA).map((d) => <UnDia key={d.fecha} dia={d} integrantes={o.integrantes.length} enlace={enlace} />)}
              </ul>
              {o.dias.length > DIAS_A_LA_VISTA && (
                <details className="border-t border-zinc-100 dark:border-zinc-800">
                  <summary className="cursor-pointer px-5 py-3 text-sm font-medium">
                    Ver {o.dias.length - DIAS_A_LA_VISTA} {o.dias.length - DIAS_A_LA_VISTA === 1 ? "día" : "días"} más
                  </summary>
                  <ul className="divide-y divide-zinc-100 border-t border-zinc-100 dark:divide-zinc-800 dark:border-zinc-800">
                    {o.dias.slice(DIAS_A_LA_VISTA).map((d) => <UnDia key={d.fecha} dia={d} integrantes={o.integrantes.length} enlace={enlace} />)}
                  </ul>
                </details>
              )}
            </>
          )}
        </section>
      </div>
    </div>
  );
}

const confirmacion =
  "scroll-mt-32 space-y-3 rounded-xl border-2 border-emerald-500 bg-emerald-50 p-5 text-sm dark:border-emerald-700 dark:bg-emerald-950/40";

const presideAlguna = (o: Opciones, c: Cruce) => o.integrantes.find((i) => i.clave === c.persona.clave)?.preside ?? null;

type Enlace = (cambios?: Params, ancla?: string) => string;

function Mesas({ lista }: { lista: Ocurrencia[] }) {
  return (
    <ul className="space-y-0.5">
      {lista.map((m) => (
        <li key={m.id}>
          <span className="font-medium">{nombreDeMesa(m)}</span>
          <span className="text-zinc-600 dark:text-zinc-300">
            {" "}· hoy: {fechaLarga(m.fecha)}, {m.hora_inicio}, {m.aula}
          </span>
        </li>
      ))}
    </ul>
  );
}

function Botones({ cancelar }: { cancelar: string }) {
  return (
    <div className="flex flex-wrap gap-2">
      <button type="submit" className={botonPrimario}>Confirmar el cambio</button>
      <Link href={cancelar} scroll={false} className={botonSecundario}>Elegir otra</Link>
    </div>
  );
}

/** Los que a esa hora figuran en otra aula, y qué se puede hacer desde el otro lado. */
function Cruces({ o, usuario, enlace, vistos }: { o: Opciones; usuario: Usuario; enlace: Enlace; vistos: Vistos }) {
  if (o.cruces.length === 0) {
    return (
      <p className="flex items-start gap-2 text-sm text-zinc-600 dark:text-zinc-300">
        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
        Nadie de la mesa está citado en otra aula a esa hora.
      </p>
    );
  }
  // Los mismos avisos que en Exámenes, para poder dejarlos así también desde acá.
  const avisos = paraRevisar(o.tanda, o.mesas, o.turno, { vistos }).filter((a) => a.tipo === "docente" || a.tipo === "cerca");
  const pendientes = avisos.filter((a) => !a.visto);
  const dejados = avisos.filter((a) => a.visto);
  const conCuales = (lista: Observacion[]) => new Set(lista.flatMap((a) => a.pares.map((p) => p.con?.asignacion_id)));
  const [enPendientes, enDejados] = [conCuales(pendientes), conCuales(dejados)];
  const seDejo = (c: Cruce) => enDejados.has(c.con.asignacion_id) && !enPendientes.has(c.con.asignacion_id);
  const quedoAsi = o.cruces.every(seDejo) ? dejados[0].visto : null;
  const boton = (lista: Observacion[], visto: boolean) => (
    <BotonDeAviso turnoId={o.turno.id} claves={lista.flatMap((a) => a.pares.map((p) => p.clave))} visto={visto} mesa={nombreDeMesa(o.mesa)} />
  );
  // Un renglón por persona y lugar: en la misma mesa se suelen tomar varias materias.
  const grupos = new Map<string, Cruce[]>();
  for (const c of o.cruces) {
    const clave = [c.persona.clave, c.con.aula_id, c.con.hora_inicio].join("|");
    grupos.set(clave, [...(grupos.get(clave) ?? []), c]);
  }
  const grave = o.cruces.some((c) => c.mismaHora);
  return (
    <section
      className={`rounded-xl px-5 py-4 text-sm ${
        quedoAsi
          ? "border border-zinc-200 bg-white shadow-sm dark:border-zinc-800 dark:bg-zinc-900"
          : grave
            ? "border-2 border-red-400 bg-red-50 text-red-950 dark:border-red-700 dark:bg-red-950/40 dark:text-red-100"
            : "border border-amber-300 bg-amber-50 text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100"
      }`}
    >
      <h2 className="flex items-center gap-2 font-semibold">
        {grave ? <AlertTriangle className="h-4 w-4 shrink-0" /> : <Clock className="h-4 w-4 shrink-0" />}
        {grave ? "Hay alguien citado en dos aulas a la misma hora" : "Hay alguien con mesas que se pisan en parte"}
      </h2>
      {quedoAsi && (
        <p className="mt-1 text-zinc-600 dark:text-zinc-300">
          Se decidió dejarlo así: {quedoAsi.usuario}, el {momentoLegible(quedoAsi.ms)}. No aparece entre los avisos.
        </p>
      )}
      {!quedoAsi && grave && o.cruces.some((c) => c.mismaHora && presideAlguna(o, c)) && (
        <p className="mt-1">Como preside, no alcanza con cambiar el vocal: hay que mover una de las dos.</p>
      )}
      <ul className="mt-2 space-y-2">
        {[...grupos.values()].map(([{ persona, con, mismaHora }, ...mas]) => (
          <li key={`${persona.clave}-${con.id}`}>
            <strong className="font-semibold">{persona.nombre}</strong>{" "}
            {{ esta: "preside esta mesa", otra: "preside una de las mesas que se toman juntas", vocal: "es vocal en esta mesa" }[
              presideAlguna(o, { persona, con, mismaHora }) ?? "vocal"
            ]}{" "}
            y también figura en {con.aula} a las {con.hora_inicio}: {nombreDeMesa(con)}
            {mas.length > 0 && `, y ${cuantasMesas(mas.length)} más`}, de {nombreCorto(con.area)}.{" "}
            {!quedoAsi && seDejo({ persona, con, mismaHora }) && "Este ya se decidió dejarlo así. "}
            {!con.examen ? null : puedeArea(usuario, con.area_id) ? (
              <Link href={`/mesas/opciones?mesa=${con.asignacion_id}`} className="font-medium underline underline-offset-2">
                Ver opciones de la otra
              </Link>
            ) : (
              "La otra la maneja su coordinación."
            )}
          </li>
        ))}
      </ul>
      {o.juntar.map((j) => (
        <p key={j.aula.id} className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-zinc-500/30 pt-3">
          <span>Son de la misma carrera: también se pueden tomar juntas, en {j.aula.nombre}.</span>
          <Link
            href={enlace({ fecha: o.mesa.fecha, hora: o.mesa.hora_inicio, aula: String(j.aula.id) }, "#confirmar")}
            className={chico}
          >
            <MoveRight className="h-3.5 w-3.5" />
            Tomarlas juntas
          </Link>
        </p>
      ))}
      {quedoAsi ? (
        <div className="mt-3">{boton(dejados, true)}</div>
      ) : (
        pendientes.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-zinc-500/30 pt-3">
            <span>
              ¿Va a quedar así igual? {pendientes.length > 1 ? "Saca estos avisos, y vuelven solos" : "Saca el aviso, y vuelve solo"} si
              cambia algo de estas mesas.
            </span>
            {boton(pendientes, false)}
          </div>
        )
      )}
    </section>
  );
}

const EN_LETRAS = ["ninguno", "uno", "dos", "tres"];

/** Con cuántos vocales debería estar y con cuántos está: si ya figura uno, «le falta un vocal» solo no se entiende. */
function cuantosFaltan(o: Opciones): string {
  const propia = o.faltanVocales.find((m) => m.asignacion_id === o.mesa.asignacion_id);
  const { tiene, lleva } = propia ?? o.faltanVocales[0];
  const cual = propia ? "esta" : "una de las que se toman juntas";
  if (lleva === 1) return propia ? "La mesa no tiene vocal." : "Una de las mesas que se toman juntas no tiene vocal.";
  const llevan = `Las mesas de ${nombreCorto(o.mesa.area)} llevan ${EN_LETRAS[lleva] ?? lleva} vocales`;
  if (tiene === 0) return `${llevan} y ${cual} no tiene ninguno.`;
  return `${llevan} y ${cual} tiene ${EN_LETRAS[tiene] ?? tiene}: ${lleva - tiene === 1 ? "falta sumar otro" : "faltan dos"}.`;
}

function FaltanVocales({ o, vistos }: { o: Opciones; vistos: Vistos }) {
  if (o.faltanVocales.length === 0) return null;
  const decididas = o.faltanVocales.map((m) => vocalesVistos(m, vistos));
  const quedoAsi = decididas.every(Boolean) ? decididas[0] : null;
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-zinc-600 dark:text-zinc-300">
      <span className="flex items-start gap-2">
        <UserPlus className={`mt-0.5 h-4 w-4 shrink-0 ${quedoAsi ? "text-zinc-500" : "text-amber-600 dark:text-amber-400"}`} />
        {quedoAsi
          ? `${cuantosFaltan(o)} Se decidió dejarla así: ${quedoAsi.usuario}, el ${momentoLegible(quedoAsi.ms)}.`
          : cuantosFaltan(o)}
      </span>
      <BotonDeAviso
        turnoId={o.turno.id}
        claves={o.faltanVocales.map(claveDeVocales)}
        visto={quedoAsi !== null}
        mesa={nombreDeMesa(o.mesa)}
      />
    </div>
  );
}

function QuienSale({ o, enlace }: { o: Opciones; enlace: Enlace }) {
  const alternativas = [
    ...(o.incompletas > 0 ? [{ clave: "nadie", nombre: "nadie, se suma" }] : []),
    ...o.vocales.map((v) => ({ clave: v.clave, nombre: v.nombre })),
  ];
  const actual = o.sale?.clave ?? "nadie";
  if (alternativas.length < 2) {
    return <p className="font-medium text-zinc-700 dark:text-zinc-200">{o.sale ? `En lugar de ${o.sale.nombre}.` : "Se suma: la mesa todavía no tiene vocal."}</p>;
  }
  return (
    <p className="flex flex-wrap items-center gap-1.5">
      <span className="mr-0.5">Sale:</span>
      {alternativas.map((a) => (
        <Link
          key={a.clave}
          href={enlace({ sale: a.clave })}
          scroll={false}
          aria-current={a.clave === actual || undefined}
          className={`${chico} aria-[current]:border-emerald-600 aria-[current]:bg-emerald-50 aria-[current]:text-emerald-900 dark:aria-[current]:border-emerald-500 dark:aria-[current]:bg-emerald-950 dark:aria-[current]:text-emerald-100`}
        >
          {a.nombre}
        </Link>
      ))}
    </p>
  );
}

function Vocal({ v, href }: { v: VocalPosible; href: string }) {
  return (
    <li className="flex items-center gap-3 px-5 py-2.5 text-sm">
      <span className="min-w-0 flex-1">
        <span className="font-medium">{v.nombre}</span> <Reparto de={v} />
        <span className="block text-xs text-zinc-500 dark:text-zinc-400">
          Preside {v.preside} · es vocal en {v.vocal} · le tocarían {v.tocarian}
        </span>
        <span className={`block text-xs ${v.yaViene.length > 0 ? "text-emerald-700 dark:text-emerald-400" : "text-zinc-500 dark:text-zinc-400"}`}>
          {v.yaViene.length > 0 ? `Ya viene ese día (${v.yaViene.join(", ")})` : "Vendría solo por esta mesa"}
        </span>
      </span>
      <Link href={href} aria-label={`Elegir a ${v.nombre}`} className={chico}>Elegir</Link>
    </li>
  );
}

/** Si ese día los docentes ya vienen por otra cosa, o vendrían solo por esta mesa. */
function quienesVienen(d: Dia, integrantes: number): string {
  if (d.soloPorEsta.length === 0) return "Ese día ya vienen todos.";
  if (d.soloPorEsta.length === integrantes && integrantes > 1) return "Ese día vendrían solo por esta mesa.";
  return `${d.soloPorEsta.join(" y ")} ${d.soloPorEsta.length === 1 ? "vendría" : "vendrían"} solo por esta mesa.`;
}

function UnDia({ dia: d, integrantes, enlace }: { dia: Dia; integrantes: number; enlace: Enlace }) {
  return (
    <li className="px-5 py-3 text-sm">
      <p>
        <span className="font-medium">{capitalizar(fechaLarga(d.fecha))}</span>{" "}
        <span className={d.mismoDia || d.soloPorEsta.length === 0 ? "text-emerald-700 dark:text-emerald-400" : "text-zinc-500 dark:text-zinc-400"}>
          · {d.mismoDia ? "el mismo día" : quienesVienen(d, integrantes)}
        </span>
      </p>
      <p className="mt-2 flex flex-wrap gap-1.5">
        {d.horarios.map((h) => (
          <Link
            key={h.hora}
            href={enlace({ fecha: d.fecha, hora: h.hora }, "#confirmar")}
            aria-label={`${fechaLarga(d.fecha)} a las ${h.hora}`}
            title={h.coincide ? `A esa hora: ${h.coincide}` : undefined}
            className={`${botonChico} border py-1.5 tabular-nums ${
              h.hora === d.mejor
                ? "border-emerald-600 bg-emerald-600 text-white hover:bg-emerald-700"
                : h.coincide
                  ? "border-amber-400 hover:bg-amber-50 dark:border-amber-700 dark:hover:bg-amber-950"
                  : "border-zinc-300 hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
            }`}
          >
            {h.hora}
          </Link>
        ))}
      </p>
    </li>
  );
}
