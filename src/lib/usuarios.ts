import { sql } from "@/lib/db";
import { ensureSchema } from "@/lib/schema";
import type { Rol } from "@/lib/permisos";

export type FilaUsuario = {
  id: number;
  email: string;
  nombre: string;
  rol: Rol;
  activo: boolean;
  debe_cambiar: boolean;
  bloqueado: boolean;
  areas: number[];
  ultimo_ms: number | null;
};

export async function listarUsuarios(): Promise<FilaUsuario[]> {
  await ensureSchema();
  const filas = (await sql`
    SELECT u.id, u.email, u.nombre, u.rol, u.activo, u.debe_cambiar,
           COALESCE(u.bloqueado_hasta > NOW(), FALSE) AS bloqueado,
           (EXTRACT(EPOCH FROM u.ultimo_ingreso) * 1000)::float8 AS ultimo_ms,
           COALESCE((SELECT json_agg(ua.area_id ORDER BY ua.area_id)
                       FROM usuario_areas ua WHERE ua.usuario_id = u.id), '[]'::json) AS areas
      FROM usuarios u
     ORDER BY u.activo DESC,
              CASE u.rol WHEN 'total' THEN 0 WHEN 'academico' THEN 1 ELSE 2 END,
              u.nombre
  `) as (Omit<FilaUsuario, "areas"> & { areas: unknown })[];
  return filas.map((f) => {
    const areas = typeof f.areas === "string" ? JSON.parse(f.areas) : f.areas;
    return { ...f, areas: Array.isArray(areas) ? areas.map(Number) : [] };
  });
}
