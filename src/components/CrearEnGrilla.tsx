"use client";

/**
 * Crear una asignación directamente sobre la agenda, como en un calendario:
 * se arrastra sobre un espacio libre (o se toca uno) y aparece un formulario
 * corto con el aula, la fecha y el horario ya puestos.
 *
 * Solo está activo para quien ingresó con la contraseña: sin el proveedor
 * (la agenda pública) las pistas son divs comunes. Guardar usa la misma acción
 * que la pestaña «Asignar aula», así que las reglas y el control de choques
 * son exactamente los mismos.
 */

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  createContext,
  startTransition,
  useActionState,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { AlertTriangle, CheckCircle2, X } from "lucide-react";
import { crearAsignacion, type ResultadoAsignar } from "@/app/acciones";
import {
  DIAS_PLURAL,
  DURACION_MINIMA_MIN,
  HORA_APERTURA,
  HORA_CIERRE,
  capitalizar,
  diaSemana,
  esFecha,
  fechaLarga,
  minutos,
} from "@/lib/fechas";
import { botonPrimario, botonSecundario, campo, etiqueta } from "@/components/ui";
import { CasillaPublica } from "@/components/CasillaPublica";
import { CasillaExamen, useHorario } from "@/components/CasillaExamen";
import { CamposCalendario } from "@/components/CamposCalendario";
import type { Persona } from "@/components/CampoInvitados";

type AreaOpcion = { id: number; nombre: string; tipo: "carrera" | "secretaria"; examen_minutos: number };
type MateriaOpcion = { id: number; area_id: number; nombre: string; anio: number | null };
type Pedido = { aula: { id: number; nombre: string }; fecha: string; hi: string; hf: string };

const INICIO = minutos(HORA_APERTURA);
const FIN = minutos(HORA_CIERRE);
const RANGO = FIN - INICIO;
/** El arrastre avanza de a cuarto de hora. */
const PASO = 15;
/** Un toque sin arrastrar pide dos horas, si entran. */
const DURACION_TOQUE = 120;

/** Las mismas claves que usa el formulario de «Asignar aula». */
const CLAVE_RANGO = "aulas:rango-serie";
const CLAVE_AREA = "aulas:ultima-area";

const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

const Contexto = createContext<{ hoy: string; abrir: (p: Pedido) => void } | null>(null);

/* ====================================================================== */
/* Proveedor: el formulario emergente y el aviso de «listo»                */
/* ====================================================================== */

