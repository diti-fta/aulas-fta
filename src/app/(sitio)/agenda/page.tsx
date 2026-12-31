import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft, ChevronRight, ListFilter } from "lucide-react";
import { usuarioActual } from "@/lib/auth";
import { areasPermitidas, puedeArea, puedeCargarClases } from "@/lib/permisos";
import {
  feriadosEntre,
  listarAreas,
  listarAsignaciones,
  listarAulas,
  listarMaterias,
  ocurrenciasEntre,
  segunQuienMira,
  titulo,
  type Ocurrencia,
} from "@/lib/datos";
import {
  DIAS,
  DIAS_PLURAL,
  ahora,
  capitalizar,
  diaSemana,
  esFecha,
  fechaConDia,
  fechaCorta,
  fechaLarga,
  hoy,
  lunesDe,
  sumarDias,
} from "@/lib/fechas";
import { Aviso } from "@/components/Aviso";
import { GrillaDia, GrillaEdificio, GrillaSemana, Referencias } from "@/components/Grillas";
import { ProveedorCreacion } from "@/components/CrearEnGrilla";
import { calendarioListo } from "@/lib/google";
import { personasParaInvitar } from "@/lib/usuarios";
import { SelectQueEnvia } from "@/components/EnvioAutomatico";
import { botonSecundario, botonChico, campo, etiqueta, tarjeta } from "@/components/ui";

export const metadata: Metadata = { title: "Agenda" };
export const dynamic = "force-dynamic";

type Params = Record<string, string | undefined>;
type Vista = "dia" | "edificio" | "semana" | "lista";

const enlace = (base: Params) =>
  `/agenda?${new URLSearchParams(
    Object.entries(base).filter(([, v]) => v !== undefined && v !== "") as [string, string][]
  ).toString()}`;

export default async function Agenda({ searchParams }: { searchParams: Promise<Params> }) {
  const p = await searchParams;
  const vista: Vista = p.vista === "edificio" || p.vista === "semana" || p.vista === "lista" ? p.vista : "dia";
  const hoyStr = hoy();
  const fecha = esFecha(p.fecha) ? p.fecha : hoyStr;

  // Quien ingresó y tiene alguna carrera o área a cargo puede asignar
  // arrastrando sobre las grillas, solo para lo suyo. Sin sesión, las
  // reservas internas se ven solo como «Reservado».
  const usuario = await usuarioActual();
  const conSesion = usuario !== null;
  const admin = puedeCargarClases(usuario);
  const [todasLasAreas, todasLasMaterias, calendario] = admin
    ? await Promise.all([listarAreas(true), listarMaterias(true), calendarioListo()])
    : [[], [], null];
  const personas = calendario ? await personasParaInvitar() : [];
  const areasActivas = areasPermitidas(usuario, todasLasAreas);
  const materias = todasLasMaterias.filter((m) => puedeArea(usuario, m.area_id));

  const contenido = (
    <>
      {vista === "dia" && <VistaDia fecha={fecha} hoyStr={hoyStr} conSesion={conSesion} />}
      {vista === "edificio" && <VistaEdificio fecha={fecha} hoyStr={hoyStr} areaParam={p.area} conSesion={conSesion} />}
      {vista === "semana" && <VistaSemana fecha={fecha} hoyStr={hoyStr} aulaParam={p.aula} conSesion={conSesion} />}
      {vista === "lista" && <VistaLista p={p} hoyStr={hoyStr} conSesion={conSesion} />}
    </>
  );

  // [vista, nombre, nombre corto para el celular]
  const pestanas: [Vista, string, string?][] = [
    ["dia", "Día"],
    ["edificio", "Semana completa", "Semana"],
    ["semana", "Semana por aula", "Por aula"],
    ["lista", "Lista"],
  ];

  return (
    <div className="space-y-5">
      <Aviso aviso={p.aviso} tipo={p.tipo} />
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Agenda</h1>
          <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
            Qué se dicta, dónde y cuándo. Tocá un bloque para ver el detalle
            {admin && "; arrastrá sobre un espacio libre para asignarlo"}.
          </p>
        </div>
        <div className="inline-flex max-w-full overflow-x-auto rounded-lg bg-zinc-100 p-1 dark:bg-zinc-800">
          {pestanas.map(([v, texto, corto]) => (
            <Link
              key={v}
              href={enlace({ vista: v, fecha: v === "lista" ? undefined : p.fecha, aula: p.aula })}
              aria-current={vista === v ? "page" : undefined}
              className={`whitespace-nowrap rounded-md px-2.5 py-1.5 text-sm font-medium transition sm:px-3 ${
                vista === v
                  ? "bg-white text-zinc-900 shadow-sm dark:bg-zinc-950 dark:text-zinc-100"
                  : "text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200"
              }`}
            >
              {corto ? (
                <>
                  <span className="sm:hidden">{corto}</span>
                  <span className="hidden sm:inline">{texto}</span>
                </>
              ) : (
                texto
              )}
            </Link>
          ))}
        </div>
      </div>

      {admin ? (
        <ProveedorCreacion
          areas={areasActivas.map(({ id, nombre, tipo, examen_minutos }) => ({ id, nombre, tipo, examen_minutos }))}
          materias={materias.map(({ id, area_id, nombre, anio }) => ({ id, area_id, nombre, anio }))}
          hoy={hoyStr}
          calendario={calendario?.nombre ?? null}
          personas={personas}
        >
          {contenido}
        </ProveedorCreacion>
      ) : (
        contenido
      )}
    </div>
  );
}

