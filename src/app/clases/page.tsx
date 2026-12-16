import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { Building2, CalendarRange, ChevronLeft, ChevronRight, MapPin, Search } from "lucide-react";
import { isAdmin } from "@/lib/auth";
import { feriadosEntre, listarAreas, listarMaterias, ocurrenciasEntre, titulo, type Ocurrencia } from "@/lib/datos";
import {
  ahora,
  capitalizar,
  diaSemana,
  diaYMes,
  diasEntre,
  esFecha,
  fechaCorta,
  fechaLarga,
  hoy,
  lunesDe,
  minutos,
  sumarDias,
} from "@/lib/fechas";
import {
  COOKIE_FILTROS,
  MAX_DIAS,
  aniosDeClase,
  nombreCorto,
  normalizar,
  sinMarcaDeAnio,
  slugCarrera,
  textoDeAnios,
} from "@/lib/clases";
import { BotonTema } from "@/components/BotonTema";
import { SelectQueEnvia } from "@/components/EnvioAutomatico";
import { BotonCompartir, FormularioConsulta, RecordarFiltros } from "@/components/Clases";
import { botonPrimario, botonSecundario, campo, etiqueta } from "@/components/ui";

export const metadata: Metadata = {
  title: "Clases",
  description: "Dónde y cuándo se dicta cada clase de la Facultad de Turismo y Ambiente (UPC).",
};
export const dynamic = "force-dynamic";

type Params = Record<string, string | undefined>;
type Filtros = Record<string, string | null | undefined>;

/** Una dirección de /clases sin parámetros vacíos. */
function enlace(params: Filtros): string {
  const datos = new URLSearchParams(
    Object.entries(params).filter((e): e is [string, string] => typeof e[1] === "string" && e[1] !== "")
  );
  return `/clases${datos.size ? `?${datos}` : ""}`;
}

/**
 * La consulta pública de clases, para estudiantes y pensada primero para el
 * celular: carrera, año, un buscador y cualquier fecha o rango (hasta
 * MAX_DIAS días). Es solo lectura: no hay acciones de servidor.
 *
 * Todo vive en la dirección (?carrera=hoteleria&anio=2&desde=…&hasta=…&q=…),
 * así un enlace por carrera y año sirve para un QR o para mandar por los
 * grupos. Sin fechas muestra el día en que se abre.
 */
