"use client";

import Link from "next/link";
import { startTransition, useActionState, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, CalendarRange, CheckCircle2, CalendarDays, Search } from "lucide-react";
import { crearAsignacion, type ResultadoAsignar } from "@/app/acciones";
import type { Persona } from "@/components/CampoInvitados";
import { DIAS_CORTOS, DIAS, fechasDelDia, esFecha, finDeExamen } from "@/lib/fechas";
import { botonPrimario, campo, etiqueta, tarjeta } from "@/components/ui";
import { CasillaPublica } from "@/components/CasillaPublica";
import { CasillaExamen, useHorario } from "@/components/CasillaExamen";
import { CamposCalendario } from "@/components/CamposCalendario";

type AreaOpcion = { id: number; nombre: string; tipo: "carrera" | "secretaria"; examen_minutos: number };
type MateriaOpcion = { id: number; area_id: number; nombre: string; anio: number | null };
type AulaOpcion = { id: number; nombre: string; capacidad: number; equipamiento: string | null };

export type ValoresIniciales = {
  tipo?: "especifica" | "recurrente";
  aula?: string;
  fecha?: string;
  desde?: string;
  hasta?: string;
  dias?: number[];
  hi?: string;
  hf?: string;
  /** Desde «Exámenes»: la carrera elegida y la casilla ya marcada. */
  area?: string;
  examen?: boolean;
};

const CLAVE_RANGO = "aulas:rango-serie";

