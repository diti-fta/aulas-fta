import { codigoError } from "@/lib/db";

/**
 * Utilidades para las acciones de servidor: leer campos de un formulario y
 * volver a la pantalla con un aviso («Listo…» o «No se pudo…») en la
 * dirección, así funciona aunque el navegador no corra JavaScript.
 */

/** Un error pensado para mostrarle tal cual a la persona. */
export class Aviso extends Error {}

export function texto(fd: FormData, campo: string): string | null {
  const valor = fd.get(campo);
  if (typeof valor !== "string") return null;
  const limpio = valor.trim();
  return limpio === "" ? null : limpio;
}

export function entero(fd: FormData, campo: string): number | null {
  const valor = texto(fd, campo);
  if (valor === null || !/^-?\d+$/.test(valor)) return null;
  return Number(valor);
}

/** Solo rutas internas: evita que un formulario armado mande a otro sitio. */
export function rutaSegura(valor: unknown, porDefecto: string): string {
  return typeof valor === "string" && valor.startsWith("/") && !valor.startsWith("//")
    ? valor
    : porDefecto;
}

export function conAviso(ruta: string, mensaje: string, tipo: "ok" | "error"): string {
  const url = new URL(ruta, "http://local");
  url.searchParams.set("aviso", mensaje);
  url.searchParams.set("tipo", tipo);
  return url.pathname + url.search + url.hash;
}

/** Traduce un error a algo que se pueda leer en pantalla. */
export function mensajeDeError(error: unknown): string {
  if (error instanceof Aviso) return error.message;
  switch (codigoError(error)) {
    case "23P01":
      return "Esa aula se ocupó en ese horario mientras cargabas. Volvé a intentar para ver con qué choca.";
    case "23505":
      return "Ya existe uno con ese nombre.";
    case "23503":
      return "Está en uso en alguna asignación, así que no se puede borrar. Podés desactivarlo.";
  }
  if (error instanceof Error && error.message.includes("contraseña de administración")) {
    return error.message;
  }
  console.error(error);
  return "Algo falló al guardar. Probá de nuevo en un momento.";
}
