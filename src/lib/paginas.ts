import { redirect } from "next/navigation";
import { usuarioActual } from "@/lib/auth";
import {
  puedeAulasYFeriados,
  puedeCargarClases,
  puedeCuentas,
  puedeVerRegistro,
  type Usuario,
} from "@/lib/permisos";

/** Las secciones de Administración y quién ve cada una. */
export const SECCIONES: { href: string; texto: string; puede: (u: Usuario) => boolean }[] = [
  { href: "/admin/aulas", texto: "Aulas", puede: puedeAulasYFeriados },
  { href: "/admin/areas", texto: "Carreras y áreas", puede: puedeCuentas },
  { href: "/admin/materias", texto: "Materias", puede: puedeCargarClases },
  { href: "/admin/feriados", texto: "Feriados", puede: puedeAulasYFeriados },
  { href: "/admin/turnos", texto: "Turnos de examen", puede: puedeAulasYFeriados },
  { href: "/admin/docentes", texto: "Docentes", puede: puedeAulasYFeriados },
  { href: "/admin/usuarios", texto: "Usuarios", puede: puedeCuentas },
  { href: "/admin/registro", texto: "Registro", puede: puedeVerRegistro },
  { href: "/admin/google", texto: "Google Calendar", puede: puedeCuentas },
  { href: "/admin/cuenta", texto: "Mi cuenta", puede: () => true },
];

/**
 * Para el principio de cada página de Administración: sin sesión manda a
 * ingresar; sin permiso, a la primera sección que la cuenta sí puede ver.
 * Las acciones vuelven a controlar todo por su cuenta.
 */
export async function exigirSeccion(href: string): Promise<Usuario> {
  const u = await usuarioActual();
  if (!u) redirect(`/ingresar?siguiente=${encodeURIComponent(href)}`);
  const seccion = SECCIONES.find((s) => s.href === href);
  if (seccion && !seccion.puede(u)) redirect(primeraSeccion(u));
  return u;
}

export function primeraSeccion(u: Usuario): string {
  return SECCIONES.find((s) => s.puede(u))?.href ?? "/admin/cuenta";
}
