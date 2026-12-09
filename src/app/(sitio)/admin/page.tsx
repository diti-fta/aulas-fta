import { redirect } from "next/navigation";

// Dinámica a propósito: en Vercel, una página estática colgando de rutas
// dinámicas hizo fallar el build en otra app («Unable to find lambda»).
export const dynamic = "force-dynamic";

export default function Admin() {
  redirect("/admin/aulas");
}
