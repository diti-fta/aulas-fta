"use client";

import { useActionState, useState } from "react";
import { AlertTriangle, Check, Copy, KeyRound, RotateCcw, UserPlus } from "lucide-react";
import { crearUsuario, reiniciarClave, type ResultadoCuenta } from "@/app/(sitio)/admin/acciones";
import { ROLES, type Rol } from "@/lib/permisos";
import { botonChico, botonPrimario, campo, etiqueta } from "@/components/ui";

export type AreaOpcion = { id: number; nombre: string; tipo: "carrera" | "secretaria" };

/**
 * El resultado de crear una cuenta o reiniciar una contraseña. La contraseña
 * provisoria se muestra acá una sola vez: no queda guardada en ningún lado.
 */
function Resultado({ r }: { r: ResultadoCuenta }) {
  const [copiada, setCopiada] = useState(false);
  if (!r) return null;
  if (!r.ok) {
    return (
      <p role="alert" className="flex items-start gap-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-900 dark:bg-red-950/50 dark:text-red-100">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
        {r.mensaje}
      </p>
    );
  }
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(r.clave ?? "");
      setCopiada(true);
    } catch {
      // Sin portapapeles: se copia a mano.
    }
  };
  return (
    <div role="status" className="space-y-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-3 text-sm text-emerald-950 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-50">
      <p>{r.mensaje}</p>
      {r.clave && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs">Correo: <strong>{r.email}</strong></span>
          <span className="text-xs">Contraseña provisoria:</span>
          <code className="rounded bg-white px-2 py-1 font-mono text-base tracking-wider text-zinc-900 dark:bg-zinc-900 dark:text-zinc-100">
            {r.clave}
          </code>
          <button type="button" onClick={copiar} className={`${botonChico} border border-emerald-300 hover:bg-emerald-100 dark:border-emerald-800 dark:hover:bg-emerald-900`}>
            {copiada ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            {copiada ? "Copiada" : "Copiar"}
          </button>
        </div>
      )}
      {r.clave && (
        <p className="text-xs opacity-80">
          Anotala ahora: no se vuelve a mostrar. Si se pierde, generá otra con «Nueva contraseña».
        </p>
      )}
    </div>
  );
}

/** Casillas de carreras y áreas, en dos grupos. */
export function CasillasAreas({ areas, marcadas = [], prefijo }: { areas: AreaOpcion[]; marcadas?: number[]; prefijo: string }) {
  const grupos: [string, AreaOpcion[]][] = [
    ["Carreras", areas.filter((a) => a.tipo === "carrera")],
    ["Secretarías y áreas", areas.filter((a) => a.tipo === "secretaria")],
  ];
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {grupos.map(([titulo, lista]) => (
        <fieldset key={titulo}>
          <legend className={etiqueta}>{titulo}</legend>
          <div className="max-h-56 space-y-1 overflow-y-auto rounded-lg border border-zinc-200 p-2 dark:border-zinc-700">
            {lista.map((a) => (
              <label key={a.id} htmlFor={`${prefijo}-${a.id}`} className="flex items-start gap-2 text-sm">
                <input
                  id={`${prefijo}-${a.id}`}
                  type="checkbox"
                  name="areas"
                  value={a.id}
                  defaultChecked={marcadas.includes(a.id)}
                  className="mt-0.5 h-4 w-4 accent-emerald-600"
                />
                {a.nombre}
              </label>
            ))}
          </div>
        </fieldset>
      ))}
    </div>
  );
}

export type Sugerida = { nombre: string; email: string; areas: { id: number; nombre: string }[] };

/**
 * Crear cuentas: el formulario y las sugeridas (los responsables cargados en
 * Carreras y áreas que todavía no tienen cuenta). Comparten un único
 * resultado, fijo arriba: una sugerida desaparece de la lista apenas se crea
 * su cuenta, y la contraseña provisoria no puede irse con ella.
 */
