import Link from "next/link";
import { titulo, type Ocurrencia } from "@/lib/datos";
import { carriles, minutosOcupados } from "@/lib/carriles";
import { HORA_APERTURA, HORA_CIERRE, fechaConDia, minutos } from "@/lib/fechas";
import { nombreCorto } from "@/lib/clases";
import { colorDeUso, puntoDeArea } from "@/components/ui";
import { Pista } from "@/components/CrearEnGrilla";

/** Las franjas activas de una pista, para que el arrastre sepa qué está tomado. */
const tomadas = (usos: Ocurrencia[]): [string, string][] =>
  usos.filter((u) => u.estado === "activa").map((u) => [u.hora_inicio, u.hora_fin]);

const INICIO = minutos(HORA_APERTURA);
const FIN = minutos(HORA_CIERRE);
const RANGO = FIN - INICIO;
const HORAS = Array.from({ length: RANGO / 60 }, (_, i) => INICIO / 60 + i);

const porcentaje = (hora: string) =>
  ((Math.min(Math.max(minutos(hora), INICIO), FIN) - INICIO) / RANGO) * 100;

function descripcion(u: Ocurrencia): string {
  return [
    titulo(u),
    u.comision ? `Comisión ${u.comision}` : null,
    u.area,
    u.docente ? `${u.examen ? "Preside" : "Docente"}: ${u.docente}` : null,
    u.acompanantes ? `Acompañan: ${u.acompanantes}` : null,
    `${u.aula}, ${u.hora_inicio} a ${u.hora_fin}`,
    u.estado === "cancelada" ? `SUSPENDIDA${u.motivo ? `: ${u.motivo}` : ""}` : null,
    u.modificada ? `Cambio respecto de lo habitual (${u.aula_habitual})` : null,
  ]
    .filter(Boolean)
    .join("\n");
}

/** `unRenglon`: en la semana, un examen de media hora no tiene alto para dos. */
function Bloque({ uso, style, unRenglon }: { uso: Ocurrencia; style: React.CSSProperties; unRenglon?: boolean }) {
  const clases = `absolute overflow-hidden rounded-md border-l-4 px-1.5 py-0.5 text-[11px] leading-tight shadow-sm ${colorDeUso(uso)} ${
    uso.modificada && uso.estado === "activa" && !uso.oculta ? "ring-2 ring-amber-400" : ""
  }`;
  const contenido = unRenglon ? (
    <span className="block truncate">
      <strong className="font-semibold">{titulo({ ...uso, examen: false })}</strong>{" "}
      <span className="opacity-80">
        · {uso.hora_inicio}–{uso.hora_fin}
      </span>
    </span>
  ) : (
    <>
      <span className="block truncate font-semibold">{titulo({ ...uso, examen: false })}</span>
      <span className="block truncate opacity-80">
        {uso.examen && <strong>Examen · </strong>}
        {uso.hora_inicio}–{uso.hora_fin}
        {uso.comision ? ` · ${uso.comision}` : ""}
      </span>
    </>
  );
  // Reserva interna vista sin sesión: solo ocupa el lugar, no lleva al detalle.
  if (uso.oculta) {
    return (
      <div title={`Reservado: ${uso.aula}, ${uso.hora_inicio} a ${uso.hora_fin}`} style={style} className={clases}>
        {contenido}
      </div>
    );
  }
  return (
    <Link
      href={`/asignaciones/${uso.asignacion_id}#o-${uso.id}`}
      title={descripcion(uso)}
      style={style}
      className={`${clases} transition hover:z-10 hover:shadow-md`}
    >
      {contenido}
    </Link>
  );
}

