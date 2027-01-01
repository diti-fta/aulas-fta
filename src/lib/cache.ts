import { revalidatePath, revalidateTag } from "next/cache";
import { Aviso } from "@/lib/formularios";

/**
 * Etiqueta de lo que se guarda en caché con datos de la agenda: lo que muestra
 * la pantalla del televisor y lo que consultan los estudiantes (lib/consulta.ts).
 * Cada escritura desde la app la invalida, así que lo guardado nunca queda viejo
 * por algo cargado acá.
 *
 * Lo que se cambie a mano en la base (el editor de Neon, o restaurar una copia)
 * no pasa por la app: tarda hasta una hora en verse en la pantalla y hasta seis
 * en la consulta de estudiantes, o aparece apenas alguien guarda cualquier cosa
 * desde la app.
 */
export const ETIQUETA_DATOS = "datos-agenda";

/** Después de cualquier escritura: vaciar la caché y rehacer las páginas. */
export function avisarCambio(): void {
  revalidateTag(ETIQUETA_DATOS);
  revalidatePath("/", "layout");
}

/**
 * Cuando una acción termina en error. Si fue un corte, puede haber pasado
 * después de guardar: por las dudas, se vacía igual. Un aviso (un dato que
 * falta, una sesión cerrada) sale antes de tocar nada.
 */
export function avisarSiFallo(error: unknown): void {
  if (!(error instanceof Aviso)) avisarCambio();
}
