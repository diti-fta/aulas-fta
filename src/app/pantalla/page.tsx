import type { Metadata } from "next";
import { headers } from "next/headers";
import { Building2 } from "lucide-react";
import { feriadosEntre, ocurrenciasEntre, titulo } from "@/lib/datos";
import { ahora, capitalizar, diaSemana, esFecha, fechaLarga, hoy, minutos } from "@/lib/fechas";

export const metadata: Metadata = { title: "Pantalla" };
export const dynamic = "force-dynamic";

/** Filas por página: lo que entra con letra legible a varios metros. */
const POR_PAGINA = 9;
const SEGUNDOS_POR_PAGINA = 15;
const SEGUNDOS_SIN_PAGINAS = 60;

/**
 * La pantalla del televisor de la entrada: qué se dicta hoy y dónde.
 *
 * No usa JavaScript: se refresca sola con <meta http-equiv="refresh">, así
 * anda en el navegador de cualquier televisor. Si no entra todo, pasa de
 * página cada SEGUNDOS_POR_PAGINA segundos. Las clases que ya terminaron se
 * van sacando.
 */
export default async function Pantalla({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const sp = await searchParams;
  const hoyStr = hoy();
  const fecha = esFecha(sp.fecha) ? sp.fecha : hoyStr;
  const hora = ahora();
  const esHoy = fecha === hoyStr;

  const [usos, feriados, cabeceras] = await Promise.all([
    ocurrenciasEntre({ desde: fecha, hasta: fecha }),
    feriadosEntre(fecha, fecha),
    headers(),
  ]);

  const vigentes = usos
    .filter((u) => !esHoy || minutos(u.hora_fin) > minutos(hora))
    .sort((a, b) => a.hora_inicio.localeCompare(b.hora_inicio) || a.aula.localeCompare(b.aula));

  const paginas = Math.max(1, Math.ceil(vigentes.length / POR_PAGINA));
  const pedida = Number(sp.p);
  const pagina = Number.isInteger(pedida) && pedida >= 1 && pedida <= paginas ? pedida : 1;
  const filas = vigentes.slice((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA);

  const siguiente = new URLSearchParams();
  if (sp.fecha) siguiente.set("fecha", fecha);
  if (paginas > 1) siguiente.set("p", String(pagina === paginas ? 1 : pagina + 1));
  const refresco = `${paginas > 1 ? SEGUNDOS_POR_PAGINA : SEGUNDOS_SIN_PAGINAS};url=/pantalla${
    siguiente.size ? `?${siguiente}` : ""
  }`;

  const host = cabeceras.get("x-forwarded-host") ?? cabeceras.get("host") ?? "";
  const feriado = feriados.get(fecha);

  return (
    <div className="dark">
      <meta httpEquiv="refresh" content={refresco} />
      <div className="flex min-h-screen flex-col bg-zinc-950 px-[3vw] py-[2.5vh] text-zinc-50">
        <header className="flex items-center justify-between gap-6 border-b border-zinc-800 pb-[2vh]">
          <div className="flex items-center gap-[1.2vw]">
            <span className="flex h-[6vh] w-[6vh] items-center justify-center rounded-xl bg-emerald-600">
              <Building2 className="h-[3.5vh] w-[3.5vh]" />
            </span>
            <div>
              <p className="text-[clamp(1.25rem,2.6vw,3.25rem)] font-semibold leading-tight">
                {esHoy ? "Aulas de hoy" : "Aulas del día"}
              </p>
              <p className="text-[clamp(0.9rem,1.4vw,1.75rem)] text-zinc-400">
                Facultad de Turismo y Ambiente · {capitalizar(fechaLarga(fecha))}
              </p>
            </div>
          </div>
          <div className="text-right">
            {esHoy && (
              <p className="text-[clamp(1.5rem,3.4vw,4.25rem)] font-semibold tabular-nums leading-none">{hora}</p>
            )}
            {paginas > 1 && (
              <p className="mt-1 text-[clamp(0.8rem,1.1vw,1.4rem)] text-zinc-400">
                Página {pagina} de {paginas}
              </p>
            )}
          </div>
        </header>

        <main className="flex-1 py-[2vh]">
          {feriado || diaSemana(fecha) === 7 ? (
            <Mensaje>{feriado ? `Feriado: ${feriado}` : "Los domingos no hay actividad."}</Mensaje>
          ) : filas.length === 0 ? (
            <Mensaje>{esHoy && usos.length > 0 ? "No quedan más clases por hoy." : "No hay clases cargadas para este día."}</Mensaje>
          ) : (
            <table className="w-full border-separate border-spacing-y-[0.9vh]">
              <thead>
                <tr className="text-left text-[clamp(0.8rem,1.15vw,1.5rem)] uppercase tracking-wider text-zinc-500">
                  <th className="w-[13%] px-[1vw] font-medium">Horario</th>
                  <th className="px-[1vw] font-medium">Materia</th>
                  <th className="w-[24%] px-[1vw] font-medium">Carrera</th>
                  <th className="w-[24%] px-[1vw] font-medium">Aula</th>
                </tr>
              </thead>
              <tbody>
                {filas.map((u) => {
                  const enCurso =
                    esHoy && u.estado === "activa" && minutos(u.hora_inicio) <= minutos(hora);
                  const suspendida = u.estado === "cancelada";
                  return (
                    <tr
                      key={u.id}
                      className={`text-[clamp(1rem,1.85vw,2.4rem)] ${
                        suspendida ? "bg-zinc-900/60 text-zinc-500" : enCurso ? "bg-emerald-950/70" : "bg-zinc-900"
                      }`}
                    >
                      <td className="whitespace-nowrap rounded-l-xl px-[1vw] py-[1.2vh] tabular-nums">
                        {u.hora_inicio}
                        <span className="text-zinc-500"> – {u.hora_fin}</span>
                      </td>
                      <td className="px-[1vw] py-[1.2vh]">
                        <span className={`font-semibold ${suspendida ? "line-through" : ""}`}>{titulo(u)}</span>
                        {u.comision && <span className="text-zinc-400"> · Com. {u.comision}</span>}
                        {u.docente && (
                          <span className="block text-[0.7em] text-zinc-400">{u.docente}</span>
                        )}
                      </td>
                      <td className="px-[1vw] py-[1.2vh] text-[0.8em] text-zinc-300">{u.area}</td>
                      <td className="rounded-r-xl px-[1vw] py-[1.2vh]">
                        <span className={`font-bold ${suspendida ? "line-through" : "text-white"}`}>{u.aula}</span>
                        {suspendida ? (
                          <Etiqueta className="bg-red-900 text-red-100">Suspendida</Etiqueta>
                        ) : u.modificada ? (
                          <Etiqueta className="bg-amber-500 text-amber-950">Cambio de aula</Etiqueta>
                        ) : enCurso ? (
                          <Etiqueta className="bg-emerald-600 text-white">En curso</Etiqueta>
                        ) : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </main>

        <footer className="border-t border-zinc-800 pt-[1.5vh] text-[clamp(0.8rem,1.15vw,1.5rem)] text-zinc-400">
          Agenda completa y disponibilidad de aulas: <span className="font-medium text-zinc-200">{host}/agenda</span>
        </footer>
      </div>
    </div>
  );
}

function Mensaje({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex h-full min-h-[50vh] items-center justify-center text-center text-[clamp(1.25rem,3vw,3.5rem)] text-zinc-400">
      {children}
    </div>
  );
}

function Etiqueta({ children, className }: { children: React.ReactNode; className: string }) {
  return (
    <span className={`ml-[0.8vw] inline-block rounded-md px-[0.6vw] py-[0.2vh] align-middle text-[0.55em] font-semibold uppercase tracking-wide ${className}`}>
      {children}
    </span>
  );
}
