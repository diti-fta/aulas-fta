import { redirect } from "next/navigation";
import { isAdmin } from "@/lib/auth";
import { SubNav } from "@/components/SubNav";

export const dynamic = "force-dynamic";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  if (!(await isAdmin())) redirect("/ingresar?siguiente=/admin/aulas");

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Administración</h1>
          <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
            Las listas que usa el formulario de asignación.
          </p>
        </div>
        <SubNav
          items={[
            { href: "/admin/aulas", texto: "Aulas" },
            { href: "/admin/areas", texto: "Carreras y áreas" },
            { href: "/admin/materias", texto: "Materias" },
            { href: "/admin/feriados", texto: "Feriados" },
            { href: "/admin/clave", texto: "Contraseña" },
          ]}
        />
      </div>
      {children}
    </div>
  );
}
