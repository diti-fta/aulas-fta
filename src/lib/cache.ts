import { revalidatePath, revalidateTag } from "next/cache";

/**
 * Etiqueta de lo que se guarda en caché con datos de la agenda (por ahora, lo
 * que muestra la pantalla del televisor). Cada escritura desde la app la
 * invalida, así que lo guardado nunca queda viejo por algo cargado acá.
 *
 * Lo que se cambie a mano en la base (el editor de Neon) no pasa por la app:
 * eso tarda hasta una hora en verse, o aparece apenas alguien guarda
 * cualquier cosa desde la app.
 */
export const ETIQUETA_DATOS = "datos-agenda";

/** Después de cualquier escritura: vaciar la caché y rehacer las páginas. */
export function avisarCambio(): void {
  revalidateTag(ETIQUETA_DATOS);
  revalidatePath("/", "layout");
}
