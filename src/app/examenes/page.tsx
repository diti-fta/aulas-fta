import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { CalendarCheck2, ChevronRight, Info, MapPin, Users } from "lucide-react";
import { usuarioActual } from "@/lib/auth";
import { puedeArea } from "@/lib/permisos";
import { baseDeConsulta, mesasPublicas, type MesaPublica, type TurnoPublico } from "@/lib/consulta";
import { mesasDeTurno } from "@/lib/datos";
import { capitalizar, diaYMes, fechaConDia, fechaCorta, fechaLarga, hoy, periodo } from "@/lib/fechas";
import { COOKIE_FILTROS, aniosDeClase, comisionesDe, comisionesEn, comisionesPrincipales, filtroDeComision, nombreCorto, slugCarrera, textoDeAnios } from "@/lib/clases";
import { nombreDeMesa, ordinal } from "@/lib/mesas";
import { publicacionesDe, ultimaFecha, type Llamado } from "@/lib/turnos";
import { NOMBRE } from "@/lib/marca";
import { EncabezadoPublico } from "@/components/EncabezadoPublico";
import { BotonCompartir, BotonImprimir, FormularioConsulta, RecordarFiltros } from "@/components/Clases";
import { SelectQueEnvia } from "@/components/EnvioAutomatico";
import { Notas } from "@/components/Notas";
import { PiePagina } from "@/components/PiePagina";
import { campo } from "@/components/ui";

export const metadata: Metadata = {
  title: "Exámenes finales",
  description: "Las mesas de examen de cada carrera de la Facultad de Turismo y Ambiente (UPC): fechas, aulas y tribunales.",
};
export const dynamic = "force-dynamic";

type Params = Record<string, string | undefined>;

function enlace(params: Record<string, string | null | undefined>): string {
  const datos = new URLSearchParams(Object.entries(params).filter((e): e is [string, string] => Boolean(e[1])));
  return `/examenes${datos.size ? `?${datos}` : ""}`;
}

/**
 * Las mesas de examen que publicó cada carrera, para estudiantes. Como la
 * consulta de clases: es de solo lectura, todo vive en la dirección y se
 * acuerda de la carrera y el año.
 *
 * Con &previa=<turno>, quien tiene la carrera a cargo ve cómo va a quedar un
 * turno que todavía no publicó.
 */