export function PanelCuentas({ areas, sugeridas }: { areas: AreaOpcion[]; sugeridas: Sugerida[] }) {
  const [resultado, accion, enviando] = useActionState<ResultadoCuenta, FormData>(crearUsuario, null);
  const [rol, setRol] = useState<Rol>("area");

  return (
    <div className="space-y-4">
      <Resultado key={resultado?.envio} r={resultado} />
      <FormularioNuevo accion={accion} enviando={enviando} rol={rol} setRol={setRol} areas={areas} />
      {sugeridas.length > 0 && (
        <div className="space-y-2 border-t border-zinc-200 pt-4 dark:border-zinc-800">
          <h3 className="text-sm font-semibold">Sugeridas</h3>
          <p className="text-sm text-zinc-600 dark:text-zinc-300">
            Responsables cargados en Carreras y áreas que todavía no tienen cuenta. Se crean con el rol «Carrera o
            área», a cargo de lo suyo.
          </p>
          <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
            {sugeridas.map((s) => (
              <li key={s.email} className="py-2">
                <form action={accion} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                  <input type="hidden" name="nombre" value={s.nombre} />
                  <input type="hidden" name="email" value={s.email} />
                  <input type="hidden" name="rol" value="area" />
                  {s.areas.map((a) => (
                    <input key={a.id} type="hidden" name="areas" value={a.id} />
                  ))}
                  <span className="font-medium">{s.nombre}</span>
                  <span className="text-zinc-500 dark:text-zinc-400">{s.email}</span>
                  <span className="text-xs text-zinc-500 dark:text-zinc-400">{s.areas.map((a) => a.nombre).join(", ")}</span>
                  <button
                    type="submit"
                    disabled={enviando}
                    className={`${botonChico} border border-zinc-300 hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800`}
                  >
                    <UserPlus className="h-3.5 w-3.5" />
                    Crear cuenta
                  </button>
                </form>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function FormularioNuevo({
  accion,
  enviando,
  rol,
  setRol,
  areas,
}: {
  accion: (fd: FormData) => void;
  enviando: boolean;
  rol: Rol;
  setRol: (r: Rol) => void;
  areas: AreaOpcion[];
}) {
  return (
    <form action={accion} className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <div>
          <label className={etiqueta} htmlFor="n-nombre">Nombre y apellido</label>
          <input id="n-nombre" name="nombre" required className={campo} />
        </div>
        <div>
          <label className={etiqueta} htmlFor="n-email">Correo</label>
          <input id="n-email" name="email" type="email" required className={campo} />
        </div>
        <div>
          <label className={etiqueta} htmlFor="n-rol">Rol</label>
          <select id="n-rol" name="rol" value={rol} onChange={(e) => setRol(e.target.value as Rol)} className={campo}>
            {ROLES.map((r) => (
              <option key={r.valor} value={r.valor}>{r.nombre}</option>
            ))}
          </select>
          <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
            {ROLES.find((r) => r.valor === rol)?.descripcion}
          </p>
        </div>
      </div>
      {rol === "area" && <CasillasAreas areas={areas} prefijo="n-area" />}
      <button type="submit" disabled={enviando} className={botonPrimario}>
        <UserPlus className="h-4 w-4" />
        {enviando ? "Creando…" : "Crear cuenta"}
      </button>
    </form>
  );
}

export function BotonNuevaClave({ id, nombre }: { id: number; nombre: string }) {
  const [resultado, accion, enviando] = useActionState<ResultadoCuenta, FormData>(reiniciarClave, null);
  return (
    <form action={accion} className="space-y-2">
      <input type="hidden" name="id" value={id} />
      <button
        type="submit"
        disabled={enviando}
        title={`Darle a ${nombre} una contraseña provisoria nueva y cerrar sus sesiones`}
        className={`${botonChico} border border-zinc-300 py-1.5 hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800`}
      >
        {resultado?.ok ? <KeyRound className="h-3.5 w-3.5" /> : <RotateCcw className="h-3.5 w-3.5" />}
        {enviando ? "Generando…" : "Nueva contraseña"}
      </button>
      <Resultado key={resultado?.envio} r={resultado} />
    </form>
  );
}
