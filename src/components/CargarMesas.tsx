"use client";

import { startTransition, useActionState, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, FileSpreadsheet, Upload } from "lucide-react";
import { importarMesas, type ResultadoCarga } from "@/app/(sitio)/mesas/acciones";
import { fechaConDia } from "@/lib/fechas";
import { MAX_ARCHIVO } from "@/lib/limites";
import type { MesaRevisada, TipoDeAviso } from "@/lib/mesas";
import { botonPrimario, botonSecundario, tarjeta } from "@/components/ui";

const claveDe = (f: File) => `${f.name}|${f.size}|${f.lastModified}`;
const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

/**
 * Cargar las mesas desde un Excel, en dos pasos: primero se ve qué se va a
 * cargar y qué tiene problemas, y recién después se carga.
 */
export function CargarMesas({
  turnoId,
  areaId,
  abiertaAlEntrar,
  children,
}: {
  turnoId: number;
  areaId: number;
  /** Solo al entrar: si dependiera de las mesas que hay, se cerraría justo al cargarlas. */
  abiertaAlEntrar: boolean;
  /** Las instrucciones. */
  children: React.ReactNode;
}) {
  const [abierta, setAbierta] = useState(abiertaAlEntrar);
  const [resultado, accion, enviando] = useActionState<ResultadoCarga, FormData>(importarMesas, null);
  const [archivo, setArchivo] = useState<File | null>(null);
  const [problema, setProblema] = useState<string | null>(null);
  const campoArchivo = useRef<HTMLInputElement>(null);

  // Si se eligió otro archivo, lo que se ve es del anterior.
  const vigente = resultado && archivo && resultado.archivo === claveDe(archivo) ? resultado : null;
  const cargada = resultado?.paso === "cargada" && (!archivo || vigente) ? resultado : null;

  const enviar = (paso: "revisar" | "cargar", f: File) => {
    if (f.size > MAX_ARCHIVO) {
      setProblema("El archivo es demasiado grande para ser una lista de mesas.");
      return;
    }
    setProblema(null);
    const datos = new FormData();
    datos.set("turno_id", String(turnoId));
    datos.set("area_id", String(areaId));
    datos.set("clave_archivo", claveDe(f));
    datos.set("paso", paso);
    datos.set("archivo", f);
    startTransition(() => accion(datos));
  };

  const filas = vigente?.paso === "revision" ? vigente.filas : [];
  const nuevas = filas.filter((f) => f.estado === "nueva");
  // Cada mesa va en el grupo de su aviso más serio.
  const tiene = (f: MesaRevisada, ...tipos: TipoDeAviso[]) => f.notas.some((n) => tipos.includes(n.tipo));
  const docentes = nuevas.filter((f) => tiene(f, "docente", "cerca"));
  const conDatos = nuevas.filter((f) => !docentes.includes(f) && tiene(f, "dato"));
  const compartidas = nuevas.filter((f) => f.notas.length > 0 && f.notas.every((n) => n.tipo === "aula"));
  const sinAviso = nuevas.filter((f) => f.notas.length === 0);
  const errores = filas.filter((f) => f.estado === "error");
  const distintas = filas.filter((f) => f.estado === "distinta");
  const repetidas = filas.filter((f) => f.estado === "repetida");

  return (
    <details className={tarjeta} open={abierta} onToggle={(e) => e.target === e.currentTarget && setAbierta(e.currentTarget.open)}>
      <summary className="flex cursor-pointer items-center gap-2 px-5 py-4 text-sm font-medium">
        <FileSpreadsheet className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
        Cargar mesas desde un Excel
      </summary>
      <div className="space-y-4 border-t border-zinc-200 p-5 dark:border-zinc-800">
        {children}
        <div className="flex flex-wrap items-center gap-3">
          <label className={`${botonSecundario} cursor-pointer focus-within:ring-2 focus-within:ring-emerald-500/40`}>
            <FileSpreadsheet className="h-4 w-4" />
            {archivo ? "Elegir otro archivo" : "Elegir el Excel"}
            <input
              ref={campoArchivo}
              type="file"
              accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              className="sr-only"
              disabled={enviando}
              onChange={(e) => {
                const f = e.target.files?.[0];
                // Para poder elegir de nuevo el mismo archivo, ya corregido.
                e.target.value = "";
                if (!f) return;
                setArchivo(f);
                enviar("revisar", f);
              }}
            />
          </label>
          {archivo && <span className="min-w-0 truncate text-sm text-zinc-600 dark:text-zinc-300">{archivo.name}</span>}
          {enviando && <span className="text-sm text-zinc-500 dark:text-zinc-400">Un momento…</span>}
        </div>

        {problema && <Cartel tono="error">{problema}</Cartel>}
        {vigente?.paso === "error" && !enviando && <Cartel tono="error">{vigente.mensaje}</Cartel>}
        {cargada && !enviando && (
          <>
            <Cartel tono="ok">{cargada.mensaje}</Cartel>
            {cargada.filas.length > 0 && <Grupo titulo="Sin cargar" filas={cargada.filas} />}
          </>
        )}

        {vigente?.paso === "revision" && (
          <div className="space-y-4">
            <p className="text-sm">
              <strong>{plural(nuevas.length, "mesa para cargar", "mesas para cargar")}</strong>
              {errores.length > 0 && <> · {plural(errores.length, "con problemas", "con problemas")}</>}
              {distintas.length > 0 && <> · {plural(distintas.length, "cargada con otros datos", "cargadas con otros datos")}</>}
              {repetidas.length > 0 && <> · {plural(repetidas.length, "ya cargada", "ya cargadas")}</>}
              {vigente.sinCompletar > 0 && <> · {plural(vigente.sinCompletar, "fila sin completar", "filas sin completar")}</>}
              <span className="text-zinc-500 dark:text-zinc-400"> · Todavía no se guardó nada.</span>
            </p>

            {errores.length > 0 && <Grupo titulo="No se pueden cargar" filas={errores} />}
            {docentes.length > 0 && <Grupo titulo="Se cargan, pero tienen docentes citados en dos mesas a la vez" filas={docentes} />}
            {conDatos.length > 0 && <Grupo titulo="Se cargan, pero conviene mirarlas" filas={conDatos} />}
            {distintas.length > 0 && <Grupo titulo="Ya están cargadas, con otra fecha, hora o aula: no se tocan" filas={distintas} />}
            {repetidas.length > 0 && (
              <Plegable titulo={plural(repetidas.length, "ya está cargada tal cual", "ya están cargadas tal cual")}>
                <Tabla filas={repetidas} />
              </Plegable>
            )}
            {compartidas.length > 0 && (
              <Plegable titulo={plural(compartidas.length, "mesa comparte el aula con otra, algo habitual", "mesas comparten el aula con otra, algo habitual")}>
                <Tabla filas={compartidas} />
              </Plegable>
            )}
            {sinAviso.length > 0 && (
              <Plegable titulo={plural(sinAviso.length, "mesa sin observaciones", "mesas sin observaciones")}>
                <Tabla filas={sinAviso} />
              </Plegable>
            )}

            {nuevas.length > 0 && (
              <button type="button" disabled={enviando} onClick={() => archivo && enviar("cargar", archivo)} className={botonPrimario}>
                <Upload className="h-4 w-4" />
                {enviando ? "Cargando…" : `Cargar ${plural(nuevas.length, "mesa", "mesas")}`}
              </button>
            )}
          </div>
        )}
      </div>
    </details>
  );
}