export function FormAsignar({
  areas,
  materias,
  aulas,
  hoy,
  inicial,
  calendario,
  personas,
}: {
  areas: AreaOpcion[];
  materias: MateriaOpcion[];
  aulas: AulaOpcion[];
  hoy: string;
  inicial: ValoresIniciales;
  /** El calendario de la facultad, si Google Calendar está conectado. */
  calendario: string | null;
  /** Las cuentas de la app, para sugerirlas como invitados. */
  personas: Persona[];
}) {
  const [resultado, accion, enviando] = useActionState<ResultadoAsignar, FormData>(crearAsignacion, null);

  const [tipo, setTipo] = useState<"especifica" | "recurrente">(inicial.tipo ?? "especifica");
  // Con una sola carrera o área a cargo, ya viene elegida.
  const [areaId, setAreaId] = useState(
    areas.length === 1 ? String(areas[0].id) : areas.some((a) => String(a.id) === inicial.area) ? inicial.area! : ""
  );
  const [materiaId, setMateriaId] = useState("");
  const [actividad, setActividad] = useState("");
  const [comision, setComision] = useState("");
  const [docente, setDocente] = useState("");
  const [acompanantes, setAcompanantes] = useState("");
  const [observaciones, setObservaciones] = useState("");
  // null = lo que corresponde al área: visible si es una carrera.
  const [publicaElegida, setPublicaElegida] = useState<boolean | null>(null);
  const [aulaId, setAulaId] = useState(inicial.aula ?? "");
  const [fecha, setFecha] = useState(inicial.fecha ?? hoy);
  const [desde, setDesde] = useState(inicial.desde ?? "");
  const [hasta, setHasta] = useState(inicial.hasta ?? "");
  const [dias, setDias] = useState<number[]>(inicial.dias ?? []);
  const area = areas.find((a) => String(a.id) === areaId);
  const { hi, hf, examen, cambiarInicio, cambiarFin, cambiarExamen } = useHorario(
    inicial.hi ?? "08:00",
    inicial.hf ?? (inicial.examen ? finDeExamen(inicial.hi ?? "08:00", area?.examen_minutos) : "10:00"),
    area?.examen_minutos,
    inicial.examen
  );

  // Al cargar el cuatrimestre se repite el mismo rango muchas veces: se
  // recuerda el último en este navegador.
  useEffect(() => {
    if (inicial.desde || inicial.hasta) return;
    try {
      const guardado = JSON.parse(localStorage.getItem(CLAVE_RANGO) ?? "null");
      if (guardado && esFecha(guardado.desde) && esFecha(guardado.hasta) && guardado.hasta >= hoy) {
        setDesde(guardado.desde);
        setHasta(guardado.hasta);
      }
    } catch {
      // Nada guardado o almacenamiento bloqueado.
    }
  }, [inicial.desde, inicial.hasta, hoy]);

  useEffect(() => {
    if (!esFecha(desde) || !esFecha(hasta)) return;
    try {
      localStorage.setItem(CLAVE_RANGO, JSON.stringify({ desde, hasta }));
    } catch {
      // Sin almacenamiento: no pasa nada.
    }
  }, [desde, hasta]);

  const materiasDelArea = useMemo(
    () => materias.filter((m) => String(m.area_id) === areaId),
    [materias, areaId]
  );
  const aula = aulas.find((a) => String(a.id) === aulaId);
  // Las mesas de examen son de una carrera y de una sola fecha.
  const puedeSerExamen = tipo === "especifica" && area?.tipo === "carrera";
  const esExamen = puedeSerExamen && examen;

  const cantidadFechas = useMemo(() => {
    if (tipo !== "recurrente" || !esFecha(desde) || !esFecha(hasta) || hasta < desde) return 0;
    const inicio = desde < hoy ? hoy : desde;
    return dias.reduce((total, d) => total + fechasDelDia(inicio, hasta, d).length, 0);
  }, [tipo, desde, hasta, dias, hoy]);

  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (resultado) panel.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [resultado]);

  const enlaceDisponibilidad = (() => {
    const p = new URLSearchParams({ hi, hf });
    if (tipo === "especifica") {
      p.set("modo", "fecha");
      p.set("fecha", fecha);
    } else {
      p.set("modo", "dia");
      p.set("dia", String(dias[0] ?? 1));
      if (desde) p.set("desde", desde);
      if (hasta) p.set("hasta", hasta);
    }
    return `/disponibilidad?${p.toString()}`;
  })();

  const alternarDia = (d: number) =>
    setDias((actuales) =>
      actuales.includes(d) ? actuales.filter((x) => x !== d) : [...actuales, d].sort()
    );

  const carreras = areas.filter((a) => a.tipo === "carrera");
  const secretarias = areas.filter((a) => a.tipo === "secretaria");

  return (
    <form
      action={accion}
      // Se despacha a mano para que React no vacíe el formulario después de
      // guardar: al cargar un cuatrimestre se reusan el rango, los días y el
      // horario de una materia a la siguiente.
      onSubmit={(e) => {
        e.preventDefault();
        const datos = new FormData(e.currentTarget);
        startTransition(() => accion(datos));
      }}
      className="space-y-6"
    >
      <input type="hidden" name="tipo" value={tipo} />

      <div className="grid gap-6 lg:grid-cols-2">
        {/* ------------------------------------------------ Qué */}
        <section className={`${tarjeta} space-y-4 p-5`}>
          <h2 className="text-sm font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
            Qué se dicta
          </h2>

          <div>
            <label htmlFor="area_id" className={etiqueta}>
              Carrera o área
            </label>
            <select
              id="area_id"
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
                {carreras.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.nombre}
                  </option>
                ))}
              </optgroup>
              <optgroup label="Secretarías y áreas">
                {secretarias.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.nombre}
                  </option>
                ))}
              </optgroup>
            </select>
          </div>

          {area && materiasDelArea.length > 0 && (
            <div>
              <label htmlFor="materia_id" className={etiqueta}>
                Materia
              </label>
              <select
                id="materia_id"
                name="materia_id"
                value={materiaId}
                onChange={(e) => setMateriaId(e.target.value)}
                className={campo}
              >
                <option value="">Otra actividad (escribila abajo)</option>
                {materiasDelArea.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.anio ? `${m.anio}.º año · ` : ""}
                    {m.nombre}
                  </option>
                ))}
              </select>
            </div>
          )}

          {puedeSerExamen && <CasillaExamen marcada={examen} alCambiar={cambiarExamen} />}

          <div>
            <label htmlFor="actividad" className={etiqueta}>
              {materiaId ? "Detalle (opcional)" : "Actividad"}
            </label>
            <input
              id="actividad"
              name="actividad"
              value={actividad}
              onChange={(e) => setActividad(e.target.value)}
              required={!materiaId}
              placeholder={
                esExamen
                  ? materiaId ? "Ej.: Francés, 1.er llamado" : "Ej.: Seminario electivo"
                  : materiaId ? "Ej.: Clase de consulta, recuperatorio" : "Ej.: Reunión de Consejo, jornada, taller"
              }
              className={campo}
            />
            {area && area.tipo === "carrera" && materiasDelArea.length === 0 && (
              <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                Esta carrera todavía no tiene materias cargadas. Se agregan en Administración → Materias.
              </p>
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="comision" className={etiqueta}>
                Comisión
              </label>
              <input
                id="comision"
                name="comision"
                value={comision}
                onChange={(e) => setComision(e.target.value)}
                placeholder="Ej.: A, 1.º B, Única"
                className={campo}
              />
            </div>
            <div>
              <label htmlFor="docente" className={etiqueta}>
                {esExamen ? "Preside la mesa" : "Docente o responsable"}
              </label>
              <input
                id="docente"
                name="docente"
                value={docente}
                onChange={(e) => setDocente(e.target.value)}
                placeholder={esExamen ? "Apellido, Nombre" : undefined}
                className={campo}
              />
            </div>
            {esExamen && (
              <div className="sm:col-span-2">
                <label htmlFor="acompanantes" className={etiqueta}>
                  Acompañantes
                </label>
                <input
                  id="acompanantes"
                  name="acompanantes"
                  value={acompanantes}
                  onChange={(e) => setAcompanantes(e.target.value)}
                  placeholder="Apellido, Nombre; Apellido, Nombre"
                  className={campo}
                />
              </div>
            )}
          </div>

          <div>
            <label htmlFor="observaciones" className={etiqueta}>
              Observaciones
            </label>
            <textarea
              id="observaciones"
              name="observaciones"
              rows={2}
              value={observaciones}
              onChange={(e) => setObservaciones(e.target.value)}
              placeholder="Lo que haga falta saber: equipamiento, cantidad de personas…"
              className={campo}
            />
          </div>

          <CasillaPublica
            marcada={publicaElegida ?? area?.tipo !== "secretaria"}
            alCambiar={setPublicaElegida}
          />
        </section>

        {/* ------------------------------------------------ Dónde y cuándo */}
        <section className={`${tarjeta} space-y-4 p-5`}>
          <h2 className="text-sm font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
            Dónde y cuándo
          </h2>

          <div className="grid grid-cols-2 gap-2 rounded-lg bg-zinc-100 p-1 dark:bg-zinc-800">
            {(
              [
                ["especifica", "Una fecha", CalendarDays],
                ["recurrente", "Todas las semanas", CalendarRange],
              ] as const
            ).map(([valor, texto, Icono]) => (
              <button
                key={valor}
                type="button"
                onClick={() => setTipo(valor)}
                aria-pressed={tipo === valor}
                className={`flex items-center justify-center gap-2 rounded-md px-3 py-2 text-sm font-medium transition ${
                  tipo === valor
                    ? "bg-white text-zinc-900 shadow-sm dark:bg-zinc-950 dark:text-zinc-100"
                    : "text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200"
                }`}
              >
                <Icono className="h-4 w-4" />
                {texto}
              </button>
            ))}
          </div>

          <div>
            <div className="flex items-end justify-between gap-2">
              <label htmlFor="aula_id" className={etiqueta}>
                Aula
              </label>
              <Link
                href={enlaceDisponibilidad}
                className="mb-1 inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:underline dark:text-emerald-400"
              >
                <Search className="h-3 w-3" />
                ¿Cuál está libre?
              </Link>
            </div>
            <select
              id="aula_id"
              name="aula_id"
              required
              value={aulaId}
              onChange={(e) => setAulaId(e.target.value)}
              className={campo}
            >
              <option value="">Elegí…</option>
              {aulas.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.nombre}
                  {a.capacidad > 0 ? ` · ${a.capacidad} personas` : ""}
                </option>
              ))}
            </select>
            {aula?.equipamiento && (
              <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">{aula.equipamiento}</p>
            )}
          </div>

          {tipo === "especifica" ? (
            <div>
              <label htmlFor="fecha" className={etiqueta}>
                Fecha
              </label>
              <input
                id="fecha"
                name="fecha"
                type="date"
                min={hoy}
                required
                value={fecha}
                onChange={(e) => setFecha(e.target.value)}
                className={campo}
              />
            </div>
          ) : (
            <>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="desde" className={etiqueta}>
                    Desde
                  </label>
                  <input
                    id="desde"
                    name="desde"
                    type="date"
                    required
                    value={desde}
                    onChange={(e) => setDesde(e.target.value)}
                    className={campo}
                  />
                </div>
                <div>
                  <label htmlFor="hasta" className={etiqueta}>
                    Hasta
                  </label>
                  <input
                    id="hasta"
                    name="hasta"
                    type="date"
                    required
                    min={desde || hoy}
                    value={hasta}
                    onChange={(e) => setHasta(e.target.value)}
                    className={campo}
                  />
                </div>
              </div>
              <fieldset>
                <legend className={etiqueta}>Días de la semana</legend>
                <div className="grid grid-cols-6 gap-1.5">
                  {[1, 2, 3, 4, 5, 6].map((d) => (
                    <label
                      key={d}
                      title={DIAS[d]}
                      className={`flex cursor-pointer select-none items-center justify-center rounded-lg border px-2 py-2 text-sm font-medium transition ${
                        dias.includes(d)
                          ? "border-emerald-600 bg-emerald-600 text-white"
                          : "border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
                      }`}
                    >
                      <input
                        type="checkbox"
                        name="dias"
                        value={d}
                        checked={dias.includes(d)}
                        onChange={() => alternarDia(d)}
                        className="sr-only"
                      />
                      {DIAS_CORTOS[d]}
                    </label>
                  ))}
                </div>
                <p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">
                  {cantidadFechas > 0
                    ? `Se van a cargar hasta ${cantidadFechas} fechas. Los feriados se saltean solos.`
                    : "Elegí el rango y uno o más días."}
                  {desde && desde < hoy && " Las fechas anteriores a hoy no se cargan."}
                </p>
              </fieldset>
            </>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="hora_inicio" className={etiqueta}>
                De
              </label>
              <input
                id="hora_inicio"
                name="hora_inicio"
                type="time"
                min="07:00"
                max="23:00"
                step={300}
                required
                value={hi}
                onChange={(e) => cambiarInicio(e.target.value)}
                className={campo}
              />
            </div>
            <div>
              <label htmlFor="hora_fin" className={etiqueta}>
                A
              </label>
              <input
                id="hora_fin"
                name="hora_fin"
                type="time"
                min="07:00"
                max="23:00"
                step={300}
                required
                value={hf}
                onChange={(e) => cambiarFin(e.target.value)}
                className={campo}
              />
            </div>
          </div>

          {tipo === "especifica" && calendario && <CamposCalendario calendario={calendario} personas={personas} />}
        </section>
      </div>

      <div ref={panel}>
        {resultado && <PanelResultado resultado={resultado} />}
      </div>

      <div className="flex justify-end">
        <button type="submit" disabled={enviando} className={`${botonPrimario} px-6 py-2.5`}>
          {enviando ? "Revisando choques…" : "Asignar aula"}
        </button>
      </div>
    </form>
  );
}