/* ---------------------------------------------------------------- Día */

/** Un día antes o después, salteando los domingos. */
function diaHabil(fecha: string, paso: 1 | -1): string {
  const f = sumarDias(fecha, paso);
  return diaSemana(f) === 7 ? sumarDias(f, paso) : f;
}

async function VistaDia({ fecha, hoyStr, conSesion }: { fecha: string; hoyStr: string; conSesion: boolean }) {
  const [aulas, todos, feriados] = await Promise.all([
    listarAulas(true),
    ocurrenciasEntre({ desde: fecha, hasta: fecha }),
    feriadosEntre(fecha, fecha),
  ]);
  const usos = segunQuienMira(todos, conSesion);
  const feriado = feriados.get(fecha);
  // También aparecen las aulas desactivadas si ese día tienen algo cargado.
  const conUso = new Set(usos.map((u) => u.aula_id));
  const filas = [
    ...aulas,
    ...[...new Map(usos.filter((u) => !aulas.some((a) => a.id === u.aula_id)).map((u) => [u.aula_id, { id: u.aula_id, nombre: u.aula, inactiva: true }])).values()],
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Link href={enlace({ vista: "dia", fecha: diaHabil(fecha, -1) })} className={botonSecundario} aria-label="Día anterior">
          <ChevronLeft className="h-4 w-4" />
        </Link>
        <form method="get" className="flex items-center gap-2">
          <input type="hidden" name="vista" value="dia" />
          <input type="date" name="fecha" defaultValue={fecha} className={`${campo} w-auto`} aria-label="Fecha" />
          <button type="submit" className={botonSecundario}>
            Ir
          </button>
        </form>
        <Link href={enlace({ vista: "dia", fecha: diaHabil(fecha, 1) })} className={botonSecundario} aria-label="Día siguiente">
          <ChevronRight className="h-4 w-4" />
        </Link>
        {fecha !== hoyStr && (
          <Link href={enlace({ vista: "dia" })} className={botonSecundario}>
            Hoy
          </Link>
        )}
        <h2 className="ml-2 text-base font-semibold">{capitalizar(fechaLarga(fecha, true))}</h2>
      </div>

      {feriado && (
        <p className="rounded-lg bg-red-50 px-4 py-2 text-sm text-red-800 dark:bg-red-950/50 dark:text-red-200">
          Feriado: {feriado}.
        </p>
      )}
      {diaSemana(fecha) === 7 ? (
        <p className="text-sm text-zinc-500">Los domingos no hay actividad.</p>
      ) : (
        <>
          <GrillaDia fecha={fecha} feriado={feriado} aulas={filas} usos={usos} ahora={fecha === hoyStr ? ahora() : undefined} />
          <Referencias />
          <ListaDelDia usos={usos} totalAulas={aulas.length} aulasUsadas={conUso.size} />
        </>
      )}
    </div>
  );
}

