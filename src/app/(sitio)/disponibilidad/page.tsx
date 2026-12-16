import type { Metadata } from "next";
import Link from "next/link";
import { CheckCircle2, DoorClosed, DoorOpen, Info, Search, Users } from "lucide-react";
import { usuarioActual } from "@/lib/auth";
import { puedeCargarClases } from "@/lib/permisos";
import { feriadosEntre, listarAulas, ocupacionEn, segunQuienMira, titulo, type Ocurrencia } from "@/lib/datos";
import {
  DIAS,
  DIAS_PLURAL,
  diaSemana,
  esFecha,
  esHora,
  fechaCorta,
  fechaLarga,
  fechasDelDia,
  hoy,
  minutos,
  sumarDias,
} from "@/lib/fechas";
import { botonPrimario, botonChico, campo, etiqueta, tarjeta } from "@/components/ui";

export const metadata: Metadata = { title: "Disponibilidad" };
export const dynamic = "force-dynamic";

type Params = Record<string, string | undefined>;

export default async function Disponibilidad({ searchParams }: { searchParams: Promise<Params> }) {
  const p = await searchParams;
  const hoyStr = hoy();
  const modo = p.modo === "dia" ? "dia" : "fecha";
  const fecha = esFecha(p.fecha) ? p.fecha : hoyStr;
  const dia = Number(p.dia) >= 1 && Number(p.dia) <= 6 ? Number(p.dia) : Math.min(diaSemana(hoyStr), 6);
  const desde = esFecha(p.desde) ? p.desde : hoyStr;
  const hasta = esFecha(p.hasta) ? p.hasta : sumarDias(hoyStr, 120);
  const hi = esHora(p.hi) ? p.hi : "08:00";
  const hf = esHora(p.hf) ? p.hf : "10:00";
  const capacidad = Number(p.cap) > 0 ? Math.floor(Number(p.cap)) : 0;
  const consultado = esHora(p.hi) && esHora(p.hf);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold">Disponibilidad</h1>
        <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
          Qué aulas están libres en un horario: en una fecha, o todas las semanas durante un período.
        </p>
      </div>

      <form method="get" className={`${tarjeta} group space-y-4 p-5`}>
        <fieldset className="grid grid-cols-2 gap-2 rounded-lg bg-zinc-100 p-1 sm:inline-grid dark:bg-zinc-800">
          <legend className="sr-only">Tipo de consulta</legend>
          {(
            [
              ["fecha", "En una fecha"],
              ["dia", "Todas las semanas"],
            ] as const
          ).map(([valor, texto]) => (
            <label
              key={valor}
              className="cursor-pointer rounded-md px-4 py-2 text-center text-sm font-medium text-zinc-500 transition has-[:checked]:bg-white has-[:checked]:text-zinc-900 has-[:checked]:shadow-sm dark:text-zinc-400 dark:has-[:checked]:bg-zinc-950 dark:has-[:checked]:text-zinc-100"
            >
              <input
                type="radio"
                name="modo"
                value={valor}
                id={`modo-${valor}`}
                defaultChecked={modo === valor}
                className="sr-only"
              />
              {texto}
            </label>
          ))}
        </fieldset>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-6">
          {/* Se muestra uno u otro según el modo, sin JavaScript (CSS :has). */}
          <div className="sm:col-span-2 group-has-[#modo-dia:checked]:hidden">
            <label htmlFor="fecha" className={etiqueta}>
              Fecha
            </label>
            <input id="fecha" name="fecha" type="date" defaultValue={fecha} className={campo} />
          </div>
          <div className="hidden group-has-[#modo-dia:checked]:block">
            <label htmlFor="dia" className={etiqueta}>
              Día
            </label>
            <select id="dia" name="dia" defaultValue={dia} className={campo}>
              {[1, 2, 3, 4, 5, 6].map((d) => (
                <option key={d} value={d}>
                  {DIAS[d]}
                </option>
              ))}
            </select>
          </div>
          <div className="hidden group-has-[#modo-dia:checked]:block">
            <label htmlFor="desde" className={etiqueta}>
              Desde
            </label>
            <input id="desde" name="desde" type="date" defaultValue={desde} className={campo} />
          </div>
          <div className="hidden group-has-[#modo-dia:checked]:block">
            <label htmlFor="hasta" className={etiqueta}>
              Hasta
            </label>
            <input id="hasta" name="hasta" type="date" defaultValue={hasta} className={campo} />
          </div>
          <div>
            <label htmlFor="hi" className={etiqueta}>
              De
            </label>
            <input id="hi" name="hi" type="time" step={300} defaultValue={hi} className={campo} />
          </div>
          <div>
            <label htmlFor="hf" className={etiqueta}>
              A
            </label>
            <input id="hf" name="hf" type="time" step={300} defaultValue={hf} className={campo} />
          </div>
          <div>
            <label htmlFor="cap" className={etiqueta}>
              Capacidad mínima
            </label>
            <input
              id="cap"
              name="cap"
              type="number"
              min={0}
              step={5}
              placeholder="Cualquiera"
              defaultValue={capacidad || ""}
              className={campo}
            />
          </div>
        </div>

        <button type="submit" className={botonPrimario}>
          <Search className="h-4 w-4" />
          Consultar
        </button>
      </form>

      {consultado && (
        <Resultados
          modo={modo}
          fecha={fecha}
          dia={dia}
          desde={desde}
          hasta={hasta}
          hi={hi}
          hf={hf}
          capacidad={capacidad}
          hoyStr={hoyStr}
        />
      )}
    </div>
  );
}

