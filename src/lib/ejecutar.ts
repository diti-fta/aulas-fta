import { redirect } from "next/navigation";
import { exigirUsuario } from "@/lib/auth";
import { avisarCambio, avisarSiFallo } from "@/lib/cache";
import { conAviso, mensajeDeError, rutaSegura } from "@/lib/formularios";
import type { Usuario } from "@/lib/permisos";
import { ensureSchema } from "@/lib/schema";

/**
 * Lo que comparten las acciones de servidor que vuelven a la pantalla con un
 * aviso: pedir la sesión, hacer el cambio y traducir los errores.
 */

export type Salida = string | { mensaje: string; destino?: string; atencion?: string | null };

/** El mensaje de una acción, con los avisos que haya: aula compartida, Google Calendar. */
export function conAtencion(mensaje: string, ...avisos: (string | null)[]): Salida {
  const atencion = avisos.filter(Boolean).join(" ");
  return atencion ? { mensaje, atencion } : mensaje;
}

export async function ejecutar(
  fd: FormData,
  porDefecto: string,
  fn: (u: Usuario) => Promise<Salida>
): Promise<never> {
  const volver = rutaSegura(fd.get("volver"), porDefecto);
  let destino: string;
  try {
    const u = await exigirUsuario();
    await ensureSchema();
    const salida = await fn(u);
    destino =
      typeof salida === "string"
        ? conAviso(volver, salida, "ok")
        : salida.atencion
          ? conAviso(salida.destino ?? volver, `${salida.mensaje} ${salida.atencion}`, "atencion")
          : conAviso(salida.destino ?? volver, salida.mensaje, "ok");
    avisarCambio();
  } catch (error) {
    avisarSiFallo(error);
    destino = conAviso(volver, mensajeDeError(error), "error");
  }
  redirect(destino);
}
