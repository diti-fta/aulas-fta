/**
 * PUERTA adentro del aula de E-ducativa, en un iframe. Quién puede embeberla
 * se decide en next.config.mjs (frame-ancestors).
 *
 * Estas funciones son del navegador: el servidor no tiene cómo saber si un
 * pedido sale de un iframe, así que el formulario de ingreso se lo dice.
 */

export function estaEmbebida(): boolean {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

/**
 * Lo que necesita una cookie para guardarse adentro de otro sitio.
 * «Partitioned» la ata al sitio que embebe: la del aula solo existe en el aula.
 */
export const ATRIBUTOS_EMBEBIDA = "samesite=none; secure; partitioned";

/** Si este navegador deja guardar cookies acá adentro (Safari puede no dejar). */
export function dejaGuardarCookies(): boolean {
  try {
    const nombre = "aulas_prueba";
    document.cookie = `${nombre}=1; path=/; max-age=60; ${ATRIBUTOS_EMBEBIDA}`;
    const quedo = document.cookie.split("; ").includes(`${nombre}=1`);
    document.cookie = `${nombre}=; path=/; max-age=0; ${ATRIBUTOS_EMBEBIDA}`;
    return quedo;
  } catch {
    // Un iframe con «sandbox» ni siquiera deja preguntar.
    return false;
  }
}