export default async function Examenes({ searchParams }: { searchParams: Promise<Params> }) {
  const p = await searchParams;
  const hoyStr = hoy();

  if (p.carrera === undefined) {
    const [guardada, anioGuardado] = ((await cookies()).get(COOKIE_FILTROS)?.value ?? "").split(":");
    if (guardada && guardada !== "todas") redirect(enlace({ carrera: guardada, anio: anioGuardado }));
  }

  const [{ carreras, turnos }, usuario] = await Promise.all([baseDeConsulta(), usuarioActual()]);
  const carrera = carreras.find((c) => slugCarrera(c.nombre) === p.carrera) ?? null;

  const previa = carrera && puedeArea(usuario, carrera.id) ? turnos.find((t) => String(t.id) === p.previa) ?? null : null;
  const vigentes = previa ? [previa] : turnos.filter((t) => !t.especial && ultimaFecha(t) >= hoyStr);
  const publicadasDe = (areaId: number) => vigentes.filter((t) => t.publicaron.includes(areaId));

  const listas: { turno: TurnoPublico; mesas: MesaPublica[]; notas: string | null }[] = !carrera
    ? []
    : previa
      ? [await comoVaAQuedar(previa, carrera.id)]
      : await Promise.all(publicadasDe(carrera.id).map(async (turno) => ({ turno, ...(await mesasPublicas(turno.id, carrera.id)) })));

  /* ---------- filtros ---------- */
  const todas = listas.flatMap((l) => l.mesas);
  const anios = [...new Set(todas.flatMap(aniosDeClase))].sort();
  const anio = anios.includes(Number(p.anio)) ? Number(p.anio) : null;
  // Lo que no dice el año o la comisión se muestra igual: mejor de más.
  const delAnio = (m: MesaPublica) => {
    const suyos = aniosDeClase(m);
    return !anio || suyos.length === 0 || suyos.includes(anio);
  };
  const comisiones = comisionesPrincipales(todas.filter(delAnio));
  const comision = comisiones.includes(p.comision ?? "") ? p.comision! : null;
  const deComision = comision ? filtroDeComision(todas, comision) : null;
  const seVe = (m: MesaPublica) => delAnio(m) && (!deComision || deComision.seVe(m));
  const hayDeOtras = deComision !== null && todas.some((m) => seVe(m) && deComision.esDeOtra(m));

  const slug = carrera ? slugCarrera(carrera.nombre) : null;
  const elegido = carrera
    ? [nombreCorto(carrera.nombre), anio && `${anio}° año`, comision && `comisión ${comision}`].filter(Boolean).join(", ")
    : "";

  return (
    <div className="flex min-h-screen flex-col">
      {!previa && <RecordarFiltros valor={slug ? `${slug}:${p.anio && /^[1-6]$/.test(p.anio) ? p.anio : ""}` : null} />}
      <EncabezadoPublico
        seccion="examenes"
        conSesion={usuario !== null}
        filtros={new URLSearchParams({ ...(slug && { carrera: slug }), ...(anio && { anio: String(anio) }) }).toString()}
      />

      <main className="mx-auto w-full max-w-3xl flex-1 px-4 pb-10 pt-5 print:hidden">
        {previa && (
          <p className="mb-4 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-100">
            <strong>Vista previa.</strong>{" "}
            {previa.publicaron.includes(carrera!.id)
              ? "Estas mesas ya están publicadas."
              : "Los estudiantes todavía no ven estas mesas."}{" "}
            <Link href={`/mesas?turno=${previa.id}&carrera=${carrera!.id}`} className="font-medium underline underline-offset-2">
              Volver a Exámenes
            </Link>
          </p>
        )}

        <h1 className="text-xl font-semibold">Exámenes finales</h1>
        <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
          {carrera ? "Las fechas, las aulas y quiénes toman cada mesa." : "Elegí tu carrera para ver las mesas."}
        </p>

        {!carrera ? (
          <ul className="mt-4 space-y-2">
            {carreras.map((c) => (
              <li key={c.id}>
                <Link
                  href={enlace({ carrera: slugCarrera(c.nombre) })}
                  className="flex items-center gap-3 rounded-xl border border-zinc-200 bg-white px-4 py-3 shadow-sm transition hover:border-emerald-400 dark:border-zinc-800 dark:bg-zinc-900 dark:hover:border-emerald-700"
                >
                  <span className="min-w-0 flex-1 font-medium">{nombreCorto(c.nombre)}</span>
                  <span className="text-xs text-zinc-500 dark:text-zinc-400">
                    {publicadasDe(c.id).length > 0 ? "Mesas publicadas" : "Sin publicar"}
                  </span>
                  <ChevronRight className="h-4 w-4 text-zinc-400" />
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <>
            <FormularioConsulta key={`${slug}|${anio}|${comision}`} ruta="/examenes" className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-[minmax(0,1fr)_9rem_12rem]">
              {previa && <input type="hidden" name="previa" value={previa.id} />}
              <SelectQueEnvia name="carrera" defaultValue={slug!} aria-label="Carrera" className={`${campo} col-span-2 sm:col-span-1`}>
                {(previa ? [carrera] : carreras).map((c) => (
                  <option key={c.id} value={slugCarrera(c.nombre)}>{nombreCorto(c.nombre)}</option>
                ))}
              </SelectQueEnvia>
              {anios.length > 0 && (
                <SelectQueEnvia name="anio" defaultValue={anio ?? ""} aria-label="Año" className={campo}>
                  <option value="">Todos los años</option>
                  {anios.map((a) => (
                    <option key={a} value={a}>{a}° año</option>
                  ))}
                </SelectQueEnvia>
              )}
              {comisiones.length > 0 && (
                <SelectQueEnvia name="comision" defaultValue={comision ?? ""} aria-label="Comisión" className={campo}>
                  <option value="">Todas las comisiones</option>
                  {comisiones.map((c) => (
                    <option key={c} value={c}>Comisión {c}</option>
                  ))}
                </SelectQueEnvia>
              )}
              <noscript>
                <button type="submit">Buscar</button>
              </noscript>
            </FormularioConsulta>

            {hayDeOtras && (
              <p className="mt-3 flex items-start gap-2 text-sm text-zinc-600 dark:text-zinc-300">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <span>
                  Hay materias que se dividen de otra forma y no tienen comisión {comision}. Aparecen todas sus mesas:
                  buscá la tuya.
                </span>
              </p>
            )}

            {listas.length === 0 && (
              <div className="mt-6 rounded-xl border border-dashed border-zinc-300 px-4 py-8 text-center dark:border-zinc-700">
                <p className="font-medium text-zinc-700 dark:text-zinc-300">
                  {nombreCorto(carrera.nombre)} no tiene mesas de examen publicadas por ahora.
                </p>
                <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
                  Cuando la carrera las publique, van a aparecer acá.
                </p>
              </div>
            )}

            {listas.map(({ turno, mesas, notas }) => (
              <section key={turno.id} className="mt-6">
                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                  <h2 className="text-lg font-semibold">{turno.nombre}</h2>
                  <div className="-mr-2 flex flex-wrap">
                    <BotonImprimir />
                    <BotonCompartir
                      ruta={enlace({ carrera: slug, anio: anio ? String(anio) : null, comision })}
                      titulo={`Mesas de examen de ${elegido} · ${NOMBRE}`}
                    />
                  </div>
                </div>
                {turno.llamados.map((l) => (
                  <EnPantalla key={l.id} llamado={l} mesas={mesas.filter((m) => m.llamado_id === l.id && seVe(m))} hoyStr={hoyStr} />
                ))}
                {notas && (
                  <div className="mt-6 rounded-xl border border-zinc-200 bg-white p-4 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
                    <h2 className="mb-2 font-semibold">Información de la carrera</h2>
                    <Notas texto={notas} />
                  </div>
                )}
              </section>
            ))}
          </>
        )}
      </main>

      {listas.map(({ turno, mesas, notas }) => (
        <EnPapel
          key={turno.id}
          turno={turno}
          titulo={`${nombreCorto(carrera!.nombre)}${anio ? `, ${anio}° año` : ""}${comision ? `, comisión ${comision}` : ""}`}
          mesas={mesas.filter(seVe)}
          notas={notas}
          hoyStr={hoyStr}
        />
      ))}

      <PiePagina />
    </div>
  );
}

/** La vista previa: lo que se vería al publicar. No pasa por la caché, que guarda solo lo publicado. */
async function comoVaAQuedar(turno: TurnoPublico, areaId: number) {
  const [mesas, publicaciones] = await Promise.all([mesasDeTurno(turno.id, areaId), publicacionesDe(turno.id)]);
  return { turno, mesas: mesas.filter((m) => m.publica_marcada), notas: publicaciones.get(areaId)?.notas ?? null };
}

function estadoDeInscripcion(l: Llamado, hoyStr: string): { texto: string; abierta: boolean } | null {
  if (!l.inscripcion_desde || !l.inscripcion_hasta) return null;
  if (hoyStr < l.inscripcion_desde) return { texto: `Inscripción ${periodo(l.inscripcion_desde, l.inscripcion_hasta)}`, abierta: false };
  if (hoyStr <= l.inscripcion_hasta) return { texto: `Inscripción abierta hasta el ${diaYMes(l.inscripcion_hasta)}`, abierta: true };
  return { texto: `La inscripción cerró el ${diaYMes(l.inscripcion_hasta)}`, abierta: false };
}

function EnPantalla({ llamado: l, mesas, hoyStr }: { llamado: Llamado; mesas: MesaPublica[]; hoyStr: string }) {
  const inscripcion = estadoDeInscripcion(l, hoyStr);
  const termino = l.mesas_hasta < hoyStr;
  const fechas = [...new Set(mesas.map((m) => m.fecha))];

  return (
    <details open={!termino} className="group mt-4">
      <summary className="flex cursor-pointer flex-wrap items-center gap-x-3 gap-y-1 rounded-xl bg-zinc-100 px-4 py-3 dark:bg-zinc-800">
        <ChevronRight className="h-4 w-4 shrink-0 text-zinc-400 transition group-open:rotate-90" />
        <span className="font-semibold">{ordinal(l.numero)} llamado</span>
        {inscripcion && (
          <span
            className={`inline-flex items-center gap-1.5 text-sm ${
              inscripcion.abierta
                ? "rounded-full bg-emerald-600 px-2.5 py-0.5 font-medium text-white"
                : "text-zinc-600 dark:text-zinc-300"
            }`}
          >
            <CalendarCheck2 className="h-3.5 w-3.5 shrink-0" />
            {inscripcion.texto}
          </span>
        )}
        <span className="w-full pl-7 text-sm text-zinc-500 sm:ml-auto sm:w-auto sm:pl-0 dark:text-zinc-400">
          Mesas {periodo(l.mesas_desde, l.mesas_hasta)}
        </span>
      </summary>

      {mesas.length === 0 && (
        <p className="px-1 pt-3 text-sm text-zinc-500 dark:text-zinc-400">No hay mesas con esos filtros.</p>
      )}
      <div className="mt-3 space-y-5">
        {fechas.map((f) => (
          <section key={f} aria-label={capitalizar(fechaLarga(f))}>
            <h3 className="mb-2 flex items-center gap-2 font-semibold">
              {capitalizar(fechaLarga(f))}
              {f === hoyStr && (
                <span className="rounded-full bg-emerald-600 px-2 py-0.5 text-[11px] uppercase tracking-wide text-white">Hoy</span>
              )}
            </h3>
            <ul className="space-y-2">
              {mesas.filter((m) => m.fecha === f).map((m) => (
                <Mesa key={m.id} m={m} paso={f < hoyStr} />
              ))}
            </ul>
          </section>
        ))}
      </div>
    </details>
  );
}

function Mesa({ m, paso }: { m: MesaPublica; paso: boolean }) {
  const suspendida = m.estado === "cancelada";
  const anios = aniosDeClase(m);
  const detalle = [anios.length > 0 && textoDeAnios(anios), m.comision && `Com. ${m.comision}`].filter(Boolean);
  const mesa = [m.docente, m.acompanantes].filter(Boolean);
  return (
    <li
      className={`grid grid-cols-[3.25rem_minmax(0,1fr)] gap-x-3 gap-y-1.5 rounded-xl border bg-white p-3 shadow-sm sm:grid-cols-[3.5rem_minmax(0,1fr)_minmax(0,11rem)] dark:bg-zinc-900 ${
        suspendida ? "border-red-200 dark:border-red-900/70" : "border-zinc-200 dark:border-zinc-800"
      } ${paso ? "opacity-60" : ""}`}
    >
      <p className="row-span-2 font-semibold tabular-nums sm:row-span-1">{m.hora_inicio}</p>
      <div className="min-w-0">
        <p className={`font-semibold leading-snug ${suspendida ? "text-zinc-500 line-through dark:text-zinc-400" : ""}`}>
          {nombreDeMesa({ ...m, comision: null })}
        </p>
        {detalle.length > 0 && <p className="mt-0.5 text-sm text-zinc-600 dark:text-zinc-400">{detalle.join(" · ")}</p>}
        {mesa.length > 0 && (
          <p className="mt-0.5 flex items-start gap-1.5 text-sm text-zinc-500 dark:text-zinc-400">
            <Users className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{mesa.join("; ")}</span>
          </p>
        )}
        {m.observaciones && <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-300">{m.observaciones}</p>}
      </div>
      <p
        className={`flex min-w-0 items-start gap-1.5 font-semibold ${
          suspendida ? "text-zinc-500 line-through dark:text-zinc-400" : "text-emerald-700 dark:text-emerald-300"
        }`}
      >
        <MapPin className="mt-0.5 h-4 w-4 shrink-0" />
        <span className="min-w-0">{m.aula}</span>
      </p>
      {suspendida && (
        <p className="col-span-full rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800 dark:bg-red-950/50 dark:text-red-200">
          <span className="font-semibold">Suspendida</span>
          {m.motivo ? `: ${m.motivo}` : "."}
        </p>
      )}
    </li>
  );
}

/** La versión para imprimir o guardar en PDF: tablas por año y comisión, como las listas de siempre. */
function EnPapel({
  turno,
  titulo,
  mesas,
  notas,
  hoyStr,
}: {
  turno: TurnoPublico;
  titulo: string;
  mesas: MesaPublica[];
  notas: string | null;
  hoyStr: string;
}) {
  // Si hay mesas para varias comisiones juntas, o materias que se dividen de otra forma,
  // una tabla por año y la comisión va en cada renglón.
  const enElRenglon =
    mesas.some((m) => comisionesDe(m.comision).length > 1) ||
    comisionesPrincipales(mesas).length < comisionesEn(mesas).length;
  const grupo = (m: MesaPublica) => {
    const anios = aniosDeClase(m);
    return [anios.length > 0 ? textoDeAnios(anios) : "sin año indicado", !enElRenglon && m.comision && `comisión ${m.comision}`].filter(Boolean).join(", ");
  };
  const grupos = [...new Set(mesas.map(grupo))].sort((a, b) => a.localeCompare(b, "es"));
  const celda = "border border-zinc-400 px-1.5 py-1 align-top";

  return (
    <div className="hidden bg-white text-[10pt] leading-snug text-black print:block [&_*]:!text-black">
      <h1 className="text-[15pt] font-bold">Mesas de examen: {titulo}</h1>
      <p>Facultad de Turismo y Ambiente, Universidad Provincial de Córdoba. {turno.nombre}.</p>
      <p className="mt-0.5 text-[8.5pt]">
        Impreso desde {NOMBRE} el {fechaCorta(hoyStr)}. Las mesas pueden cambiar: antes de ir, revisalas en la app.
      </p>
      {turno.llamados.map((l) =>
        grupos.map((g) => {
          const filas = mesas.filter((m) => m.llamado_id === l.id && grupo(m) === g);
          if (filas.length === 0) return null;
          return (
            <table key={`${l.id}-${g}`} className="mt-4 w-full table-fixed border-collapse">
              <colgroup>
                {["11%", "8%", "34%", "20%", "27%"].map((ancho, i) => (
                  <col key={i} style={{ width: ancho }} />
                ))}
              </colgroup>
              <thead>
                <tr>
                  <th colSpan={5} className="pb-1 text-left text-[11pt]">
                    {ordinal(l.numero)} llamado, {g}
                    {l.inscripcion_desde && l.inscripcion_hasta && (
                      <span className="font-normal"> · inscripción {periodo(l.inscripcion_desde, l.inscripcion_hasta)}</span>
                    )}
                  </th>
                </tr>
                <tr className="text-left">
                  {["Fecha", "Hora", "Materia", "Aula", "Mesa examinadora"].map((t) => (
                    <th key={t} className={celda}>{t}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filas.map((m) => (
                  <tr key={m.id} className="break-inside-avoid">
                    <td className={`${celda} whitespace-nowrap`}>{fechaConDia(m.fecha)}</td>
                    <td className={celda}>{m.hora_inicio}</td>
                    <td className={celda}>
                      {nombreDeMesa({ ...m, comision: null })}
                      {enElRenglon && m.comision && ` (com. ${m.comision})`}
                      {m.estado === "cancelada" && <strong> (suspendida)</strong>}
                      {m.observaciones && <span className="block text-[8.5pt]">{m.observaciones}</span>}
                    </td>
                    <td className={celda}>{m.aula}</td>
                    <td className={celda}>{[m.docente, m.acompanantes].filter(Boolean).join("; ")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          );
        })
      )}
      {notas && (
        <div className="mt-5">
          <h2 className="text-[11pt] font-bold">Información de la carrera</h2>
          <Notas texto={notas} />
        </div>
      )}
    </div>
  );
}
