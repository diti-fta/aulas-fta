import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { KeyRound } from "lucide-react";
import { isAdmin } from "@/lib/auth";
import { FormPedirClave } from "@/components/FormPedirClave";
import { tarjeta } from "@/components/ui";

export const metadata: Metadata = { title: "Olvidé mi contraseña" };
export const dynamic = "force-dynamic";

export default async function OlvideMiClave() {
  // Con la sesión iniciada no hace falta: se cambia desde Mi cuenta.
  if (await isAdmin()) redirect("/admin/cuenta");

  return (
    <div className="mx-auto max-w-sm py-10">
      <div className={`${tarjeta} p-6`}>
        <div className="mb-5 flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
            <KeyRound className="h-5 w-5" />
          </span>
          <div>
            <h1 className="font-semibold">¿Olvidaste tu contraseña?</h1>
            <p className="text-sm text-zinc-500 dark:text-zinc-400">Pedí una nueva.</p>
          </div>
        </div>
        <FormPedirClave />
      </div>
    </div>
  );
}