function ListaDelDia({ usos, totalAulas, aulasUsadas }: { usos: Ocurrencia[]; totalAulas: number; aulasUsadas: number }) {
  if (usos.length === 0) {
    return <p className="text-sm text-zinc-500 dark:text-zinc-400">No hay nada cargado para este día.</p>;
  }
  const ordenados = [...usos].sort((a, b) => a.hora_inicio.localeCompare(b.hora_inicio) || a.aula.localeCompare(b.aula));
  return (
    <section className={tarjeta}>
      <h3 className="border-b border-zinc-200 px-4 py-3 text-sm font-semibold dark:border-zinc-800">
        Detalle del día{" "}
        <span className="font-normal text-zinc-500 dark:text-zinc-400">
          · {usos.filter((u) => u.estado === "activa").length} usos en {aulasUsadas} de {totalAulas} aulas
        </span>
      </h3>
      <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
        {ordenados.map((u) => (
          <li key={u.id}>
            <FilaDelDia uso={u}>
              <span className="tabular-nums text-zinc-500 dark:text-zinc-400">
                {u.hora_inicio}–{u.hora_fin}
              </span>
              <span className={u.estado === "cancelada" ? "text-zinc-400 line-through" : ""}>
                <span className="font-medium">{titulo(u)}</span>
                {u.comision && <span className="text-zinc-500 dark:text-zinc-400"> · com. {u.comision}</span>}
                <span className="block text-xs text-zinc-500 dark:text-zinc-400">
                  {u.area}
                  {u.docente && ` · ${u.docente}`}
                </span>
              </span>
              <span className="text-zinc-700 dark:text-zinc-300">
                {u.aula}
                {u.estado === "cancelada" && (
                  <span className="ml-2 rounded bg-zinc-200 px-1.5 py-0.5 text-[11px] font-medium text-zinc-700 no-underline dark:bg-zinc-700 dark:text-zinc-200">
                    Suspendida
                  </span>
                )}
                {u.estado === "activa" && u.modificada && (
                  <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-medium text-amber-800 dark:bg-amber-900/60 dark:text-amber-200">
                    Cambio
                  </span>
                )}
              </span>
            </FilaDelDia>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Una fila del detalle del día: enlaza a la asignación, salvo una reserva interna vista sin sesión. */
function FilaDelDia({ uso, children }: { uso: Ocurrencia; children: React.ReactNode }) {
  const clases = "grid gap-1 px-4 py-2.5 text-sm sm:grid-cols-[7rem_1fr_14rem]";
  if (uso.oculta) return <div className={clases}>{children}</div>;
  return (
    <Link
      href={`/asignaciones/${uso.asignacion_id}#o-${uso.id}`}
      className={`${clases} transition hover:bg-zinc-50 dark:hover:bg-zinc-800/50`}
    >
      {children}
    </Link>
  );
}

/* ---------------------------------------------------------------- Semana completa */

/**
 * Todas las aulas en una semana, como la planilla de aulas de siempre: sirve
 * para ver el edificio entero, encontrar huecos y acomodar comisiones nuevas.
 */
async function VistaEdificio({
  fecha,
  hoyStr,
  areaParam,
  conSesion,
}: {
  fecha: string;
  hoyStr: string;
  areaParam?: string;
  conSesion: boolean;
}) {
  const lunes = lunesDe(fecha);
  const sabado = sumarDias(lunes, 5);
  const [aulas, areas, todos, feriados] = await Promise.all([
    listarAulas(true),
    listarAreas(true),
    ocurrenciasEntre({ desde: lunes, hasta: sabado }),
    feriadosEntre(lunes, sabado),
  ]);
  const usos = segunQuienMira(todos, conSesion);
  // El sábado aparece solo si esa semana tiene algo.
  const dias = usos.some((u) => u.fecha === sabado) ? 6 : 5;
  const fechas = Array.from({ length: dias }, (_, i) => sumarDias(lunes, i));
  // También las aulas desactivadas, si esa semana tienen algo cargado.
  const filas = [
    ...aulas,
    ...[
      ...new Map(
        usos
          .filter((u) => !aulas.some((a) => a.id === u.aula_id))
          .map((u) => [u.aula_id, { id: u.aula_id, nombre: u.aula, inactiva: true }])
      ).values(),
    ],
  ];
  const resaltar = areas.find((a) => String(a.id) === areaParam)?.id ?? null;
  const area = resaltar === null ? undefined : String(resaltar);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Link href={enlace({ vista: "edificio", fecha: sumarDias(lunes, -7), area })} className={botonSecundario} aria-label="Semana anterior">
          <ChevronLeft className="h-4 w-4" />
        </Link>
        <form method="get" className="flex items-center gap-2">
          <input type="hidden" name="vista" value="edificio" />
          {area && <input type="hidden" name="area" value={area} />}
          <input type="date" name="fecha" defaultValue={lunes} className={`${campo} w-auto`} aria-label="Una fecha de la semana" />
          <button type="submit" className={botonSecundario}>
            Ir
          </button>
        </form>
        <Link href={enlace({ vista: "edificio", fecha: sumarDias(lunes, 7), area })} className={botonSecundario} aria-label="Semana siguiente">
          <ChevronRight className="h-4 w-4" />
        </Link>
        {lunesDe(hoyStr) !== lunes && (
          <Link href={enlace({ vista: "edificio", area })} className={botonSecundario}>
            Esta semana
          </Link>
        )}
        <h2 className="ml-2 text-base font-semibold">
          Semana del {fechaCorta(lunes)} al {fechaCorta(fechas[fechas.length - 1])}
        </h2>
      </div>

      <form method="get" className="inline-flex max-w-full items-center gap-2 text-sm">
        <input type="hidden" name="vista" value="edificio" />
        <input type="hidden" name="fecha" value={lunes} />
        <label htmlFor="resaltar" className="shrink-0 text-zinc-600 dark:text-zinc-400">
          Resaltar
        </label>
        <SelectQueEnvia id="resaltar" name="area" defaultValue={area ?? ""} className={`${campo} min-w-0`}>
          <option value="">Todas las carreras y áreas</option>
          {areas.map((a) => (
            <option key={a.id} value={a.id}>
              {a.nombre}
            </option>
          ))}
        </SelectQueEnvia>
        <noscript>
          <button type="submit" className={botonSecundario}>
            Ver
          </button>
        </noscript>
      </form>

      <GrillaEdificio aulas={filas} fechas={fechas} usos={usos} feriados={feriados} hoy={hoyStr} resaltar={resaltar} />
      <Referencias />
      <p className="text-xs text-zinc-500 dark:text-zinc-400">
        La barra de cada día va de 7 a 23, con una marca cada dos horas: los huecos son horas libres.
        {conSesion
          ? " Para asignar, arrastrá sobre la barra (en el celular, tocala) y ajustá el horario en el formulario. Para más precisión, tocá el nombre del aula o del día y usá la grilla hora por hora."
          : " Tocá el nombre de un aula o de un día para verlo hora por hora."}
      </p>
    </div>
  );
}

/* ---------------------------------------------------------------- Semana */

async function VistaSemana({
  fecha,
  hoyStr,
  aulaParam,
  conSesion,
}: {
  fecha: string;
  hoyStr: string;
  aulaParam?: string;
  conSesion: boolean;
}) {
  const aulas = await listarAulas(true);
  if (aulas.length === 0) return <p className="text-sm text-zinc-500">No hay aulas cargadas.</p>;
  const aula = aulas.find((a) => String(a.id) === aulaParam) ?? aulas[0];
  const lunes = lunesDe(fecha);
  const sabado = sumarDias(lunes, 5);
  const fechas = Array.from({ length: 6 }, (_, i) => sumarDias(lunes, i));

  const [todos, feriados] = await Promise.all([
    ocurrenciasEntre({ desde: lunes, hasta: sabado, aulaId: aula.id }),
    feriadosEntre(lunes, sabado),
  ]);
  const usos = segunQuienMira(todos, conSesion);

  const aulaId = String(aula.id);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Link href={enlace({ vista: "semana", fecha: sumarDias(lunes, -7), aula: aulaId })} className={botonSecundario} aria-label="Semana anterior">
          <ChevronLeft className="h-4 w-4" />
        </Link>
        <Link href={enlace({ vista: "semana", fecha: sumarDias(lunes, 7), aula: aulaId })} className={botonSecundario} aria-label="Semana siguiente">
          <ChevronRight className="h-4 w-4" />
        </Link>
        {lunesDe(hoyStr) !== lunes && (
          <Link href={enlace({ vista: "semana", aula: aulaId })} className={botonSecundario}>
            Esta semana
          </Link>
        )}
        <form method="get" className="flex items-center gap-2">
          <input type="hidden" name="vista" value="semana" />
          <input type="hidden" name="fecha" value={lunes} />
          <SelectQueEnvia name="aula" defaultValue={aulaId} className={`${campo} w-auto`} aria-label="Aula">
            {aulas.map((a) => (
              <option key={a.id} value={a.id}>
                {a.nombre}
              </option>
            ))}
          </SelectQueEnvia>
          <noscript>
            <button type="submit" className={botonSecundario}>
              Ver
            </button>
          </noscript>
        </form>
        <h2 className="ml-2 text-base font-semibold">
          Semana del {fechaCorta(lunes)} al {fechaCorta(sabado)}
        </h2>
      </div>
      <p className="text-sm text-zinc-500 dark:text-zinc-400">
        {aula.nombre}
        {aula.capacidad > 0 && ` · ${aula.capacidad} personas`}
        {aula.equipamiento && ` · ${aula.equipamiento}`}
      </p>
      <GrillaSemana aula={aula} fechas={fechas} usos={usos} feriados={feriados} hoy={hoyStr} />
      <Referencias />
    </div>
  );
}

/* ---------------------------------------------------------------- Lista */

async function VistaLista({ p, hoyStr, conSesion }: { p: Params; hoyStr: string; conSesion: boolean }) {
  const areaId = p.area && /^\d+$/.test(p.area) ? Number(p.area) : null;
  const aulaId = p.aula && /^\d+$/.test(p.aula) ? Number(p.aula) : null;
  const todas = p.todas === "1";
  const [areas, aulas, asignaciones] = await Promise.all([
    listarAreas(),
    listarAulas(),
    // Sin sesión, la lista no muestra las reservas internas.
    listarAsignaciones({ hoy: hoyStr, areaId, aulaId, texto: p.q ?? null, vigentes: !todas, soloPublicas: !conSesion }),
  ]);

  return (
    <div className="space-y-4">
      <form method="get" className={`${tarjeta} grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1fr_auto_auto] lg:items-end`}>
        <input type="hidden" name="vista" value="lista" />
        <div>
          <label htmlFor="area" className={etiqueta}>
            Carrera o área
          </label>
          <select id="area" name="area" defaultValue={areaId ?? ""} className={campo}>
            <option value="">Todas</option>
            {areas.map((a) => (
              <option key={a.id} value={a.id}>
                {a.nombre}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="aula" className={etiqueta}>
            Aula
          </label>
          <select id="aula" name="aula" defaultValue={aulaId ?? ""} className={campo}>
            <option value="">Todas</option>
            {aulas.map((a) => (
              <option key={a.id} value={a.id}>
                {a.nombre}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="q" className={etiqueta}>
            Buscar
          </label>
          <input id="q" name="q" defaultValue={p.q ?? ""} placeholder="Materia, comisión, docente…" className={campo} />
        </div>
        <label className="flex items-center gap-2 text-sm text-zinc-600 dark:text-zinc-400">
          <input type="checkbox" name="todas" value="1" defaultChecked={todas} className="h-4 w-4 accent-emerald-600" />
          Incluir terminadas
        </label>
        <button type="submit" className={botonSecundario}>
          <ListFilter className="h-4 w-4" />
          Filtrar
        </button>
      </form>

      {asignaciones.length === 0 ? (
        <p className="text-sm text-zinc-500 dark:text-zinc-400">No hay asignaciones con esos filtros.</p>
      ) : (
        <div className={`${tarjeta} overflow-x-auto`}>
          <table className="w-full min-w-[760px] text-sm">
            <thead className="border-b border-zinc-200 text-left text-xs text-zinc-500 dark:border-zinc-800 dark:text-zinc-400">
              <tr>
                <th className="px-4 py-2.5 font-medium">Materia o actividad</th>
                <th className="px-4 py-2.5 font-medium">Cuándo</th>
                <th className="px-4 py-2.5 font-medium">Aula</th>
                <th className="px-4 py-2.5 font-medium">Fechas</th>
                <th className="px-4 py-2.5" />
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {asignaciones.map((a) => (
                <tr key={a.id} className="align-top">
                  <td className="px-4 py-3">
                    <p className="font-medium">{titulo(a)}</p>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400">
                      {a.area}
                      {a.comision && ` · com. ${a.comision}`}
                      {a.docente && ` · ${a.docente}`}
                    </p>
                  </td>
                  <td className="px-4 py-3">
                    {a.tipo === "especifica" ? (
                      <>{capitalizar(fechaLarga(a.fecha_inicio))}</>
                    ) : (
                      <>
                        {DIAS_PLURAL[a.dia_semana ?? 1]}
                        <span className="block text-xs text-zinc-500 dark:text-zinc-400">
                          del {fechaCorta(a.fecha_inicio)} al {fechaCorta(a.fecha_fin)}
                        </span>
                      </>
                    )}
                    <span className="block tabular-nums text-xs text-zinc-500 dark:text-zinc-400">
                      {a.hora_inicio} a {a.hora_fin}
                    </span>
                  </td>
                  <td className="px-4 py-3">{a.aula}</td>
                  <td className="px-4 py-3 text-xs text-zinc-500 dark:text-zinc-400">
                    {a.activas} de {a.total} activas
                    {a.proxima && <span className="block">Próxima: {fechaConDia(a.proxima)}</span>}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Link
                      href={`/asignaciones/${a.id}`}
                      className={`${botonChico} border border-zinc-300 hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800`}
                    >
                      Ver
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