function Cartel({ tono, children }: { tono: "ok" | "error"; children: React.ReactNode }) {
  const Icono = tono === "ok" ? CheckCircle2 : AlertTriangle;
  return (
    <p
      role={tono === "ok" ? "status" : "alert"}
      className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-sm ${
        tono === "ok"
          ? "border-emerald-200 bg-emerald-50 text-emerald-950 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-50"
          : "border-red-200 bg-red-50 text-red-950 dark:border-red-900 dark:bg-red-950/50 dark:text-red-50"
      }`}
    >
      <Icono className="mt-0.5 h-4 w-4 shrink-0" />
      <span>{children}</span>
    </p>
  );
}

function Grupo({ titulo, filas }: { titulo: string; filas: MesaRevisada[] }) {
  return (
    <section>
      <h3 className="mb-1.5 text-sm font-semibold">{titulo}</h3>
      <Tabla filas={filas} />
    </section>
  );
}

function Plegable({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <details>
      <summary className="cursor-pointer text-sm font-medium text-emerald-700 hover:underline dark:text-emerald-400">
        {titulo}
      </summary>
      <div className="mt-2">{children}</div>
    </details>
  );
}

const COLOR: Record<TipoDeAviso, string> = {
  docente: "text-red-700 dark:text-red-300",
  cerca: "text-red-700 dark:text-red-300",
  dato: "text-amber-800 dark:text-amber-200",
  aula: "text-zinc-500 dark:text-zinc-400",
};

function Tabla({ filas }: { filas: MesaRevisada[] }) {
  return (
    <ul className="max-h-96 divide-y divide-zinc-100 overflow-y-auto rounded-lg border border-zinc-200 text-sm dark:divide-zinc-800 dark:border-zinc-800">
      {filas.map((f) => (
        <li key={f.donde} className="px-3 py-2">
          <p className="flex flex-wrap gap-x-3 gap-y-0.5">
            <span className="w-16 shrink-0 text-xs leading-5 text-zinc-500 dark:text-zinc-400">{f.donde}</span>
            <span className="font-medium">
              {[f.materia, f.actividad].filter(Boolean).join(": ") || "Sin materia"}
              {f.comision && ` (com. ${f.comision})`}
            </span>
            <span className="tabular-nums text-zinc-600 dark:text-zinc-300">
              {[f.fecha && fechaConDia(f.fecha), f.inicio && `${f.inicio}–${f.fin}`, f.aula].filter(Boolean).join(" · ")}
            </span>
            {(f.presidente || f.acompanantes) && (
              <span className="text-zinc-500 dark:text-zinc-400">{[f.presidente, f.acompanantes].filter(Boolean).join("; ")}</span>
            )}
          </p>
          {f.notas.map((n, i) => (
            <p
              key={i}
              className={`mt-0.5 sm:pl-[4.75rem] ${f.estado === "error" ? COLOR.docente : COLOR[n.tipo]}`}
            >
              {n.texto}
            </p>
          ))}
        </li>
      ))}
    </ul>
  );
}