async function Resultados(props: {
  modo: "fecha" | "dia";
  fecha: string;
  dia: number;
  desde: string;
  hasta: string;
  hi: string;
  hf: string;
  capacidad: number;
  hoyStr: string;
}) {
  const { modo, fecha, dia, desde, hasta, hi, hf, capacidad } = props;

  if (minutos(hf) <= minutos(hi)) {
    return <Nota>La hora de fin tiene que ser posterior a la de inicio.</Nota>;
  }

  let fechas: string[];
  let descripcion: string;
  const notas: string[] = [];

  if (modo === "fecha") {
    if (diaSemana(fecha) === 7) return <Nota>Los domingos el edificio no se asigna.</Nota>;
    const feriado = (await feriadosEntre(fecha, fecha)).get(fecha);
    if (feriado) notas.push(`Ojo: el ${fechaLarga(fecha)} es feriado (${feriado}).`);
    fechas = [fecha];
    descripcion = `el ${fechaLarga(fecha, true)}, de ${hi} a ${hf}`;
  } else {
    if (hasta < desde) return <Nota>La fecha de fin es anterior a la de inicio.</Nota>;
    if (hasta > sumarDias(desde, 400)) return <Nota>El período no puede pasar de un año.</Nota>;
    const feriados = await feriadosEntre(desde, hasta);
    const todas = fechasDelDia(desde, hasta, dia);
    fechas = todas.filter((f) => !feriados.has(f));
    if (fechas.length === 0) return <Nota>En ese período no cae ningún {DIAS[dia].toLowerCase()} hábil.</Nota>;
    if (fechas.length < todas.length) {
      notas.push(`No se cuentan ${todas.length - fechas.length} fecha(s) que caen en feriado.`);
    }
    descripcion = `todos los ${DIAS_PLURAL[dia].toLowerCase()} del ${fechaCorta(desde)} al ${fechaCorta(hasta)} (${fechas.length} fechas), de ${hi} a ${hf}`;
  }

  // «Asignar acá» solo para quien puede cargar clases (en cualquier aula libre).
  const [usuario, aulas, ocupacionCompleta] = await Promise.all([
    usuarioActual(),
    listarAulas(true),
    ocupacionEn(fechas, hi, hf),
  ]);
  const admin = puedeCargarClases(usuario);
  const ocupacion = segunQuienMira(ocupacionCompleta, usuario !== null);

  const candidatas = capacidad > 0 ? aulas.filter((a) => a.capacidad >= capacidad) : aulas;
  if (capacidad > 0 && candidatas.length < aulas.length) {
    notas.push(`Se muestran solo las aulas para ${capacidad} personas o más (las que no tienen capacidad cargada quedan afuera).`);
  }

  const porAula = new Map<number, Ocurrencia[]>();
  for (const o of ocupacion) {
    porAula.set(o.aula_id, [...(porAula.get(o.aula_id) ?? []), o]);
  }
  const libres = candidatas.filter((a) => !porAula.has(a.id));
  const ocupadas = candidatas.filter((a) => porAula.has(a.id));

  const enlaceAsignar = (aulaId: number) => {
    const q = new URLSearchParams({ modo, aula: String(aulaId), hi, hf });
    if (modo === "fecha") q.set("fecha", fecha);
    else {
      q.set("dia", String(dia));
      q.set("desde", desde < props.hoyStr ? props.hoyStr : desde);
      q.set("hasta", hasta);
    }
    return `/asignar?${q.toString()}`;
  };

  return (
    <div className="space-y-6">
      <div className="text-sm">
        <p>
          <span className="font-semibold text-emerald-700 dark:text-emerald-400">
            {libres.length} de {candidatas.length} aulas libres
          </span>{" "}
          {descripcion}.
        </p>
        {notas.map((n) => (
          <p key={n} className="mt-1 text-zinc-500 dark:text-zinc-400">
            {n}
          </p>
        ))}
      </div>

      <section>
        <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold">
          <DoorOpen className="h-4 w-4 text-emerald-600" />
          Libres
        </h2>
        {libres.length === 0 ? (
          <Nota>No hay ninguna aula libre en todo ese horario.</Nota>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {libres.map((a) => (
              <div key={a.id} className={`${tarjeta} flex flex-col gap-2 p-4`}>
                <div className="flex items-start justify-between gap-2">
                  <p className="font-medium">{a.nombre}</p>
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                </div>
                <p className="flex items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400">
                  <Users className="h-3.5 w-3.5" />
                  {a.capacidad > 0 ? `${a.capacidad} personas` : "Capacidad sin cargar"}
                </p>
                {a.equipamiento && <p className="text-xs text-zinc-500 dark:text-zinc-400">{a.equipamiento}</p>}
                {admin && (
                  <Link
                    href={enlaceAsignar(a.id)}
                    className={`${botonChico} mt-auto self-start bg-emerald-600 text-white hover:bg-emerald-700`}
                  >
                    Asignar acá
                  </Link>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {ocupadas.length > 0 && (
        <section>
          <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold">
            <DoorClosed className="h-4 w-4 text-red-600" />
            Ocupadas
          </h2>
          <div className={`${tarjeta} divide-y divide-zinc-200 dark:divide-zinc-800`}>
            {ocupadas.map((a) => {
              const usos = porAula.get(a.id)!;
              const porAsignacion = new Map<number, Ocurrencia[]>();
              for (const u of usos) {
                porAsignacion.set(u.asignacion_id, [...(porAsignacion.get(u.asignacion_id) ?? []), u]);
              }
              return (
                <div key={a.id} className="grid gap-2 p-4 sm:grid-cols-[14rem_1fr]">
                  <p className="font-medium">{a.nombre}</p>
                  <ul className="space-y-1 text-sm">
                    {[...porAsignacion.values()].map((grupo) => {
                      const u = grupo[0];
                      return (
                        <li key={u.asignacion_id}>
                          {u.oculta ? (
                            <span className="font-medium">{titulo(u)}</span>
                          ) : (
                            <Link href={`/asignaciones/${u.asignacion_id}`} className="hover:underline">
                              <span className="font-medium">{titulo(u)}</span>
                              {u.comision && ` · com. ${u.comision}`}
                            </Link>
                          )}
                          <span className="text-zinc-500 dark:text-zinc-400">
                            {" "}
                            — {u.area}, {u.hora_inicio} a {u.hora_fin}
                            {fechas.length > 1 && ` (en ${grupo.length} de las ${fechas.length} fechas)`}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}

function Nota({ children }: { children: React.ReactNode }) {
  return (
    <p className="flex items-start gap-2 rounded-lg bg-zinc-100 px-4 py-3 text-sm text-zinc-600 dark:bg-zinc-900 dark:text-zinc-400">
      <Info className="mt-0.5 h-4 w-4 shrink-0" />
      <span>{children}</span>
    </p>
  );
}