export default async function Clases({ searchParams }: { searchParams: Promise<Params> }) {
  const p = await searchParams;
  const hoyStr = hoy();

  // Sin carrera en la dirección: la que recuerde este teléfono, si hay una.
  if (p.carrera === undefined) {
    const [carreraGuardada, anioGuardado] = ((await cookies()).get(COOKIE_FILTROS)?.value ?? "").split(":");
    if (carreraGuardada) {
      redirect(enlace({ carrera: carreraGuardada, anio: anioGuardado, desde: p.desde, hasta: p.hasta, q: p.q }));
    }
  }

  const [areas, materias, admin] = await Promise.all([listarAreas(true), listarMaterias(true), isAdmin()]);
  // Por nombre corto: «TU en …» manda a la Licenciatura primera.
  const carreras = areas
    .filter((a) => a.tipo === "carrera")
    .sort((a, b) => nombreCorto(a.nombre).localeCompare(nombreCorto(b.nombre), "es"));
  const carrera = carreras.find((c) => slugCarrera(c.nombre) === p.carrera) ?? null;
  const slug = carrera ? slugCarrera(carrera.nombre) : null;
  const pedido = Number(p.anio);
  const anio = Number.isInteger(pedido) && pedido >= 1 && pedido <= 6 ? pedido : null;
  const texto = (p.q ?? "").trim().slice(0, 80);

  // Los años que tiene la carrera elegida (o todas) según su plan.
  const anios = [
    ...new Set(
      materias
        .filter((m) => !carrera || m.area_id === carrera.id)
        .map((m) => m.anio)
        .filter((a): a is number => a !== null)
    ),
  ];
  if (anios.length === 0) anios.push(1, 2, 3);
  if (anio && !anios.includes(anio)) anios.push(anio);
  anios.sort((a, b) => a - b);

  /* ---------- fechas ---------- */

  let desde = esFecha(p.desde) ? p.desde : hoyStr;
  let hasta = esFecha(p.hasta) ? p.hasta : desde;
  if (hasta < desde) [desde, hasta] = [hasta, desde];
  const recortado = diasEntre(desde, hasta) >= MAX_DIAS;
  if (recortado) hasta = sumarDias(desde, MAX_DIAS - 1);
  const largo = diasEntre(desde, hasta) + 1;
  const fechasEnLaDireccion = Boolean(p.desde || p.hasta);

  const [usos, feriados] = await Promise.all([ocurrenciasEntre({ desde, hasta }), feriadosEntre(desde, hasta)]);

  /* ---------- filtros ---------- */

  const buscado = normalizar(texto);
  const visibles = usos.filter((u) => {
    // Las reservas internas no son para estudiantes, mire quien mire.
    if (!u.publica) return false;
    if (carrera && u.area_id !== carrera.id) return false;
    if (anio) {
      // Lo que no dice el año se muestra igual: mejor de más que perderse una clase.
      const deLaClase = aniosDeClase(u);
      if (deLaClase.length > 0 && !deLaClase.includes(anio)) return false;
    }
    if (buscado) {
      const donde = normalizar(
        [u.materia, u.actividad, u.comision, u.docente, u.aula, u.area].filter(Boolean).join(" ")
      );
      if (!donde.includes(buscado)) return false;
    }
    return true;
  });

  const porDia = new Map<string, Ocurrencia[]>();
  for (const u of visibles) {
    const lista = porDia.get(u.fecha);
    if (lista) lista.push(u);
    else porDia.set(u.fecha, [u]);
  }
  // Los domingos solo aparecen si se pidió ese día o si tienen algo cargado.
  const dias: string[] = [];
  for (let f = desde; f <= hasta; f = sumarDias(f, 1)) {
    if (largo === 1 || porDia.has(f) || diaSemana(f) !== 7) dias.push(f);
  }

  /* ---------- enlaces ---------- */

  // Lo que se conserva al cambiar de fecha. La carrera va solo si ya estaba
  // en la dirección: «todas» también cuenta como elección.
  const filtros: Filtros = {
    carrera: p.carrera !== undefined ? slug ?? "todas" : undefined,
    anio: anio ? String(anio) : undefined,
    q: texto || undefined,
  };
  const rango = (d: string, h: string): Filtros =>
    d === hoyStr && h === hoyStr ? {} : { desde: d, hasta: h === d ? undefined : h };

  // El domingo, «esta semana» ya es la que empieza mañana.
  const lunes = diaSemana(hoyStr) === 7 ? sumarDias(hoyStr, 1) : lunesDe(hoyStr);
  const manana = sumarDias(hoyStr, 1);
  // «corto» es lo que entra en un celular de 360 px sin desplazar la fila.
  const atajos = [
    { texto: "Hoy", corto: "Hoy", desde: hoyStr, hasta: hoyStr },
    { texto: "Mañana", corto: "Mañana", desde: manana, hasta: manana },
    { texto: "Esta semana", corto: "Esta semana", desde: lunes, hasta: sumarDias(lunes, 5) },
    { texto: "Próxima semana", corto: "Próxima", desde: sumarDias(lunes, 7), hasta: sumarDias(lunes, 12) },
  ];

  // Anterior y siguiente: de a un día (salteando el domingo), de a una semana
  // si se está mirando de lunes a sábado, o del largo del rango elegido.
  const mover = (dir: 1 | -1): Filtros => {
    if (largo === 1) {
      let f = sumarDias(desde, dir);
      if (diaSemana(f) === 7) f = sumarDias(f, dir);
      return rango(f, f);
    }
    const paso = largo === 6 && diaSemana(desde) === 1 ? 7 : largo;
    return rango(sumarDias(desde, dir * paso), sumarDias(hasta, dir * paso));
  };

  const horaActual = ahora();
  const descripcion = [
    carrera ? nombreCorto(carrera.nombre) : "Todas las carreras",
    anio ? `${anio}° año` : null,
    texto ? `«${texto}»` : null,
  ]
    .filter(Boolean)
    .join(" · ");
  const cantidad = visibles.length;

  return (
    <div className="flex min-h-screen flex-col">
      <RecordarFiltros valor={p.carrera !== undefined ? `${slug ?? "todas"}:${anio ?? ""}` : null} />

      <header className="border-b border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-950">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-3">
          <Link href="/clases" className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-600 text-white">
              <Building2 className="h-5 w-5" />
            </span>
            <span className="min-w-0 leading-tight">
              <span className="block text-sm font-semibold">Aulas FTA</span>
              <span className="block truncate text-xs text-zinc-500 dark:text-zinc-400">
                Facultad de Turismo y Ambiente · UPC
              </span>
            </span>
          </Link>
          <div className="flex shrink-0 items-center gap-1">
            <BotonTema />
            {admin ? (
              <Link
                href="/agenda"
                className="rounded-lg px-2 py-1.5 text-xs text-zinc-500 transition hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
              >
                Gestión
              </Link>
            ) : (
              <Link
                href="/ingresar"
                className="rounded-lg px-2 py-1.5 text-xs text-zinc-500 transition hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
              >
                Ingresar (gestión)
              </Link>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl flex-1 px-4 pb-10 pt-5">
        <h1 className="text-xl font-semibold">¿Dónde tengo clase?</h1>
        <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
          Elegí tu carrera y tu año: quedan guardados para la próxima vez.
        </p>

        {/* La clave hace que los campos se rearmen con lo que dice la dirección
            cuando se llega por un enlace y no por el formulario. */}
        <FormularioConsulta key={`${slug}|${anio}|${texto}`} className="mt-4 space-y-2">
          {fechasEnLaDireccion && (
            <>
              <input type="hidden" name="desde" value={desde} />
              {hasta !== desde && <input type="hidden" name="hasta" value={hasta} />}
            </>
          )}
          <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,9rem)] gap-2">
            <SelectQueEnvia name="carrera" defaultValue={slug ?? "todas"} aria-label="Carrera" className={campo}>
              <option value="todas">Todas las carreras</option>
              {carreras.map((c) => (
                <option key={c.id} value={slugCarrera(c.nombre)}>
                  {nombreCorto(c.nombre)}
                </option>
              ))}
            </SelectQueEnvia>
            <SelectQueEnvia name="anio" defaultValue={anio ? String(anio) : ""} aria-label="Año" className={campo}>
              <option value="">Todos los años</option>
              {anios.map((a) => (
                <option key={a} value={a}>
                  {a}° año
                </option>
              ))}
            </SelectQueEnvia>
          </div>
          <div className="flex gap-2">
            <div className="relative min-w-0 flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
              <input
                type="search"
                name="q"
                defaultValue={texto}
                maxLength={80}
                enterKeyHint="search"
                placeholder="Materia, docente o aula"
                aria-label="Buscar materia, docente o aula"
                className={`${campo} pl-9`}
              />
            </div>
            <button type="submit" className={botonSecundario}>
              Buscar
            </button>
          </div>
        </FormularioConsulta>

        {/* ---------- fechas ---------- */}
        <div className="mt-4 space-y-3">
          <nav aria-label="Fechas" className="-mx-4 flex gap-1.5 overflow-x-auto px-4 [scrollbar-width:none]">
            {atajos.map((a) => {
              const activo = a.desde === desde && a.hasta === hasta;
              return (
                <Link
                  key={a.texto}
                  href={enlace({ ...filtros, ...rango(a.desde, a.hasta) })}
                  aria-current={activo ? "page" : undefined}
                  aria-label={a.texto}
                  className={`shrink-0 rounded-full border px-2.5 py-1.5 text-sm font-medium transition sm:px-3 ${
                    activo
                      ? "border-emerald-600 bg-emerald-600 text-white dark:border-emerald-500 dark:bg-emerald-600"
                      : "border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
                  }`}
                >
                  <span className="sm:hidden">{a.corto}</span>
                  <span className="hidden sm:inline">{a.texto}</span>
                </Link>
              );
            })}
          </nav>

          <div className="flex items-center gap-2">
            <Link
              href={enlace({ ...filtros, ...mover(-1) })}
              className={`${botonSecundario} px-2.5`}
              aria-label={largo === 1 ? "Día anterior" : "Fechas anteriores"}
            >
              <ChevronLeft className="h-4 w-4" />
            </Link>
            <p className="min-w-0 flex-1 text-center text-sm font-semibold sm:text-base">
              {etiquetaDeRango(desde, hasta, hoyStr)}
            </p>
            <Link
              href={enlace({ ...filtros, ...mover(1) })}
              className={`${botonSecundario} px-2.5`}
              aria-label={largo === 1 ? "Día siguiente" : "Fechas siguientes"}
            >
              <ChevronRight className="h-4 w-4" />
            </Link>
          </div>

          <details className="group rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
            <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2 text-sm font-medium text-zinc-700 dark:text-zinc-300 [&::-webkit-details-marker]:hidden">
              <CalendarRange className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              Otra fecha o un rango de fechas
              <ChevronRight className="ml-auto h-4 w-4 text-zinc-400 transition group-open:rotate-90" />
            </summary>
            <FormularioConsulta
              key={`${desde}|${hasta}`}
              className="grid grid-cols-2 gap-2 border-t border-zinc-200 p-3 dark:border-zinc-800"
            >
              {Object.entries(filtros).map(([k, v]) => (v ? <input key={k} type="hidden" name={k} value={v} /> : null))}
              <label className="min-w-0">
                <span className={etiqueta}>Desde</span>
                <input type="date" name="desde" required defaultValue={desde} className={campo} />
              </label>
              <label className="min-w-0">
                <span className={etiqueta}>Hasta (opcional)</span>
                <input type="date" name="hasta" defaultValue={hasta !== desde ? hasta : ""} className={campo} />
              </label>
              <button type="submit" className={`${botonPrimario} col-span-2`}>
                Ver esas fechas
              </button>
              <p className="col-span-2 text-xs text-zinc-500 dark:text-zinc-400">
                Hasta {MAX_DIAS} días por vez. Sirve también para buscar fechas de exámenes.
              </p>
            </FormularioConsulta>
          </details>
        </div>

        {recortado && (
          <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-950/50 dark:text-amber-200">
            Se muestran hasta {MAX_DIAS} días por vez: del {fechaCorta(desde)} al {fechaCorta(hasta)}.
          </p>
        )}

        {/* ---------- resultado ---------- */}
        <div className="mt-6 flex min-h-9 items-center justify-between gap-3">
          <p className="min-w-0 text-sm text-zinc-500 dark:text-zinc-400">
            <span className="font-semibold text-zinc-800 dark:text-zinc-200">
              {cantidad} {cantidad === 1 ? "clase" : "clases"}
            </span>{" "}
            · {descripcion}
          </p>
          {carrera && (
            <BotonCompartir
              ruta={enlace({ carrera: slug, anio: anio ? String(anio) : undefined })}
              titulo={`Clases de ${nombreCorto(carrera.nombre)}${anio ? `, ${anio}° año` : ""} · Aulas FTA`}
            />
          )}
        </div>

        {cantidad === 0 ? (
          <SinResultados
            desde={desde}
            largo={largo}
            feriados={[...new Set(feriados.values())]}
            filtrado={Boolean(carrera || anio || texto)}
          />
        ) : (
          <div className="mt-1 space-y-5">
            {dias.map((f) => (
              <Dia
                key={f}
                fecha={f}
                usos={porDia.get(f) ?? []}
                feriado={feriados.get(f)}
                esHoy={f === hoyStr}
                conTitulo={largo > 1}
                hora={horaActual}
                mostrarCarrera={!carrera}
                filtrandoAnio={anio !== null}
              />
            ))}
          </div>
        )}
      </main>

      <footer className="border-t border-zinc-200 py-4 text-center text-xs text-zinc-500 dark:border-zinc-800 dark:text-zinc-500">
        Facultad de Turismo y Ambiente — Universidad Provincial de Córdoba
      </footer>
    </div>
  );
}

