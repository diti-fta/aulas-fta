import { redirect } from "next/navigation";
import { usuarioActual } from "@/lib/auth";
import { primeraSeccion } from "@/lib/paginas";

// Dinámica a propósito: en Vercel, una página estática colgando de rutas
// dinámicas hizo fallar el build en otra app («Unable to find lambda»).
export const dynamic = "force-dynamic";

/** Va a la primera sección que la cuenta puede ver. */
export default async function Admin() {
  const usuario = await usuarioActual();
  redirect(usuario ? primeraSeccion(usuario) : "/ingresar?siguiente=/admin");
}
