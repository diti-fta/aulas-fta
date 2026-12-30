import type { Metadata } from "next";
import { AlertTriangle, Building2, CheckCircle2, Clock, LogIn, MapPin, Users } from "lucide-react";
import { sql } from "@/lib/db";
import { capitalizar, fechaLarga } from "@/lib/fechas";
import { cuantasMesas, nombreDeMesa, personasDe } from "@/lib/mesas";
import {
  docenteQueEntro,
  faltaResponder,
  pideGoogle,
  propuestaDelToken,
  verPropuesta,
  versionDe,
  type MesaDeDocente,
  type Propuesta,
} from "@/lib/propuestas";
import { momentoLegible } from "@/lib/registro";
import { NOMBRE } from "@/lib/marca";
import { Aviso } from "@/components/Aviso";
import { BotonTema } from "@/components/BotonTema";
import { MotivoDeCambio, RespuestaDeMesa } from "@/components/RespuestaDeMesa";
import { PiePagina } from "@/components/PiePagina";
import { botonPrimario, botonSecundario, tarjeta } from "@/components/ui";
import { responder } from "./acciones";

export const metadata: Metadata = {
  title: "Tus mesas de examen",
  // El enlace es personal: ni buscadores ni otras páginas tienen que verlo.
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};
export const dynamic = "force-dynamic";

type Props = { params: Promise<{ token: string }>; searchParams: Promise<Record<string, string | undefined>> };

/**
 * Lo que ve un docente al abrir el enlace de su correo: sus mesas de una
 * carrera en un turno, para aceptarlas o pedir un cambio. No tiene cuenta en
 * la app: muestra quién es con su cuenta de Google de la universidad.
 */
export default async function PropuestaDeMesas({ params, searchParams }: Props) {
  const { token } = await params;
  const sp = await searchParams;
  const p = await propuestaDelToken(token);

  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-950">
        <div className="mx-auto flex max-w-2xl items-center justify-between gap-3 px-4 py-3">
          <span className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-600 text-white">
              <Building2 className="h-5 w-5" />
            </span>
            <span className="leading-tight">
              <span className="block text-sm font-semibold tracking-wide">{NOMBRE}</span>
              <span className="block text-[11px] text-zinc-500 dark:text-zinc-400">Facultad de Turismo y Ambiente</span>
            </span>
          </span>
          <BotonTema />
        </div>
      </header>
      <main className="mx-auto w-full max-w-2xl flex-1 px-4 pb-10 pt-6">
        <Aviso aviso={sp.aviso} tipo={sp.tipo} />
        {p ? (
          <Contenido p={p} token={token} />
        ) : (
          <div className={`${tarjeta} p-6 text-sm`}>
            <h1 className="text-lg font-semibold">Este enlace no sirve</h1>
            <p className="mt-2 text-zinc-600 dark:text-zinc-300">
              Puede que haya quedado cortado al copiarlo o que la propuesta ya no exista. Probá con el botón del correo o
              escribile a la coordinación de la carrera.
            </p>
          </div>
        )}
      </main>
      <PiePagina />
    </div>
  );
}