/** «Hoy, jueves 15 de abril», «Semana del 12 al 17 de abril», «Del 29 de marzo al 3 de abril». */
function etiquetaDeRango(desde: string, hasta: string, hoyStr: string): string {
  const anio = hoyStr.slice(0, 4);
  const conAnio = desde.slice(0, 4) !== anio || hasta.slice(0, 4) !== anio;
  if (desde === hasta) {
    const relativo =
      desde === hoyStr ? "Hoy" : desde === sumarDias(hoyStr, 1) ? "Mañana" : desde === sumarDias(hoyStr, -1) ? "Ayer" : null;
    return relativo ? `${relativo}, ${fechaLarga(desde, conAnio)}` : capitalizar(fechaLarga(desde, conAnio));
  }
  const semana = diaSemana(desde) === 1 && diasEntre(desde, hasta) === 5;
  const inicio =
    desde.slice(0, 7) === hasta.slice(0, 7)
      ? String(Number(desde.slice(8)))
      : diaYMes(desde, conAnio && desde.slice(0, 4) !== hasta.slice(0, 4));
  return `${semana ? "Semana del" : "Del"} ${inicio} al ${diaYMes(hasta, conAnio)}`;
}

function SinResultados({
  desde,
  largo,
  feriados,
  filtrado,
}: {
  desde: string;
  largo: number;
  /** Los nombres de los feriados y recesos del rango, sin repetir. */
  feriados: string[];
  filtrado: boolean;
}) {
  const mensaje =
    largo === 1 && feriados.length > 0
      ? `No hay clases: ${feriados[0]}.`
      : largo === 1 && diaSemana(desde) === 7
        ? "Los domingos no hay actividad."
        : `No hay clases cargadas ${filtrado ? "con esos filtros " : ""}${largo === 1 ? "para este día" : "en estas fechas"}.`;
  return (
    <div className="mt-3 rounded-xl border border-dashed border-zinc-300 px-4 py-8 text-center dark:border-zinc-700">
      <p className="font-medium text-zinc-700 dark:text-zinc-300">{mensaje}</p>
      {largo > 1 && feriados.length > 0 && (
        <p className="mt-1 text-sm text-red-700 dark:text-red-300">En estas fechas: {feriados.join(", ")}.</p>
      )}
      <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
        Probá con otra fecha, con la semana completa{filtrado ? " o con menos filtros" : ""}.
      </p>
    </div>
  );
}

