import type { Metadata } from "next";
import { headers } from "next/headers";
import { unstable_cache } from "next/cache";
import { ArrowLeft, Building2 } from "lucide-react";
import { isAdmin } from "@/lib/auth";
import { ETIQUETA_DATOS } from "@/lib/cache";
import { feriadosEntre, ocurrenciasEntre, titulo, type Ocurrencia } from "@/lib/datos";
import {
  HORA_APERTURA,
  HORA_CIERRE,
  ahora,
  capitalizar,
  diaSemana,
  esFecha,
  esHora,
  fechaLarga,
  hoy,
  minutos,
} from "@/lib/fechas";

export const metadata: Metadata = { title: "Pantalla" };
export const dynamic = "force-dynamic";

/** Filas por página: lo que entra con letra legible a varios metros. */
const POR_PAGINA = 9;
const SEGUNDOS_POR_PAGINA = 15;
const SEGUNDOS_SIN_PAGINAS = 60;
/** De noche y los domingos no hay nada que mostrar: alcanza con mirar cada tanto. */
const SEGUNDOS_FUERA_DE_HORARIO = 600;
/** Si la base no respondió, se reintenta pronto. */
const SEGUNDOS_SIN_CONEXION = 30;
/**
 * Lo máximo que se espera a la base. Si se cuelga en vez de fallar, el
 * pedido quedaría abierto hasta que Vercel lo corte con su propia página de
 * error, que no se recarga: mejor rendirse antes y mostrar el aviso.
 */
const ESPERA_MAXIMA_MS = 8000;

function conLimite<T>(promesa: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolver, rechazar) => {
    const reloj = setTimeout(() => rechazar(new Error(`La base no respondió en ${ms / 1000} s`)), ms);
    promesa.then(
      (valor) => {
        clearTimeout(reloj);
        resolver(valor);
      },
      (error) => {
        clearTimeout(reloj);
        rechazar(error);
      }
    );
  });
}
/** Horario · Materia · Carrera · Aula. */
const COLUMNAS = "grid grid-cols-[13%_minmax(0,1fr)_20%_24%] gap-x-[1.5vw]";

/**
 * Lo que la pantalla necesita de un día, guardado en caché.
 *
 * El televisor pide la página cada 15 segundos. Si cada pedido fuera a la
 * base, Neon no se suspendería nunca y la cuota gratuita (100 horas de
 * cómputo por mes) se agotaría antes de fin de mes, dejando a toda la app sin
 * base. Con la caché la base solo se despierta cuando alguien guarda algo
 * (cada escritura vacía la caché: ver lib/cache.ts), al cambiar el día, y una
 * vez por hora como mucho.
 */
const datosDelDia = unstable_cache(
  async (fecha: string): Promise<{ usos: Ocurrencia[]; feriado: string | null }> => {
    const [usos, feriados] = await Promise.all([
      ocurrenciasEntre({ desde: fecha, hasta: fecha }),
      feriadosEntre(fecha, fecha),
    ]);
    // Las reservas internas no se muestran en el hall.
    return { usos: usos.filter((u) => u.publica), feriado: feriados.get(fecha) ?? null };
  },
  ["pantalla-dia-v3"],
  { tags: [ETIQUETA_DATOS], revalidate: 60 * 60 }
);

/**
 * Pasa a la página siguiente solo si hay conexión. Con un <meta refresh>, un
 * corte de Wi-Fi justo en el cambio deja al televisor en la página de error
 * del navegador, que ya no se recarga sola. Así, si no hay conexión, sigue
 * mostrando lo que tiene, avisa y reintenta cada 10 segundos. Prueba con el
 * ícono porque es un archivo estático: no despierta la base ni el servidor.
 */
const SCRIPT_AVANZAR = `(function(d,s){function ir(){fetch("/icon.svg?c="+Date.now(),{method:"HEAD",cache:"no-store"}).then(function(r){if(!r.ok)throw 0;location.replace(d)}).catch(function(){var a=document.getElementById("sin-conexion");if(a)a.hidden=false;setTimeout(ir,10000)})}setTimeout(ir,s*1000)})`;