function PanelResultado({ resultado }: { resultado: NonNullable<ResultadoAsignar> }) {
  const ok = resultado.ok;
  return (
    <div
      key={resultado.envio}
      role={ok ? "status" : "alert"}
      className={`rounded-xl border p-4 text-sm ${
        ok
          ? "border-emerald-200 bg-emerald-50 text-emerald-950 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-50"
          : "border-red-200 bg-red-50 text-red-950 dark:border-red-900 dark:bg-red-950/50 dark:text-red-50"
      }`}
    >
      <p className="flex items-start gap-2 font-medium">
        {ok ? (
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
        ) : (
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
        )}
        {resultado.mensaje}
      </p>
      {resultado.creadas && resultado.creadas.length > 0 && (
        <ul className="mt-2 space-y-1 pl-6">
          {resultado.creadas.map((c) => (
            <li key={c.id}>
              <Link href={`/asignaciones/${c.id}`} className="underline underline-offset-2">
                {c.etiqueta}
              </Link>
            </li>
          ))}
        </ul>
      )}
      {resultado.comparte && (
        <p className="mt-2 flex items-start gap-2 rounded-lg bg-amber-100 px-3 py-2 text-amber-950 dark:bg-amber-900/50 dark:text-amber-50">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          {resultado.comparte}
        </p>
      )}
      {resultado.atencion && (
        <p className="mt-2 flex items-start gap-2 rounded-lg bg-amber-100 px-3 py-2 text-amber-950 dark:bg-amber-900/50 dark:text-amber-50">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          {resultado.atencion} Se puede reintentar desde el detalle de la reserva.
        </p>
      )}
      {resultado.detalles && resultado.detalles.length > 0 && (
        <ul className="mt-2 space-y-0.5 pl-6 text-xs opacity-90">
          {resultado.detalles.map((d, i) => (
            <li key={i}>{d}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