export function ProveedorCreacion({
  areas,
  materias,
  hoy,
  calendario,
  personas,
  children,
}: {
  areas: AreaOpcion[];
  materias: MateriaOpcion[];
  hoy: string;
  /** El calendario de la facultad, si Google Calendar está conectado. */
  calendario: string | null;
  personas: Persona[];
  children: React.ReactNode;
}) {
  const [pedido, setPedido] = useState<(Pedido & { n: number }) | null>(null);
  const [listo, setListo] = useState<NonNullable<ResultadoAsignar> | null>(null);
  const contador = useRef(0);

  const valor = useMemo(
    () => ({ hoy, abrir: (p: Pedido) => setPedido({ ...p, n: ++contador.current }) }),
    [hoy]
  );

  useEffect(() => {
    if (!listo) return;
    // Con un aviso (de Google o de aula compartida), más tiempo para leerlo.
    const t = setTimeout(() => setListo(null), listo.atencion || listo.comparte ? 20000 : 8000);
    return () => clearTimeout(t);
  }, [listo]);

  return (
    <Contexto.Provider value={valor}>
      {children}
      {pedido && (
        <DialogoNueva
          key={pedido.n}
          pedido={pedido}
          areas={areas}
          materias={materias}
          hoy={hoy}
          calendario={calendario}
          personas={personas}
          onCerrar={() => setPedido(null)}
          onListo={(r) => {
            setPedido(null);
            setListo(r);
          }}
        />
      )}
      {listo && (
        <div
          role="status"
          className="fixed bottom-4 left-1/2 z-50 flex w-[min(34rem,calc(100vw-2rem))] -translate-x-1/2 items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-950 shadow-lg dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-50"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <div className="flex-1">
            <p className="font-medium">{listo.mensaje}</p>
            {listo.detalles?.map((d, i) => (
              <p key={i} className="text-xs opacity-90">
                {d}
              </p>
            ))}
            {listo.comparte && (
              <p className="mt-1 flex items-start gap-1.5 rounded-md bg-amber-100 px-2 py-1 text-xs text-amber-950 dark:bg-amber-950 dark:text-amber-100">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{listo.comparte}</span>
              </p>
            )}
            {listo.atencion && (
              <p className="mt-1 flex items-start gap-1.5 rounded-md bg-amber-100 px-2 py-1 text-xs text-amber-950 dark:bg-amber-950 dark:text-amber-100">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{listo.atencion} Se puede reintentar desde el detalle de la reserva.</span>
              </p>
            )}
            {listo.creadas?.[0] && (
              <Link href={`/asignaciones/${listo.creadas[0].id}`} className="mt-1 inline-block text-xs underline underline-offset-2">
                Ver la asignación
              </Link>
            )}
          </div>
          <button type="button" onClick={() => setListo(null)} aria-label="Cerrar aviso" className="opacity-70 hover:opacity-100">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
    </Contexto.Provider>
  );
}

/* ====================================================================== */
/* Pista: una fila de la vista Día, una columna de la vista Semana o la    */
/* barra de un día en la Semana completa                                  */
/* ====================================================================== */

export function Pista({
  orientacion,
  aula,
  fecha,
  ocupados,
  bloqueo,
  barra = false,
  className,
  style,
  children,
}: {
  /** «horizontal»: la hora corre de izquierda a derecha (vista Día). */
  orientacion: "horizontal" | "vertical";
  aula: { id: number; nombre: string };
  fecha: string;
  /** Las franjas ya tomadas en esta pista, «HH:MM», solo las activas. */
  ocupados: [string, string][];
  /** Si no se puede asignar acá (feriado, aula desactivada), el motivo. */
  bloqueo?: string;
  /**
   * Una barra finita (la Semana completa): el horario elegido no entra
   * adentro, así que se muestra en una etiqueta debajo.
   */
  barra?: boolean;
  className?: string;
  style?: React.CSSProperties;
  children?: React.ReactNode;
}) {
  const ctx = useContext(Contexto);
  const ref = useRef<HTMLDivElement>(null);
  const tipoPuntero = useRef<string>("mouse");
  const [arrastre, setArrastre] = useState<{ ancla: number; actual: number } | null>(null);

  // En la barra finita de la Semana completa, de a media hora: de a cuarto
  // serían un par de píxeles y costaría caer en una hora redonda.
  const paso = barra ? 30 : PASO;
  const pasada = ctx ? fecha < ctx.hoy : true;
  const habilitada = !!ctx && !pasada && !bloqueo;
  const tomados = useMemo(() => ocupados.map(([a, b]) => [minutos(a), minutos(b)] as const), [ocupados]);
  const choca = (ini: number, fin: number) => tomados.some(([a, b]) => ini < b && fin > a);

  if (!ctx) {
    return (
      <div className={className} style={style}>
        {children}
      </div>
    );
  }

  /** El minuto del día bajo el puntero, redondeado hacia abajo al paso. */
  const minutoEn = (x: number, y: number) => {
    const r = ref.current!.getBoundingClientRect();
    const proporcion = orientacion === "horizontal" ? (x - r.left) / r.width : (y - r.top) / r.height;
    const m = INICIO + Math.min(Math.max(proporcion, 0), 0.9999) * RANGO;
    return Math.floor(m / paso) * paso;
  };

  /** Del arrastre a un horario: incluye el tramo (cuarto o media hora) donde se soltó. */
  const franjaDeArrastre = (a: { ancla: number; actual: number }) => {
    let ini = Math.min(a.ancla, a.actual);
    let fin = Math.max(a.ancla, a.actual) + paso;
    if (fin - ini < DURACION_MINIMA_MIN) {
      fin = ini + DURACION_MINIMA_MIN;
      if (fin > FIN) {
        fin = FIN;
        ini = FIN - DURACION_MINIMA_MIN;
      }
    }
    return { ini, fin };
  };

  /** Un toque: arranca en la media hora y dura dos horas, o hasta lo próximo ocupado. */
  const franjaDeToque = (m: number) => {
    const ini = Math.floor(m / 30) * 30;
    const siguiente = Math.min(FIN, ...tomados.filter(([a]) => a >= ini).map(([a]) => a));
    const fin = Math.min(ini + DURACION_TOQUE, siguiente);
    return { ini, fin };
  };

  const abrir = (ini: number, fin: number) => {
    if (fin - ini < DURACION_MINIMA_MIN || choca(ini, fin)) return;
    ctx.abrir({ aula, fecha, hi: hhmm(ini), hf: hhmm(fin) });
  };

  const sobreBloque = (t: EventTarget) => t instanceof Element && !!t.closest("a");

  const fantasma = arrastre ? franjaDeArrastre(arrastre) : null;
  const fantasmaChoca = fantasma ? choca(fantasma.ini, fantasma.fin) : false;
  const posicion = (ini: number, fin: number): React.CSSProperties => {
    const desde = ((ini - INICIO) / RANGO) * 100;
    const largo = ((fin - ini) / RANGO) * 100;
    return orientacion === "horizontal"
      ? { left: `calc(${desde}% + 1px)`, width: `calc(${largo}% - 2px)` }
      : { top: `calc(${desde}% + 1px)`, height: `calc(${largo}% - 2px)` };
  };

  return (
    <div
      ref={ref}
      className={`${className ?? ""} ${habilitada ? "cursor-cell select-none" : ""}`}
      style={style}
      title={habilitada ? "Arrastrá para asignar este espacio" : bloqueo}
      onPointerDown={(e) => {
        tipoPuntero.current = e.pointerType;
        if (!habilitada || e.pointerType === "touch" || e.button !== 0 || sobreBloque(e.target)) return;
        e.preventDefault();
        try {
          // Así el arrastre sigue aunque el puntero salga de la columna.
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // Sin captura también funciona mientras no se salga.
        }
        const m = minutoEn(e.clientX, e.clientY);
        setArrastre({ ancla: m, actual: m });
      }}
      onPointerMove={(e) => {
        if (!arrastre) return;
        const m = minutoEn(e.clientX, e.clientY);
        if (m !== arrastre.actual) setArrastre({ ...arrastre, actual: m });
      }}
      onPointerUp={() => {
        if (!arrastre) return;
        const { ancla, actual } = arrastre;
        setArrastre(null);
        const { ini, fin } = ancla === actual ? franjaDeToque(ancla) : franjaDeArrastre(arrastre);
        abrir(ini, fin);
      }}
      onPointerCancel={() => setArrastre(null)}
      onClick={(e) => {
        // En pantallas táctiles no se arrastra (se mueve la página): un toque
        // sobre un espacio libre pide el horario por defecto.
        if (!habilitada || tipoPuntero.current !== "touch" || sobreBloque(e.target)) return;
        const { ini, fin } = franjaDeToque(minutoEn(e.clientX, e.clientY));
        abrir(ini, fin);
      }}
    >
      {children}
      {fantasma && barra && (
        <>
          <div
            aria-hidden
            style={posicion(fantasma.ini, fantasma.fin)}
            className={`pointer-events-none absolute inset-y-0 z-10 rounded-sm ${fantasmaChoca ? "bg-red-500/70" : "bg-emerald-500/80"}`}
          />
          <span
            aria-hidden
            // Hacia la derecha si arranca en la primera mitad del día; si no, hacia la izquierda.
            style={
              fantasma.ini - INICIO < RANGO / 2
                ? { left: `${((fantasma.ini - INICIO) / RANGO) * 100}%` }
                : { right: `${100 - ((fantasma.fin - INICIO) / RANGO) * 100}%` }
            }
            className={`pointer-events-none absolute top-full z-30 mt-1 whitespace-nowrap rounded-md border px-1.5 py-0.5 text-[11px] font-semibold shadow-sm ${
              fantasmaChoca
                ? "border-red-500 bg-red-50 text-red-800 dark:bg-red-950 dark:text-red-200"
                : "border-emerald-500 bg-emerald-50 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-100"
            }`}
          >
            {fantasmaChoca ? "Ocupada" : "Nueva"} {hhmm(fantasma.ini)}–{hhmm(fantasma.fin)}
          </span>
        </>
      )}
      {fantasma && !barra && (
        <div
          aria-hidden
          style={posicion(fantasma.ini, fantasma.fin)}
          className={`pointer-events-none absolute z-10 overflow-hidden rounded-md border-2 border-dashed px-1.5 py-0.5 text-[11px] font-semibold leading-tight shadow-sm ${
            orientacion === "horizontal" ? "inset-y-1" : "inset-x-1"
          } ${
            fantasmaChoca
              ? "border-red-500 bg-red-50/90 text-red-800 dark:bg-red-950/80 dark:text-red-200"
              : "border-emerald-500 bg-emerald-50/90 text-emerald-900 dark:bg-emerald-950/80 dark:text-emerald-100"
          }`}
        >
          <span className="block truncate">{fantasmaChoca ? "Ocupada" : "Nueva"}</span>
          <span className="block truncate font-normal">
            {hhmm(fantasma.ini)}–{hhmm(fantasma.fin)}
          </span>
        </div>
      )}
    </div>
  );
}

/* ====================================================================== */
/* El formulario corto                                                     */
/* ====================================================================== */

function DialogoNueva({
  pedido,
  areas,
  materias,
  hoy,
  calendario,
  personas,
  onCerrar,
  onListo,
}: {
  pedido: Pedido;
  areas: AreaOpcion[];
  materias: MateriaOpcion[];
  hoy: string;
  calendario: string | null;
  personas: Persona[];
  onCerrar: () => void;
  onListo: (r: NonNullable<ResultadoAsignar>) => void;
}) {
  const router = useRouter();
  const dialogo = useRef<HTMLDialogElement>(null);
  const [resultado, accion, enviando] = useActionState<ResultadoAsignar, FormData>(crearAsignacion, null);

  const dia = diaSemana(pedido.fecha);
  const [serie, setSerie] = useState(false);
  const [desde, setDesde] = useState(pedido.fecha);
  const [hasta, setHasta] = useState("");
  // Con una sola carrera o área a cargo, ya viene elegida.
  const [areaId, setAreaId] = useState(areas.length === 1 ? String(areas[0].id) : "");
  const area = areas.find((a) => String(a.id) === areaId);
  const { hi, hf, examen, cambiarInicio, cambiarFin, cambiarExamen } = useHorario(pedido.hi, pedido.hf, area?.examen_minutos);
  const [materiaId, setMateriaId] = useState("");
  // null = lo que corresponde al área: visible si es una carrera.
  const [publicaElegida, setPublicaElegida] = useState<boolean | null>(null);

  useEffect(() => {
    dialogo.current?.showModal();
    try {
      const guardada = localStorage.getItem(CLAVE_AREA);
      if (guardada && areas.some((a) => String(a.id) === guardada)) setAreaId(guardada);
      // El cuatrimestre que se viene cargando, si incluye este día.
      const rango = JSON.parse(localStorage.getItem(CLAVE_RANGO) ?? "null");
      if (rango && esFecha(rango.desde) && esFecha(rango.hasta) && rango.desde <= pedido.fecha && pedido.fecha <= rango.hasta) {
        setDesde(rango.desde);
        setHasta(rango.hasta);
      }
    } catch {
      // Sin almacenamiento: se arranca de cero.
    }
  }, [areas, pedido.fecha]);

  useEffect(() => {
    if (!resultado?.ok) return;
    try {
      localStorage.setItem(CLAVE_AREA, areaId);
      if (serie) localStorage.setItem(CLAVE_RANGO, JSON.stringify({ desde, hasta }));
    } catch {
      // Nada.
    }
    router.refresh();
    onListo(resultado);
    // Solo cuando llega un resultado nuevo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resultado]);

  // Las mesas de examen son de una carrera y de una sola fecha.
  const puedeSerExamen = !serie && area?.tipo === "carrera";
  const esExamen = puedeSerExamen && examen;
  const delArea = materias.filter((m) => String(m.area_id) === areaId);
  const porAnio = [...new Set(delArea.map((m) => m.anio))].sort((a, b) => (a ?? 99) - (b ?? 99));

  const masOpciones = (() => {
    const p = new URLSearchParams({ aula: String(pedido.aula.id), hi, hf });
    if (serie) {
      p.set("modo", "dia");
      p.set("dia", String(dia));
      if (desde) p.set("desde", desde);
      if (hasta) p.set("hasta", hasta);
    } else {
      p.set("modo", "fecha");
      p.set("fecha", pedido.fecha);
    }
    return `/asignar?${p.toString()}`;
  })();

  return (
    <dialog
      ref={dialogo}
      onClose={onCerrar}
      onClick={(e) => {
        if (e.target === dialogo.current) dialogo.current?.close();
      }}
      aria-labelledby="nueva-titulo"
      className="m-auto w-[min(32rem,calc(100vw-2rem))] rounded-xl border border-zinc-200 bg-white p-0 text-zinc-900 shadow-xl backdrop:bg-zinc-950/40 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const datos = new FormData(e.currentTarget);
          startTransition(() => accion(datos));
        }}
        className="space-y-4 p-5"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="nueva-titulo" className="font-semibold">
              Nueva asignación
            </h2>
            <p className="text-sm text-zinc-500 dark:text-zinc-400">
              {pedido.aula.nombre} · {serie ? `${DIAS_PLURAL[dia]}` : capitalizar(fechaLarga(pedido.fecha, true))}
            </p>
          </div>
          <button type="button" onClick={() => dialogo.current?.close()} aria-label="Cerrar" className="rounded-md p-1 text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800">
            <X className="h-4 w-4" />
          </button>
        </div>

        <input type="hidden" name="tipo" value={serie ? "recurrente" : "especifica"} />
        <input type="hidden" name="aula_id" value={pedido.aula.id} />
        {serie ? <input type="hidden" name="dias" value={dia} /> : <input type="hidden" name="fecha" value={pedido.fecha} />}

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="n-hi" className={etiqueta}>
              De
            </label>
            <input id="n-hi" name="hora_inicio" type="time" min={HORA_APERTURA} max={HORA_CIERRE} step={300} required value={hi} onChange={(e) => cambiarInicio(e.target.value)} className={campo} />
          </div>
          <div>
            <label htmlFor="n-hf" className={etiqueta}>
              A
            </label>
            <input id="n-hf" name="hora_fin" type="time" min={HORA_APERTURA} max={HORA_CIERRE} step={300} required value={hf} onChange={(e) => cambiarFin(e.target.value)} className={campo} />
          </div>
        </div>

        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={serie} onChange={(e) => setSerie(e.target.checked)} className="h-4 w-4 accent-emerald-600" />
          Repetir todos los {DIAS_PLURAL[dia].toLowerCase()}
        </label>
        {serie && (
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="n-desde" className={etiqueta}>
                Desde
              </label>
              <input id="n-desde" name="desde" type="date" required value={desde} onChange={(e) => setDesde(e.target.value)} className={campo} />
            </div>
            <div>
              <label htmlFor="n-hasta" className={etiqueta}>
                Hasta
              </label>
              <input id="n-hasta" name="hasta" type="date" required min={desde || hoy} value={hasta} onChange={(e) => setHasta(e.target.value)} className={campo} />
            </div>
          </div>
        )}

        <div>
          <label htmlFor="n-area" className={etiqueta}>
            Carrera o área
          </label>
          <select
            id="n-area"
            name="area_id"
            required
            value={areaId}
            onChange={(e) => {
              setAreaId(e.target.value);
              setMateriaId("");
              setPublicaElegida(null);
            }}
            className={campo}
          >
            <option value="">Elegí…</option>
            <optgroup label="Carreras">
              {areas.filter((a) => a.tipo === "carrera").map((a) => (
                <option key={a.id} value={a.id}>
                  {a.nombre}
                </option>
              ))}
            </optgroup>
            <optgroup label="Secretarías y áreas">
              {areas.filter((a) => a.tipo === "secretaria").map((a) => (
                <option key={a.id} value={a.id}>
                  {a.nombre}
                </option>
              ))}
            </optgroup>
          </select>
        </div>

        {area && delArea.length > 0 && (
          <div>
            <label htmlFor="n-materia" className={etiqueta}>
              Materia
            </label>
            <select id="n-materia" name="materia_id" value={materiaId} onChange={(e) => setMateriaId(e.target.value)} className={campo}>
              <option value="">Otra actividad (escribila abajo)</option>
              {porAnio.map((anio) => (
                <optgroup key={anio ?? "sin"} label={anio ? `${anio}.º año` : "Sin año"}>
                  {delArea
                    .filter((m) => m.anio === anio)
                    .map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.nombre}
                      </option>
                    ))}
                </optgroup>
              ))}
            </select>
          </div>
        )}

        {puedeSerExamen && <CasillaExamen marcada={examen} alCambiar={cambiarExamen} />}

        <div>
          <label htmlFor="n-actividad" className={etiqueta}>
            {materiaId ? "Detalle (opcional)" : "Actividad"}
          </label>
          <input
            id="n-actividad"
            name="actividad"
            required={!materiaId}
            placeholder={
              esExamen
                ? materiaId ? "Ej.: Francés, 1.er llamado" : "Ej.: Seminario electivo"
                : materiaId ? "Ej.: Clase de consulta, recuperatorio" : "Ej.: Reunión de Consejo, jornada, taller"
            }
            className={campo}
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="n-comision" className={etiqueta}>
              Comisión
            </label>
            <input id="n-comision" name="comision" placeholder="Ej.: A, Única" className={campo} />
          </div>
          <div>
            <label htmlFor="n-docente" className={etiqueta}>
              {esExamen ? "Preside la mesa" : "Docente o responsable"}
            </label>
            <input id="n-docente" name="docente" placeholder={esExamen ? "Apellido, Nombre" : undefined} className={campo} />
          </div>
          {esExamen && (
            <div className="col-span-2">
              <label htmlFor="n-acompanantes" className={etiqueta}>
                Acompañantes
              </label>
              <input id="n-acompanantes" name="acompanantes" placeholder="Apellido, Nombre; Apellido, Nombre" className={campo} />
            </div>
          )}
        </div>

        <CasillaPublica marcada={publicaElegida ?? area?.tipo !== "secretaria"} alCambiar={setPublicaElegida} />

        {/* Como en «Asignar aula»: el evento, solo para una fecha suelta. */}
        {!serie && calendario && <CamposCalendario calendario={calendario} personas={personas} idBase="n-cal" />}

        {resultado && !resultado.ok && (
          <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-950 dark:border-red-900 dark:bg-red-950/50 dark:text-red-50">
            <p className="flex items-start gap-2 font-medium">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              {resultado.mensaje}
            </p>
            {resultado.detalles && (
              <ul className="mt-1 space-y-0.5 pl-6 text-xs opacity-90">
                {resultado.detalles.map((d, i) => (
                  <li key={i}>{d}</li>
                ))}
              </ul>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <Link href={masOpciones} className="text-sm font-medium text-emerald-700 hover:underline dark:text-emerald-400">
            Más opciones
          </Link>
          <div className="flex gap-2">
            <button type="button" onClick={() => dialogo.current?.close()} className={botonSecundario}>
              Cancelar
            </button>
            <button type="submit" disabled={enviando} className={botonPrimario}>
              {enviando ? "Revisando choques…" : "Guardar"}
            </button>
          </div>
        </div>
      </form>
    </dialog>
  );
}