function Dia({
  fecha,
  usos,
  feriado,
  esHoy,
  conTitulo,
  hora,
  mostrarCarrera,
  filtrandoAnio,
}: {
  fecha: string;
  usos: Ocurrencia[];
  feriado?: string;
  esHoy: boolean;
  /** Con un solo día, la fecha ya está arriba, entre las flechas. */
  conTitulo: boolean;
  hora: string;
  mostrarCarrera: boolean;
  filtrandoAnio: boolean;
}) {
  return (
    <section aria-label={capitalizar(fechaLarga(fecha))} className={conTitulo ? "" : "pt-2"}>
      {conTitulo && (
        <h2 className="sticky top-0 z-10 -mx-4 flex items-center gap-2 bg-zinc-50/95 px-4 py-2 backdrop-blur dark:bg-zinc-950/95">
          <span className="font-semibold">{capitalizar(fechaLarga(fecha))}</span>
          {esHoy && (
            <span className="rounded-full bg-emerald-600 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-white">
              Hoy
            </span>
          )}
          {usos.length > 0 && (
            <span className="ml-auto text-xs text-zinc-500 dark:text-zinc-400">
              {usos.length} {usos.length === 1 ? "clase" : "clases"}
            </span>
          )}
        </h2>
      )}

      {feriado && (
        <p className="mb-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800 dark:bg-red-950/50 dark:text-red-200">
          {usos.length === 0 ? `No hay clases: ${feriado}.` : `Feriado: ${feriado}.`}
        </p>
      )}
      {usos.length === 0 && !feriado && (
        <p className="px-1 text-sm text-zinc-500 dark:text-zinc-400">
          {diaSemana(fecha) === 7 ? "Los domingos no hay actividad." : "Sin clases."}
        </p>
      )}

      {usos.length > 0 && (
        <ul className="space-y-2">
          {usos.map((u) => {
            const activa = u.estado === "activa";
            const enCurso = esHoy && activa && minutos(u.hora_inicio) <= minutos(hora) && minutos(u.hora_fin) > minutos(hora);
            const termino = esHoy && minutos(u.hora_fin) <= minutos(hora);
            return (
              <Clase
                key={u.id}
                u={u}
                enCurso={enCurso}
                termino={termino}
                mostrarCarrera={mostrarCarrera}
                filtrandoAnio={filtrandoAnio}
              />
            );
          })}
        </ul>
      )}
    </section>
  );
}