/** El edificio en un día: una fila por aula, la hora de izquierda a derecha. */
export function GrillaDia({
  fecha,
  feriado,
  aulas,
  usos,
  ahora,
}: {
  fecha: string;
  feriado?: string;
  /** `inactiva`: un aula desactivada que aparece porque ese día tiene algo. */
  aulas: { id: number; nombre: string; inactiva?: boolean }[];
  usos: Ocurrencia[];
  /** La hora actual, solo si el día que se muestra es hoy. */
  ahora?: string;
}) {
  const fondo = {
    backgroundImage: "linear-gradient(to right, rgb(161 161 170 / 0.25) 1px, transparent 1px)",
    backgroundSize: `${100 / HORAS.length}% 100%`,
  };
  const marcaAhora =
    ahora && minutos(ahora) >= INICIO && minutos(ahora) <= FIN ? porcentaje(ahora) : null;

  return (
    <div className="overflow-x-auto rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
      <div className="min-w-[1000px]">
        <div className="flex border-b border-zinc-200 text-[11px] text-zinc-500 dark:border-zinc-800 dark:text-zinc-400">
          <div className="w-44 shrink-0 px-3 py-2 font-medium">Aula</div>
          <div className="relative h-8 flex-1">
            {HORAS.map((h, i) => (
              <span key={h} className="absolute top-2 -translate-x-1/2" style={{ left: `${(i / HORAS.length) * 100}%` }}>
                {i === 0 ? "" : `${h}`}
              </span>
            ))}
          </div>
        </div>
        {aulas.map((aula) => {
          const propios = usos.filter((u) => u.aula_id === aula.id);
          // Los exámenes que comparten el aula van uno debajo del otro.
          const { lugar, maximo } = carriles(propios);
          return (
            <div key={aula.id} className="flex border-b border-zinc-100 last:border-b-0 dark:border-zinc-800/70">
              <div className="w-44 shrink-0 truncate px-3 py-3 text-sm font-medium" title={aula.nombre}>
                {aula.nombre}
              </div>
              <Pista
                orientacion="horizontal"
                aula={aula}
                fecha={fecha}
                ocupados={tomadas(propios)}
                bloqueo={feriado ? `Feriado: ${feriado}` : aula.inactiva ? "Aula desactivada" : undefined}
                className="relative flex-1"
                style={{ ...fondo, height: maximo > 1 ? maximo * 38 + 8 : 56 }}
              >
                {marcaAhora !== null && (
                  <div className="absolute inset-y-0 z-20 w-0.5 bg-red-500" style={{ left: `${marcaAhora}%` }} />
                )}
                {propios.map((u) => (
                  <Bloque
                    key={u.id}
                    uso={u}
                    style={{
                      top: `calc(4px + (100% - 8px) * ${lugar.get(u.id)!.carril / lugar.get(u.id)!.total})`,
                      height: `calc((100% - 8px) / ${lugar.get(u.id)!.total} - ${lugar.get(u.id)!.total > 1 ? 1 : 0}px)`,
                      left: `calc(${porcentaje(u.hora_inicio)}% + 1px)`,
                      width: `calc(${porcentaje(u.hora_fin) - porcentaje(u.hora_inicio)}% - 2px)`,
                    }}
                  />
                ))}
              </Pista>
            </div>
          );
        })}
      </div>
    </div>
  );
}

const ALTO_HORA = 48;

