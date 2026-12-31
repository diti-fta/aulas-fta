"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Search, X } from "lucide-react";
import { buscarMesas, prepararMesas, type MesaBuscable } from "@/lib/buscar-mesas";
import { FilaDeMesa } from "@/components/FilaDeMesa";
import { botonSecundario, campo, tarjeta } from "@/components/ui";

const cuantas = (n: number) => `${n} ${n === 1 ? "mesa" : "mesas"}`;

/**
 * Busca en las mesas mientras se escribe. Con algo escrito, los resultados
 * ocupan el lugar del resto de la página, que queda oculto pero no se pierde
 * (por si había algo a medio completar). La búsqueda va en la dirección: al
 * volver de una mesa, o al cambiar de carrera, sigue estando.
 */
export function BuscadorDeMesas({
  turnoId,
  carrera,
  llamados,
  mesas,
  otras,
  formulario,
  children,
}: {
  turnoId: number;
  /** NULL: `mesas` trae las de todas las carreras de la cuenta. */
  carrera: string | null;
  llamados: { numero: number; titulo: string }[];
  mesas: MesaBuscable[];
  /** Las demás carreras que maneja esta cuenta, para avisar si hay algo ahí. */
  otras: { id: number; nombre: string; mesas: MesaBuscable[] }[];
  /** El id del formulario de turno y carrera, para que la búsqueda viaje con él. */
  formulario: string;
  children: React.ReactNode;
}) {
  const enLaDireccion = useSearchParams().get("buscar") ?? "";
  const [texto, setTexto] = useState(enLaDireccion);
  const escrito = useRef(enLaDireccion);
  const cuadro = useRef<HTMLInputElement>(null);

  // Cambió desde afuera: un enlace a otra carrera, o volver a entrar a Exámenes.
  useEffect(() => {
    if (enLaDireccion === escrito.current) return;
    escrito.current = enLaDireccion;
    setTexto(enLaDireccion);
  }, [enLaDireccion]);

  const anotar = (valor: string) => {
    if (valor === escrito.current) return;
    escrito.current = valor;
    const url = new URL(window.location.href);
    if (valor) url.searchParams.set("buscar", valor);
    else url.searchParams.delete("buscar");
    window.history.replaceState(null, "", url);
  };
  useEffect(() => {
    const espera = setTimeout(() => anotar(texto), 300);
    return () => clearTimeout(espera);
  }, [texto]);

  const preparadas = useMemo(() => prepararMesas(mesas), [mesas]);
  const demas = useMemo(() => otras.map((o) => ({ ...o, mesas: prepararMesas(o.mesas) })), [otras]);
  const buscando = texto.trim() !== "";
  const resultados = useMemo(() => (buscando ? buscarMesas(texto, preparadas) : []), [buscando, texto, preparadas]);
  const enOtras = useMemo(
    () => (buscando ? demas.map((o) => ({ ...o, hay: buscarMesas(texto, o.mesas).length })).filter((o) => o.hay > 0) : []),
    [buscando, texto, demas]
  );
  const limpiar = () => {
    setTexto("");
    cuadro.current?.focus();
  };

  return (
    <>
      <div className="relative" role="search">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
        <input
          ref={cuadro}
          type="text"
          inputMode="search"
          enterKeyHint="search"
          autoComplete="off"
          name="buscar"
          form={formulario}
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          onBlur={() => anotar(texto)}
          onKeyDown={(e) => {
            // Ya está buscando: Enter solo cierra el teclado del celular.
            if (e.key === "Enter") {
              e.preventDefault();
              e.currentTarget.blur();
            }
            if (e.key === "Escape") limpiar();
          }}
          aria-label="Buscar en las mesas"
          placeholder="Buscar por fecha, aula, docente, materia…"
          className={`${campo} pl-9 pr-10`}
        />
        {buscando && (
          <button
            type="button"
            onClick={limpiar}
            aria-label="Borrar la búsqueda"
            className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-zinc-500 transition hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {buscando && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
            <p aria-live="polite">
              {resultados.length > 0 ? (
                <>
                  <strong>{cuantas(resultados.length)}</strong> {carrera ? `de ${carrera}` : "en todas las carreras"}
                </>
              ) : (
                <>Ninguna mesa{carrera && ` de ${carrera}`} coincide. Probá con menos palabras, o con la fecha así: 17/02.</>
              )}
            </p>
            <button type="button" onClick={limpiar} className={botonSecundario}>
              Ver todo
            </button>
          </div>
          {enOtras.length > 0 && (
            <p className="text-sm text-zinc-600 dark:text-zinc-300">
              También hay en{" "}
              {enOtras.map((o, i) => (
                <span key={o.id}>
                  {i > 0 && " · "}
                  <Link
                    href={`/mesas?turno=${turnoId}&carrera=${o.id}&buscar=${encodeURIComponent(texto)}`}
                    className="font-medium text-emerald-700 hover:underline dark:text-emerald-400"
                  >
                    {o.nombre} ({o.hay})
                  </Link>
                </span>
              ))}
              {" · "}
              <Link
                href={`/mesas?turno=${turnoId}&carrera=todas&buscar=${encodeURIComponent(texto)}`}
                className="font-medium text-emerald-700 hover:underline dark:text-emerald-400"
              >
                Ver todas juntas
              </Link>
            </p>
          )}
          {llamados.map((l) => {
            const suyas = resultados.filter((m) => m.llamado === l.numero);
            return (
              suyas.length > 0 && (
                <section key={l.numero} className={tarjeta}>
                  <h2 className="border-b border-zinc-200 px-5 py-3 text-sm font-semibold dark:border-zinc-800">
                    {l.titulo} <span className="font-normal text-zinc-500 dark:text-zinc-400">· {cuantas(suyas.length)}</span>
                  </h2>
                  <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
                    {suyas.map((m) => (
                      <FilaDeMesa key={m.id} mesa={m} />
                    ))}
                  </ul>
                </section>
              )
            );
          })}
        </div>
      )}
      <div hidden={buscando} className="space-y-6">
        {children}
      </div>
    </>
  );
}
