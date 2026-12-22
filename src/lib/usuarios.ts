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
  /** Cuándo pidió una contraseña nueva desde Ingresar, si hay un pedido pendiente. */
  pidio_ms: number | null;
};

export async function listarUsuarios(): Promise<FilaUsuario[]> {
  await ensureSchema();
  const filas = (await sql`
    SELECT u.id, u.email, u.nombre, u.rol, u.activo, u.debe_cambiar,
           COALESCE(u.bloqueado_hasta > NOW(), FALSE) AS bloqueado,
           (EXTRACT(EPOCH FROM u.ultimo_ingreso) * 1000)::float8 AS ultimo_ms,
           CASE WHEN u.activo THEN (EXTRACT(EPOCH FROM u.pidio_clave_at) * 1000)::float8 END AS pidio_ms,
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

/** Cuántas cuentas activas pidieron una contraseña nueva y esperan respuesta. */
export async function pedidosDeClavePendientes(): Promise<number> {
  await ensureSchema();
  const [fila] = (await sql`
    SELECT COUNT(*)::int AS n FROM usuarios WHERE activo AND pidio_clave_at IS NOT NULL
  `) as { n: number }[];
  return fila?.n ?? 0;
}

export type PersonaInvitable = { nombre: string; email: string };

/** Las cuentas activas, para sugerirlas como invitados de un evento. */
export async function personasParaInvitar(): Promise<PersonaInvitable[]> {
  await ensureSchema();
  return (await sql`
    SELECT nombre, LOWER(email) AS email FROM usuarios WHERE activo ORDER BY nombre
  `) as PersonaInvitable[];
}