/** Una aula en una semana, de lunes a sábado: el calendario clásico. */
export function GrillaSemana({
  aula,
  fechas,
  usos,
  feriados,
  hoy,
}: {
  aula: { id: number; nombre: string };
  fechas: string[];
  usos: Ocurrencia[];
  feriados: Map<string, string>;
  hoy: string;
}) {
  const alto = (RANGO / 60) * ALTO_HORA;
  const fondo = {
    height: alto,
    backgroundImage: "linear-gradient(to bottom, rgb(161 161 170 / 0.25) 1px, transparent 1px)",
    backgroundSize: `100% ${ALTO_HORA}px`,
  };

  return (
    <div className="overflow-x-auto rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
      <div className="min-w-[760px]">
        <div className="flex border-b border-zinc-200 dark:border-zinc-800">
          <div className="w-12 shrink-0" />
          {fechas.map((f) => (
            <div
              key={f}
              className={`flex-1 border-l border-zinc-200 px-2 py-2 text-center text-sm dark:border-zinc-800 ${
                f === hoy ? "font-semibold text-emerald-700 dark:text-emerald-400" : ""
              }`}
            >
              {fechaConDia(f)}
              {feriados.has(f) && (
                <span className="block truncate text-[11px] font-normal text-red-600 dark:text-red-400" title={feriados.get(f)}>
                  Feriado
                </span>
              )}
            </div>
          ))}
        </div>
        <div className="flex">
          <div className="relative w-12 shrink-0 text-[11px] text-zinc-500 dark:text-zinc-400" style={{ height: alto }}>
            {HORAS.map((h, i) => (
              <span key={h} className="absolute right-2 -translate-y-1/2" style={{ top: i * ALTO_HORA }}>
                {i === 0 ? "" : `${h}:00`}
              </span>
            ))}
          </div>
          {fechas.map((f) => {
            const delDia = usos.filter((u) => u.fecha === f);
            const { lugar } = carriles(delDia);
            return (
              <Pista
                key={f}
                orientacion="vertical"
                aula={aula}
                fecha={f}
                ocupados={tomadas(delDia)}
                bloqueo={feriados.has(f) ? `Feriado: ${feriados.get(f)}` : undefined}
                className={`relative flex-1 border-l border-zinc-200 dark:border-zinc-800 ${
                  feriados.has(f) ? "rayado" : ""
                }`}
                style={fondo}
              >
                {delDia.map((u) => (
                  <Bloque
                    key={u.id}
                    uso={u}
                    unRenglon={minutos(u.hora_fin) - minutos(u.hora_inicio) < 45}
                    style={{
                      left: `calc(4px + (100% - 8px) * ${lugar.get(u.id)!.carril / lugar.get(u.id)!.total})`,
                      width: `calc((100% - 8px) / ${lugar.get(u.id)!.total})`,
                      top: `calc(${porcentaje(u.hora_inicio)}% + 1px)`,
                      height: `calc(${porcentaje(u.hora_fin) - porcentaje(u.hora_inicio)}% - 2px)`,
                    }}
                  />
                ))}
              </Pista>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/** «08:00» → «8»; «08:30» → «8:30». */
function horaCorta(hora: string): string {
  const [h, m] = hora.split(":");
  return m === "00" ? String(Number(h)) : `${Number(h)}:${m}`;
}

/** 1.920 minutos → «32 h»; 90 → «1,5 h». */
function horasLegibles(min: number): string {
  const h = min / 60;
  return `${Number.isInteger(h) ? h : h.toFixed(1).replace(".", ",")} h`;
}

/** «Hotelería 2° · com. A», o el nombre del área para las secretarías. */
function quienUsa(u: Ocurrencia): string {
  const area = u.area_tipo === "carrera" ? `${nombreCorto(u.area)}${u.anio ? ` ${u.anio}°` : ""}` : u.area;
  return [area, u.comision ? `com. ${u.comision}` : null].filter(Boolean).join(" · ");
}

function EntradaEdificio({ uso, atenuada }: { uso: Ocurrencia; atenuada: boolean }) {
  const clases = `block rounded border-l-4 px-1.5 py-1 leading-tight ${colorDeUso(uso)} ${
    uso.modificada && uso.estado === "activa" && !uso.oculta ? "ring-2 ring-amber-400" : ""
  } ${atenuada ? "opacity-30" : ""}`;
  const contenido = (
    <>
      <span className="tabular-nums opacity-80">
        {horaCorta(uso.hora_inicio)}–{horaCorta(uso.hora_fin)}
      </span>{" "}
      <span className="font-semibold">{titulo(uso)}</span>
      {!uso.oculta && <span className="block opacity-80">{quienUsa(uso)}</span>}
    </>
  );
  if (uso.oculta) {
    return (
      <div title={`Reservado: ${uso.aula}, ${uso.hora_inicio} a ${uso.hora_fin}`} className={clases}>
        {contenido}
      </div>
    );
  }
  return (
    <Link
      href={`/asignaciones/${uso.asignacion_id}#o-${uso.id}`}
      title={descripcion(uso)}
      className={`${clases} transition hover:shadow-md`}
    >
      {contenido}
    </Link>
  );
}

/**
 * Todo el edificio en una semana, como la planilla de aulas: una fila por
 * aula y una columna por día. La barra de cada celda es el día de 7 a 23, así
 * se ven de un vistazo los huecos libres entre clases.
 */
export function GrillaEdificio({
  aulas,
  fechas,
  usos,
  feriados,
  hoy,
  resaltar,
}: {
  /** `inactiva`: un aula desactivada que aparece porque esa semana tiene algo. */
  aulas: { id: number; nombre: string; capacidad?: number; inactiva?: boolean }[];
  fechas: string[];
  usos: Ocurrencia[];
  feriados: Map<string, string>;
  hoy: string;
  /** Una carrera o área para destacar: las demás quedan atenuadas. */
  resaltar?: number | null;
}) {
  const atenuar = (u: Ocurrencia) => resaltar != null && u.area_id !== resaltar;
  const lunes = fechas[0];
  // Una rayita en cada hora par (8, 10… 22), para ubicarse al arrastrar sobre la barra.
  const h = 100 / HORAS.length;
  const marcasDeHora = {
    backgroundImage: `repeating-linear-gradient(to right, transparent 0, transparent calc(${h}% - 1px), rgb(113 113 122 / 0.45) calc(${h}% - 1px), rgb(113 113 122 / 0.45) ${h}%, transparent ${h}%, transparent ${2 * h}%)`,
  };

  // Como una planilla con paneles fijos: los días quedan arriba y las aulas a la
  // izquierda mientras se recorre la grilla.
  return (
    <div data-desplazable className="isolate max-h-[calc(100vh-7rem)] overflow-auto rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
      <table className="w-full min-w-[1000px] border-separate border-spacing-0 text-[11px]">
        <thead>
          <tr>
            <th scope="col" className="sticky left-0 top-0 z-30 w-36 border-b border-zinc-200 bg-white px-3 py-2 text-left text-xs font-medium text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400">
              Aula
            </th>
            {fechas.map((f) => (
              <th
                key={f}
                scope="col"
                className={`sticky top-0 z-20 border-b border-l border-zinc-200 bg-white px-2 py-2 text-center text-sm font-medium dark:border-zinc-800 dark:bg-zinc-900 ${
                  f === hoy ? "text-emerald-700 dark:text-emerald-400" : ""
                }`}
              >
                <Link href={`/agenda?vista=dia&fecha=${f}`} className="hover:underline" title="Ver ese día hora por hora">
                  {fechaConDia(f)}
                </Link>
                {feriados.has(f) && (
                  <span className="block truncate text-[11px] font-normal text-red-600 dark:text-red-400" title={feriados.get(f)}>
                    Feriado
                  </span>
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {aulas.map((aula) => {
            const propios = usos.filter((u) => u.aula_id === aula.id);
            const ocupados = minutosOcupados(propios);
            return (
              <tr key={aula.id} className="align-top">
                <th scope="row" className="sticky left-0 z-10 border-b border-zinc-100 bg-white px-3 py-2 text-left font-normal dark:border-zinc-800/70 dark:bg-zinc-900">
                  <Link
                    href={`/agenda?vista=semana&aula=${aula.id}&fecha=${lunes}`}
                    className="text-sm font-medium hover:underline"
                    title="Ver la semana de esta aula hora por hora"
                  >
                    {aula.nombre}
                  </Link>
                  <span className="mt-0.5 block text-zinc-500 dark:text-zinc-400">
                    {[
                      aula.capacidad ? `${aula.capacidad} personas` : null,
                      aula.inactiva ? "desactivada" : null,
                      ocupados > 0 ? `${horasLegibles(ocupados)} ocupada` : "libre toda la semana",
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </th>
                {fechas.map((f) => {
                  const feriado = feriados.get(f);
                  const delDia = propios
                    .filter((u) => u.fecha === f)
                    .sort((a, b) => a.hora_inicio.localeCompare(b.hora_inicio));
                  const activos = delDia.filter((u) => u.estado === "activa");
                  // En un feriado se suspende todo: mostrar cada clase tachada no aporta.
                  const visibles = feriado ? activos : delDia;
                  return (
                    <td key={f} className={`min-w-[150px] border-b border-l border-zinc-100 p-1.5 dark:border-zinc-800/70 ${feriado ? "rayado" : ""}`}>
                      <Pista
                        orientacion="horizontal"
                        barra
                        aula={aula}
                        fecha={f}
                        ocupados={tomadas(activos)}
                        bloqueo={feriado ? `Feriado: ${feriado}` : aula.inactiva ? "Aula desactivada" : undefined}
                        className="relative mb-1.5 h-4 rounded bg-zinc-200/70 dark:bg-zinc-800"
                        style={marcasDeHora}
                      >
                        {activos.map((u) => (
                          <span
                            key={u.id}
                            aria-hidden="true"
                            title={descripcion(u)}
                            className={`absolute inset-y-0 rounded-sm ${puntoDeArea({ id: u.area_id, tipo: u.area_tipo })} ${atenuar(u) ? "opacity-30" : ""}`}
                            style={{
                              left: `${porcentaje(u.hora_inicio)}%`,
                              width: `calc(${porcentaje(u.hora_fin) - porcentaje(u.hora_inicio)}% - 1px)`,
                            }}
                          />
                        ))}
                      </Pista>
                      {feriado && visibles.length === 0 ? (
                        <p className="px-1 text-zinc-500 dark:text-zinc-400">{feriado}</p>
                      ) : (
                        <div className="space-y-1">
                          {visibles.map((u) => (
                            <EntradaEdificio key={u.id} uso={u} atenuada={atenuar(u)} />
                          ))}
                        </div>
                      )}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** La explicación de los colores, debajo de las grillas. */
export function Referencias() {
  return (
    <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-zinc-500 dark:text-zinc-400">
      <span className="flex items-center gap-1.5">
        <span className="h-3 w-3 rounded-sm border-l-4 border-emerald-500 bg-emerald-50 dark:bg-emerald-950" />
        Un color por carrera
      </span>
      <span className="flex items-center gap-1.5">
        <span className="h-3 w-3 rounded-sm border-l-4 border-slate-500 bg-slate-100 dark:bg-slate-800" />
        Secretarías y áreas
      </span>
      <span className="flex items-center gap-1.5">
        <span className="h-3 w-3 rounded-sm ring-2 ring-amber-400" />
        Cambio de aula u horario solo ese día
      </span>
      <span className="flex items-center gap-1.5">
        <span className="rayado h-3 w-3 rounded-sm border-l-4 border-zinc-400 bg-zinc-100 dark:bg-zinc-800" />
        Suspendida
      </span>
    </div>
  );
}
