/**
 * La información para estudiantes que escribe cada carrera: texto común, con
 * «# » para un título, «- » para una lista y [texto](dirección) para un enlace
 * con nombre. Las direcciones y los correos sueltos se vuelven enlaces solos.
 */

export type Trozo = { texto: string; href?: string };
export type Bloque = { tipo: "titulo" | "parrafo"; trozos: Trozo[] } | { tipo: "lista"; items: Trozo[][] };

const ENLACE = /\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)|(https?:\/\/[^\s<>"]+)|([\w.+-]+@[\w-]+(?:\.[\w-]+)+)/g;

function trozos(linea: string): Trozo[] {
  const salida: Trozo[] = [];
  let desde = 0;
  for (const m of linea.matchAll(ENLACE)) {
    if (m.index > desde) salida.push({ texto: linea.slice(desde, m.index) });
    let largo = m[0].length;
    if (m[1]) salida.push({ texto: m[1], href: m[2] });
    else if (m[3]) {
      // El punto o la coma del final son de la frase, no de la dirección.
      const url = m[3].replace(/[.,;:)]+$/, "");
      largo = url.length;
      salida.push({ texto: url, href: url });
    } else salida.push({ texto: m[4], href: `mailto:${m[4]}` });
    desde = m.index + largo;
  }
  if (desde < linea.length) salida.push({ texto: linea.slice(desde) });
  return salida;
}

export function bloquesDeNotas(notas: string): Bloque[] {
  const bloques: Bloque[] = [];
  for (const cruda of notas.split("\n")) {
    const linea = cruda.trim();
    if (!linea) continue;
    const item = linea.match(/^[-•*]\s+(.+)/)?.[1];
    const titulo = linea.match(/^#+\s*(.+)/)?.[1];
    const ultimo = bloques[bloques.length - 1];
    if (item && ultimo?.tipo === "lista") ultimo.items.push(trozos(item));
    else if (item) bloques.push({ tipo: "lista", items: [trozos(item)] });
    else bloques.push({ tipo: titulo ? "titulo" : "parrafo", trozos: trozos(titulo ?? linea) });
  }
  return bloques;
}