/**
 * La pantalla del televisor de la entrada: qué se dicta hoy y dónde.
 *
 * Si no entra todo, pasa de página cada SEGUNDOS_POR_PAGINA segundos. Las
 * clases que ya terminaron se van sacando. El cambio de página lo hace un
 * script mínimo que reintenta ante cortes; en un navegador sin JavaScript
 * queda un <meta refresh> de respaldo.
 *
 * Con ?fecha=AAAA-MM-DD&hora=HH:MM se ve como va a estar ese día a esa hora
 * (lo que está en curso, lo que ya terminó): sirve para probarla en el
 * televisor sin esperar a que empiecen las clases.
 */
export default async function Pantalla({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const sp = await searchParams;
  const hoyStr = hoy();
  const fecha = esFecha(sp.fecha) ? sp.fecha : hoyStr;
  const simulada = esHora(sp.hora) ? sp.hora : null;
  const hora = simulada ?? ahora();
  const esHoy = fecha === hoyStr || simulada !== null;
  const domingo = diaSemana(fecha) === 7;
  const temprano = esHoy && hora < HORA_APERTURA;
  const tarde = esHoy && hora >= HORA_CIERRE;
  // De noche y los domingos no se consulta la base: no hay nada que mostrar.
  const fueraDeHorario = domingo || temprano || tarde;

  let usos: Ocurrencia[] = [];
  let feriado: string | null = null;
  let sinConexion = false;
  if (!fueraDeHorario) {
    try {
      ({ usos, feriado } = await conLimite(datosDelDia(fecha), ESPERA_MAXIMA_MS));
    } catch (error) {
      // Mejor un aviso que un error: el televisor sigue andando y reintenta.
      console.error("La pantalla no pudo leer la base:", error);
      sinConexion = true;
    }
  }
  const [cabeceras, admin] = await Promise.all([headers(), isAdmin()]);

  const vigentes = usos
    .filter((u) => !esHoy || minutos(u.hora_fin) > minutos(hora))
    .sort((a, b) => a.hora_inicio.localeCompare(b.hora_inicio) || a.aula.localeCompare(b.aula));

  const paginas = Math.max(1, Math.ceil(vigentes.length / POR_PAGINA));
  const pedida = Number(sp.p);
  const pagina = Number.isInteger(pedida) && pedida >= 1 && pedida <= paginas ? pedida : 1;
  const filas = vigentes.slice((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA);

  const siguiente = new URLSearchParams();
  if (sp.fecha) siguiente.set("fecha", fecha);
  if (simulada) siguiente.set("hora", simulada);
  if (paginas > 1) siguiente.set("p", String(pagina === paginas ? 1 : pagina + 1));
  const destino = `/pantalla${siguiente.size ? `?${siguiente}` : ""}`;
  const segundos = sinConexion
    ? SEGUNDOS_SIN_CONEXION
    : fueraDeHorario
      ? SEGUNDOS_FUERA_DE_HORARIO
      : paginas > 1
        ? SEGUNDOS_POR_PAGINA
        : SEGUNDOS_SIN_PAGINAS;

  const mensaje = sinConexion
    ? "Sin conexión con el sistema. Reintentando…"
    : feriado
      ? `Feriado: ${feriado}`
      : domingo
        ? "Los domingos no hay actividad."
        : temprano
          ? `Las clases del día aparecen desde las ${HORA_APERTURA}.`
          : tarde || (esHoy && filas.length === 0 && usos.length > 0)
            ? "No quedan más clases por hoy."
            : filas.length === 0
              ? "No hay clases cargadas para este día."
              : null;

  const host = cabeceras.get("x-forwarded-host") ?? cabeceras.get("host") ?? "";

  return (
    <div className="dark">
      <script dangerouslySetInnerHTML={{ __html: `${SCRIPT_AVANZAR}(${JSON.stringify(destino)},${segundos})` }} />
      {/* Respaldo para un navegador sin JavaScript. Va como texto para que
          React no lo suba al <head>, donde valdría también con JavaScript. */}
      <noscript
        dangerouslySetInnerHTML={{
          __html: `<meta http-equiv="refresh" content="${segundos};url=${destino.replace(/&/g, "&amp;")}">`,
        }}
      />
      {/* Todo mide en proporción al alto de la pantalla y nada se sale: en un
          televisor no hay cómo desplazarse, lo que queda abajo no se ve. */}
      <div className="flex h-screen flex-col overflow-hidden bg-zinc-950 px-[3vw] py-[2.5vh] text-zinc-50">
        <header
          className={`flex shrink-0 items-center justify-between gap-6 pb-[1.8vh] ${
            paginas > 1 ? "" : "border-b border-zinc-800"
          }`}
        >
          <div className="flex min-w-0 items-center gap-[1.2vw]">
            <span className="flex h-[6vh] w-[6vh] shrink-0 items-center justify-center rounded-xl bg-emerald-600">
              <Building2 className="h-[3.5vh] w-[3.5vh]" />
            </span>
            <div className="min-w-0">
              <p className="text-[min(2.6vw,4.2vh)] font-semibold leading-tight">
                {esHoy ? "Aulas de hoy" : "Aulas del día"}
              </p>
              <p className="truncate text-[min(1.4vw,2.2vh)] text-zinc-400">
                Facultad de Turismo y Ambiente · {capitalizar(fechaLarga(fecha))}
                {simulada && <span className="text-amber-400"> · Vista de prueba</span>}
                <span id="sin-conexion" hidden={!sinConexion} className="text-amber-400">
                  {" "}
                  · Sin conexión, reintentando…
                </span>
              </p>
            </div>
          </div>
          <div className="shrink-0 text-right">
            {esHoy && (
              <p className="text-[min(3.4vw,5.6vh)] font-semibold tabular-nums leading-none">{hora}</p>
            )}
            {paginas > 1 && (
              <p className="mt-[0.5vh] text-[min(1.1vw,1.8vh)] text-zinc-400">
                Página {pagina} de {paginas}
              </p>
            )}
          </div>
        </header>
        {paginas > 1 && <Avance pagina={pagina} paginas={paginas} segundos={SEGUNDOS_POR_PAGINA} />}

        <main className="flex min-h-0 flex-1 flex-col py-[1.8vh]">
          {mensaje ? (
            <Mensaje>{mensaje}</Mensaje>
          ) : (
            <>
              <div
                aria-hidden
                className={`${COLUMNAS} shrink-0 px-[1vw] pb-[1vh] text-[min(1.15vw,1.8vh)] font-medium uppercase tracking-wider text-zinc-500`}
              >
                <span>Horario</span>
                <span>Materia</span>
                <span>Carrera</span>
                <span>Aula</span>
              </div>
              {/* Siempre POR_PAGINA renglones del mismo alto, aunque la página tenga menos. */}
              <ul
                className="grid min-h-0 flex-1 gap-[0.9vh]"
                style={{ gridTemplateRows: `repeat(${POR_PAGINA}, minmax(0, 1fr))` }}
              >
                {filas.map((u) => {
                  const enCurso =
                    esHoy && u.estado === "activa" && minutos(u.hora_inicio) <= minutos(hora);
                  const suspendida = u.estado === "cancelada";
                  return (
                    <li
                      key={u.id}
                      className={`${COLUMNAS} items-center overflow-hidden rounded-xl px-[1vw] text-[min(1.8vw,2.8vh)] leading-tight ${
                        suspendida ? "bg-zinc-900/60 text-zinc-500" : enCurso ? "bg-emerald-950/70" : "bg-zinc-900"
                      }`}
                    >
                      <span className="whitespace-nowrap tabular-nums">
                        {u.hora_inicio}
                        <span className="text-zinc-500"> – {u.hora_fin}</span>
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate">
                          <span className={`font-semibold ${suspendida ? "line-through" : ""}`}>{titulo({ ...u, examen: false })}</span>
                          {u.comision && <span className="text-zinc-400"> · Com. {u.comision}</span>}
                        </span>
                        {/* «Examen final» va acá abajo: al final del nombre quedaría cortado. */}
                        {(u.examen || u.docente) && (
                          <span className="block truncate text-[0.7em] text-zinc-400">
                            {u.examen && <span className="font-semibold text-amber-300">Examen final</span>}
                            {u.examen && u.docente && " · "}
                            {u.docente}
                          </span>
                        )}
                      </span>
                      {/* La columna ya dice «Carrera»: el «TU en» sobra y no deja lugar. */}
                      <span className="line-clamp-2 min-w-0 text-[0.8em] text-zinc-300">{u.area.replace(/^TU en /, "")}</span>
                      <span className="flex min-w-0 items-center gap-[0.6vw]">
                        <span className={`line-clamp-2 min-w-0 font-bold ${suspendida ? "line-through" : "text-white"}`}>{u.aula}</span>
                        {suspendida ? (
                          <Etiqueta className="bg-red-900 text-red-100">Suspendida</Etiqueta>
                        ) : u.modificada ? (
                          <Etiqueta className="bg-amber-500 text-amber-950">Cambio de aula</Etiqueta>
                        ) : enCurso ? (
                          <Etiqueta className="bg-emerald-600 text-white">En curso</Etiqueta>
                        ) : null}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </main>

        <footer className="flex shrink-0 items-center justify-between gap-6 border-t border-zinc-800 pt-[1.5vh] text-[min(1.15vw,1.9vh)] text-zinc-400">
          <span className="truncate">
            Consultá tus clases y aulas desde el celular: <span className="font-medium text-zinc-200">{host}/clases</span>
          </span>
          {/* Solo con la sesión de administración: el televisor no tiene sesión
              y no muestra un botón que nadie puede tocar. */}
          {/* <a> y no <Link>: con navegación interna el navegador conserva el
              cambio de página pendiente y a los segundos vuelve a la pantalla. */}
          {admin && (
            <a
              href="/agenda"
              className="inline-flex shrink-0 items-center gap-[0.4vw] rounded-lg border border-zinc-700 px-[0.8vw] py-[0.5vh] text-zinc-300 transition hover:border-zinc-500 hover:bg-zinc-800 hover:text-white"
            >
              <ArrowLeft className="h-[1.1em] w-[1.1em]" />
              Volver a la agenda
            </a>
          )}
        </footer>
      </div>
    </div>
  );
}

/**
 * Una barra partida en tantos tramos como páginas: las ya mostradas llenas y
 * la actual llenándose hasta que cambia. Así se ve que hay más y cuánto falta.
 * Es solo CSS: la animación arranca de cero cada vez que la página se recarga.
 */
function Avance({ pagina, paginas, segundos }: { pagina: number; paginas: number; segundos: number }) {
  return (
    <div aria-hidden className="flex h-[0.7vh] min-h-[4px] shrink-0 gap-[0.5vw]">
      <style>{"@keyframes pantalla-avance{from{transform:scaleX(0)}to{transform:scaleX(1)}}"}</style>
      {Array.from({ length: paginas }, (_, i) => (
        <span key={i} className="flex-1 overflow-hidden rounded-full bg-zinc-800">
          {i < pagina - 1 ? (
            <span className="block h-full bg-emerald-600" />
          ) : i === pagina - 1 ? (
            <span
              className="block h-full origin-left bg-emerald-500"
              style={{ animation: `pantalla-avance ${segundos}s linear forwards` }}
            />
          ) : null}
        </span>
      ))}
    </div>
  );
}

function Mensaje({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex h-full min-h-[50vh] items-center justify-center text-center text-[min(3vw,4.5vh)] text-zinc-400">
      {children}
    </div>
  );
}

function Etiqueta({ children, className }: { children: React.ReactNode; className: string }) {
  return (
    <span className={`inline-block shrink-0 rounded-md px-[0.6vw] py-[0.2vh] align-middle text-[0.55em] font-semibold uppercase tracking-wide ${className}`}>
      {children}
    </span>
  );
}
