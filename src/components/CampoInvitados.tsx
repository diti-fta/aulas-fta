"use client";

import { useId, useState } from "react";
import { X } from "lucide-react";

export type Persona = { nombre: string; email: string };

const PARECE_CORREO = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/;
const SEPARADOR = /[\s,;]+/;
const MAX_SUGERENCIAS = 6;

const normalizar = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

/** «a@x.com, b@y.com» → ["a@x.com", "b@y.com"], sin repetidos. */
export function separarCorreos(texto: string): string[] {
  return [...new Set(texto.split(SEPARADOR).map((c) => c.trim().toLowerCase()).filter(Boolean))];
}

/**
 * Los invitados como etiquetas: al escribir sugiere las cuentas de la app
 * (por nombre o por correo), y acepta también cualquier otro correo. Lo que
 * viaja al servidor es el mismo «invitados» separado por comas de siempre.
 */
export function CampoInvitados({
  id,
  valor,
  alCambiar,
  personas,
}: {
  id: string;
  valor: string[];
  alCambiar: (lista: string[]) => void;
  personas: Persona[];
}) {
  const [texto, setTexto] = useState("");
  const [abierta, setAbierta] = useState(false);
  const [marcada, setMarcada] = useState(0);
  const lista = `${useId()}-sugerencias`;

  const nombrePorCorreo = new Map(personas.map((p) => [p.email.toLowerCase(), p.nombre]));
  const buscado = normalizar(texto.trim());
  const sugerencias = buscado
    ? personas
        .filter((p) => !valor.includes(p.email.toLowerCase()))
        .filter((p) => normalizar(p.nombre).includes(buscado) || p.email.toLowerCase().includes(buscado))
        .slice(0, MAX_SUGERENCIAS)
    : [];
  const mostrar = abierta && sugerencias.length > 0;

  const agregar = (correos: string[]) => {
    const nuevos = correos.map((c) => c.trim().toLowerCase()).filter((c) => c && !valor.includes(c));
    if (nuevos.length > 0) alCambiar([...valor, ...new Set(nuevos)]);
    setTexto("");
    setMarcada(0);
  };
  const quitar = (correo: string) => alCambiar(valor.filter((c) => c !== correo));

  return (
    <div>
      {/* Lo que se está escribiendo también viaja, por si se guarda sin confirmarlo. */}
      <input type="hidden" name="invitados" value={[...valor, texto.trim()].filter(Boolean).join(", ")} />
      <div className="flex min-h-[2.625rem] flex-wrap items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-2 py-1.5 shadow-sm transition focus-within:border-emerald-500 focus-within:ring-2 focus-within:ring-emerald-500/20 dark:border-zinc-700 dark:bg-zinc-900">
        {valor.map((correo) => {
          const nombre = nombrePorCorreo.get(correo);
          const valido = PARECE_CORREO.test(correo);
          return (
            <span
              key={correo}
              title={valido ? correo : "Esto no parece un correo"}
              className={`inline-flex max-w-full items-center gap-1 rounded-md px-2 py-0.5 text-xs ${
                valido
                  ? "bg-emerald-50 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-100"
                  : "bg-red-50 text-red-900 ring-1 ring-red-300 dark:bg-red-950 dark:text-red-100 dark:ring-red-800"
              }`}
            >
              <span className="truncate">{nombre ?? correo}</span>
              <button
                type="button"
                onClick={() => quitar(correo)}
                aria-label={`Quitar a ${nombre ?? correo}`}
                className="rounded opacity-60 hover:opacity-100"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          );
        })}
        <input
          id={id}
          type="text"
          inputMode="email"
          autoComplete="off"
          role="combobox"
          aria-expanded={mostrar}
          aria-controls={lista}
          aria-autocomplete="list"
          aria-activedescendant={mostrar ? `${lista}-${marcada}` : undefined}
          value={texto}
          placeholder={valor.length === 0 ? "Nombre o correo" : ""}
          onFocus={() => setAbierta(true)}
          onBlur={() => {
            setAbierta(false);
            if (texto.trim()) agregar(separarCorreos(texto));
          }}
          onChange={(e) => {
            const v = e.target.value;
            setAbierta(true);
            setMarcada(0);
            // Al escribir una coma o pegar varios, los completos pasan a etiqueta.
            if (SEPARADOR.test(v)) {
              const partes = v.split(SEPARADOR);
              const ultima = partes.pop() ?? "";
              const completos = partes.filter(Boolean);
              if (completos.length > 0) {
                agregar(completos);
                setTexto(ultima);
                return;
              }
            }
            setTexto(v);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown" && mostrar) {
              e.preventDefault();
              setMarcada((m) => (m + 1) % sugerencias.length);
            } else if (e.key === "ArrowUp" && mostrar) {
              e.preventDefault();
              setMarcada((m) => (m - 1 + sugerencias.length) % sugerencias.length);
            } else if (e.key === "Enter" || (e.key === "Tab" && mostrar)) {
              if (mostrar) {
                e.preventDefault();
                agregar([sugerencias[Math.min(marcada, sugerencias.length - 1)].email]);
              } else if (texto.trim()) {
                e.preventDefault();
                agregar(separarCorreos(texto));
              }
            } else if (e.key === "Escape" && mostrar) {
              // Que no cierre el cuadro de la agenda, solo la lista.
              e.preventDefault();
              e.stopPropagation();
              setAbierta(false);
            } else if (e.key === "Backspace" && !texto && valor.length > 0) {
              quitar(valor[valor.length - 1]);
            }
          }}
          className="min-w-[8rem] flex-1 bg-transparent px-1 py-0.5 text-sm text-zinc-900 outline-none placeholder:text-zinc-400 dark:text-zinc-100 dark:placeholder:text-zinc-500"
        />
      </div>
      {mostrar && (
        <ul
          id={lista}
          role="listbox"
          className="mt-1 overflow-hidden rounded-lg border border-zinc-200 bg-white text-sm shadow-md dark:border-zinc-700 dark:bg-zinc-900"
        >
          {sugerencias.map((p, i) => (
            <li
              key={p.email}
              id={`${lista}-${i}`}
              role="option"
              aria-selected={i === marcada}
              // mousedown, para elegir antes de que el campo pierda el foco.
              onMouseDown={(e) => {
                e.preventDefault();
                agregar([p.email]);
              }}
              onMouseEnter={() => setMarcada(i)}
              className={`cursor-pointer px-3 py-1.5 ${i === marcada ? "bg-emerald-50 dark:bg-emerald-950" : ""}`}
            >
              <span className="block truncate">{p.nombre}</span>
              <span className="block truncate text-xs text-zinc-500 dark:text-zinc-400">{p.email}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