function Clase({
  u,
  enCurso,
  termino,
  mostrarCarrera,
  filtrandoAnio,
}: {
  u: Ocurrencia;
  enCurso: boolean;
  termino: boolean;
  mostrarCarrera: boolean;
  filtrandoAnio: boolean;
}) {
  const suspendida = u.estado === "cancelada";
  const otraAula = u.aula_id !== u.aula_habitual_id;
  const anios = aniosDeClase(u);
  const nombre = sinMarcaDeAnio(titulo(u)) || titulo(u);
  const detalle = [
    anios.length > 0 ? textoDeAnios(anios) : filtrandoAnio && u.area_tipo === "carrera" ? "Año sin indicar" : null,
    u.comision ? `Com. ${u.comision}` : null,
    u.docente,
  ].filter(Boolean);

  return (
    <li
      className={`grid grid-cols-[3.25rem_minmax(0,1fr)] gap-x-3 gap-y-1.5 rounded-xl border p-3 shadow-sm sm:grid-cols-[3.5rem_minmax(0,1fr)_minmax(0,15rem)] ${
        suspendida
          ? "border-red-200 bg-white dark:border-red-900/70 dark:bg-zinc-900"
          : enCurso
            ? "border-emerald-400 bg-white ring-1 ring-emerald-400 dark:border-emerald-700 dark:bg-zinc-900 dark:ring-emerald-700"
            : "border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900"
      } ${termino ? "opacity-60" : ""}`}
    >
      <div className="row-span-2 tabular-nums leading-tight sm:row-span-1">
        <p className="font-semibold">{u.hora_inicio}</p>
        <p className="text-sm text-zinc-500 dark:text-zinc-400">{u.hora_fin}</p>
        {enCurso && (
          <span className="mt-1 inline-block rounded bg-emerald-600 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-white">
            Ahora
          </span>
        )}
      </div>

      <div className="min-w-0">
        <p className={`font-semibold leading-snug ${suspendida ? "text-zinc-500 line-through dark:text-zinc-400" : ""}`}>
          {nombre}
        </p>
        {detalle.length > 0 && (
          <p className="mt-0.5 text-sm text-zinc-600 dark:text-zinc-400">{detalle.join(" · ")}</p>
        )}
        {mostrarCarrera && <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-500">{nombreCorto(u.area)}</p>}
      </div>

      <p
        className={`flex min-w-0 items-start gap-1.5 font-semibold ${
          suspendida ? "text-zinc-500 line-through dark:text-zinc-400" : "text-emerald-700 dark:text-emerald-300"
        }`}
      >
        <MapPin className="mt-0.5 h-4 w-4 shrink-0" />
        <span className="min-w-0">{u.aula}</span>
      </p>

      {suspendida && (
        <p className="col-span-full rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800 dark:bg-red-950/50 dark:text-red-200">
          <span className="font-semibold">Suspendida</span>
          {u.motivo ? `: ${u.motivo}` : "."}
        </p>
      )}
      {!suspendida && u.modificada && (
        <p className="col-span-full rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-950/50 dark:text-amber-200">
          <span className="font-semibold">{otraAula ? "Cambio de aula" : "Cambio de horario"}</span>
          {otraAula ? `: esta vez es en ${u.aula}, no en ${u.aula_habitual}.` : ": esta vez cambia el horario de siempre."}
          {u.motivo && <span className="block">{u.motivo}</span>}
        </p>
      )}
    </li>
  );
}
