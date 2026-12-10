import { redirect } from "next/navigation";
import { isAdmin } from "@/lib/auth";

// Dinámica a propósito: en Vercel, una página estática colgando de rutas
// dinámicas hizo fallar el build en otra app («Unable to find lambda»).
export const dynamic = "force-dynamic";

/** Quien administra va a la agenda; el resto, a la consulta de clases. */
export default async function Inicio() {
  redirect((await isAdmin()) ? "/agenda" : "/clases");
}