async function Contenido({ p, token }: { p: Propuesta; token: string }) {
  const quien = await docenteQueEntro();
  const v = await verPropuesta(p);
  const encabezado = (
    <div>
      <h1 className="text-xl font-semibold">Tus mesas de examen</h1>
      <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
        {v.carrera} · {v.turno}
      </p>
    </div>
  );

  if (pideGoogle(p) && quien !== p.email) {
    return (
      <div className="space-y-5">
        {encabezado}
        <div className={`${tarjeta} space-y-4 p-6 text-sm`}>
          {quien && (
            <p className="rounded-lg bg-amber-50 px-3 py-2 text-amber-950 dark:bg-amber-950/50 dark:text-amber-100">
              Entraste con <strong>{quien}</strong>, pero esta propuesta es para otra cuenta.
            </p>
          )}
          <p>
            Para ver tus mesas y responder, entrá con <strong>{p.email}</strong>. Así queda registrado que respondiste vos.
          </p>
          {/* No un <Link>: la ruta redirige a Google. */}
          <a href={`/propuesta/${token}/entrar`} className={botonPrimario}>
            <LogIn className="h-4 w-4" />
            Entrar con mi cuenta de la universidad
          </a>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            {NOMBRE} solo recibe tu dirección de correo. No necesitás crear una cuenta ni otra contraseña.
          </p>
        </div>
      </div>
    );
  }

  if (p.visto_ms === null) await sql`UPDATE propuestas SET visto_at = NOW() WHERE id = ${p.id} AND visto_at IS NULL`;
  const faltan = v.mesas.filter(faltaResponder);
  const respondidas = v.mesas.filter((m) => !faltaResponder(m));
  const abierta = !v.cerrada;

  return (
    <div className="space-y-5">
      {encabezado}
      {p.prueba && (
        <p className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-100">
          <strong>Es una prueba.</strong> Muestra las mesas de {p.nombre}. Lo que respondas acá no cuenta.
        </p>
      )}
      <p className="text-sm text-zinc-700 dark:text-zinc-300">
        Hola, {p.nombre}.{" "}
        {v.mesas.length === 0
          ? "Hoy no figurás en ninguna mesa de esta carrera para este turno, así que no hace falta que respondas."
          : v.cerrada
            ? `El plazo para responder terminó el ${fechaLarga(v.plazo!)}. Si necesitás un cambio, escribile a la coordinación${p.responder_a ? ` (${p.responder_a})` : ""}.`
            : faltan.length === 0
              ? "Ya respondiste todas tus mesas. Gracias."
              : `La coordinación te propone ${cuantasMesas(v.mesas.length)}. ${
                  faltan.length < v.mesas.length ? `Te ${faltan.length === 1 ? "falta" : "faltan"} responder ${faltan.length}. ` : ""
                }${v.plazo ? `Podés responder hasta el ${fechaLarga(v.plazo)} inclusive.` : ""}`}
      </p>

      {faltan.length > 0 && (
        <form action={responder} className="space-y-3">
          <input type="hidden" name="token" value={token} />
          {abierta && faltan.length > 1 && (
            <div className={`${tarjeta} flex flex-wrap items-center justify-between gap-3 p-4 text-sm`}>
              <span>
                ¿Te sirven todas como están?
                <span className="block text-xs text-zinc-500 dark:text-zinc-400">
                  Al aceptarlas te comprometés a estar en cada una ese día y en ese horario.
                </span>
              </span>
              <button type="submit" name="todas" value="si" formNoValidate className={botonPrimario}>
                <CheckCircle2 className="h-4 w-4" />
                Aceptar las {faltan.length}
              </button>
            </div>
          )}
          <ul className="space-y-3">
            {faltan.map((m) => (
              <Mesa key={m.mesa.id} m={m}>
                {abierta && (
                  <>
                    <input type="hidden" name={`v-${m.mesa.asignacion_id}`} value={versionDe(m.mesa)} />
                    <RespuestaDeMesa id={m.mesa.asignacion_id} />
                  </>
                )}
              </Mesa>
            ))}
          </ul>
          {abierta && (
            <div className="space-y-2">
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Al aceptar una mesa te comprometés a estar ese día en ese horario. El aula puede cambiar. La respuesta queda
                registrada con la fecha y la hora, y te llega una copia por correo.
              </p>
              <button type="submit" className={faltan.length > 1 ? botonSecundario : botonPrimario}>
                {faltan.length > 1 ? "Enviar lo que marqué" : "Enviar mi respuesta"}
              </button>
            </div>
          )}
        </form>
      )}

      {respondidas.length > 0 && (
        <section className="space-y-3">
          {faltan.length > 0 && <h2 className="pt-2 text-sm font-semibold">Ya respondidas</h2>}
          <ul className="space-y-3">
            {respondidas.map((m) => (
              <Mesa key={m.mesa.id} m={m}>
                {abierta && (
                  <details className="mt-3 text-sm">
                    <summary className="cursor-pointer text-zinc-600 underline underline-offset-2 dark:text-zinc-300">
                      {m.estado === "aceptada" ? "Me surgió un problema con esta fecha" : "Al final puedo: aceptar la fecha propuesta"}
                    </summary>
                    <form action={responder} className="mt-3 space-y-3">
                      <input type="hidden" name="token" value={token} />
                      <input type="hidden" name={`v-${m.mesa.asignacion_id}`} value={versionDe(m.mesa)} />
                      <input type="hidden" name={`r-${m.mesa.asignacion_id}`} value={m.estado === "aceptada" ? "cambio" : "acepta"} />
                      {m.estado === "aceptada" && <MotivoDeCambio id={m.mesa.asignacion_id} />}
                      <button type="submit" className={botonSecundario}>
                        {m.estado === "aceptada" ? "Pedir el cambio" : "Aceptar"}
                      </button>
                    </form>
                  </details>
                )}
              </Mesa>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function Mesa({ m, children }: { m: MesaDeDocente; children?: React.ReactNode }) {
  const { mesa, preside, estado, respuesta } = m;
  return (
    <li className={`${tarjeta} p-4 text-sm`}>
      <p className="text-base font-semibold">
        {capitalizar(fechaLarga(mesa.fecha))}, {mesa.hora_inicio} a {mesa.hora_fin}
      </p>
      <p className="mt-0.5 font-medium">{nombreDeMesa(mesa)}</p>
      <p className="mt-1.5 flex items-center gap-1.5 text-zinc-600 dark:text-zinc-300">
        <MapPin className="h-3.5 w-3.5 shrink-0" />
        {mesa.aula}
      </p>
      <p className="mt-0.5 flex items-start gap-1.5 text-zinc-600 dark:text-zinc-300">
        <Users className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        <span>
          {preside ? "Presidís la mesa." : "Integrás la mesa."} {personasDe(mesa.docente, mesa.acompanantes).join("; ")}
        </span>
      </p>
      {estado === "aceptada" && (
        <p className="mt-2 flex items-center gap-1.5 font-medium text-emerald-700 dark:text-emerald-400">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          Aceptada el {momentoLegible(respuesta!.momento_ms)}
        </p>
      )}
      {estado === "cambio" && (
        <p className="mt-2 text-amber-800 dark:text-amber-300">
          <span className="flex items-center gap-1.5 font-medium">
            <Clock className="h-4 w-4 shrink-0" />
            Pediste un cambio el {momentoLegible(respuesta!.momento_ms)}. La coordinación todavía no contestó.
          </span>
          <span className="mt-0.5 block whitespace-pre-line">«{respuesta!.motivo}»</span>
        </p>
      )}
      {estado === "distinta" && (
        <p className="mt-2 flex items-start gap-1.5 text-amber-800 dark:text-amber-300">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            Cambió desde tu respuesta: era el {fechaLarga(respuesta!.fecha)}, de {respuesta!.hora_inicio} a {respuesta!.hora_fin}.
          </span>
        </p>
      )}
      {estado === "pendiente" && respuesta && (
        <p className="mt-2 rounded-lg bg-zinc-100 px-3 py-2 dark:bg-zinc-800">
          Habías pedido un cambio. La coordinación contestó: «{respuesta.resolucion}»
        </p>
      )}
      {children}
    </li>
  );
}
