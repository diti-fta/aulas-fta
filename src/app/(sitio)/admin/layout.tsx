import { redirect } from "next/navigation";
import { usuarioActual } from "@/lib/auth";
import { nombreDeRol } from "@/lib/permisos";
import { SECCIONES } from "@/lib/paginas";
import { SubNav } from "@/components/SubNav";

export const dynamic = "force-dynamic";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const usuario = await usuarioActual();
  if (!usuario) redirect("/ingresar?siguiente=/admin");

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Administración</h1>
          <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
            {usuario.nombre} · {nombreDeRol(usuario.rol)}
          </p>
        </div>
        <SubNav
          items={SECCIONES.filter((s) => s.puede(usuario)).map(({ href, texto }) => ({ href, texto }))}
        />
      </div>
      {children}
    </div>
  );
}
