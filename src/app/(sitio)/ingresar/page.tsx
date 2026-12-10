import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Lock } from "lucide-react";
import { estadoPrimerIngreso, isAdmin } from "@/lib/auth";
import { rutaSegura } from "@/lib/formularios";
import { EnlaceClases } from "@/components/EnlaceClases";
import { FormIngreso } from "@/components/FormIngreso";
import { tarjeta } from "@/components/ui";

export const metadata: Metadata = { title: "Ingresar" };
export const dynamic = "force-dynamic";

export default async function Ingresar({
  searchParams,
}: {
  searchParams: Promise<{ siguiente?: string }>;
}) {
  const { siguiente } = await searchParams;
  const destino = rutaSegura(siguiente, "/asignar");
  if (await isAdmin()) redirect(destino);
  const primerIngreso = (await estadoPrimerIngreso()) === "pendiente";

  return (
    <div className="mx-auto max-w-sm py-10">
      <div className={`${tarjeta} p-6`}>
        <div className="mb-5 flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
            <Lock className="h-5 w-5" />
          </span>
          <div>
            <h1 className="font-semibold">Ingresar</h1>
            <p className="text-sm text-zinc-500 dark:text-zinc-400">
              Para coordinación de carreras y gestión.
            </p>
          </div>
        </div>
        <FormIngreso siguiente={destino} primerIngreso={primerIngreso} />
        <EnlaceClases className="mt-5" />
        <p className="mt-4 text-xs text-zinc-500 dark:text-zinc-400">
          Para consultar la agenda o la disponibilidad no hace falta ingresar.
        </p>
      </div>
    </div>
  );
}
