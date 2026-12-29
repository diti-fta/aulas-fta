import { minutos } from "@/lib/fechas";

/**
 * Cómo acomodar en una grilla usos que se pisan: los exámenes que comparten el
 * aula, o una clase suspendida y lo que se cargó en su lugar. Sin esto, uno
 * taparía al otro.
 */

type Uso = { id: number; fecha: string; hora_inicio: string; hora_fin: string; estado: string };

/** Para cada uso, su carril y en cuántos se reparte el espacio de su grupo. */
export function carriles(usos: Uso[]): { lugar: Map<number, { carril: number; total: number }>; maximo: number } {
  const lugar = new Map<number, { carril: number; total: number }>();
  let maximo = 1;
  let grupo: Uso[] = [];
  let libres: string[] = [];
  let finDelGrupo = "";

  const cerrar = () => {
    for (const u of grupo) lugar.get(u.id)!.total = libres.length;
    maximo = Math.max(maximo, libres.length);
    grupo = [];
    libres = [];
    finDelGrupo = "";
  };

  const orden = [...usos].sort((a, b) => a.hora_inicio.localeCompare(b.hora_inicio) || a.hora_fin.localeCompare(b.hora_fin) || a.id - b.id);
  for (const u of orden) {
    if (grupo.length > 0 && u.hora_inicio >= finDelGrupo) cerrar();
    // El primer carril que ya quedó libre; si no hay, uno nuevo.
    let carril = libres.findIndex((fin) => fin <= u.hora_inicio);
    if (carril === -1) carril = libres.length;
    libres[carril] = u.hora_fin;
    if (u.hora_fin > finDelGrupo) finDelGrupo = u.hora_fin;
    grupo.push(u);
    lugar.set(u.id, { carril, total: 1 });
  }
  cerrar();
  return { lugar, maximo };
}

/** Cuánto tiempo está ocupada un aula, sin contar dos veces lo que se comparte. */
export function minutosOcupados(usos: Uso[]): number {
  let total = 0;
  let fecha = "";
  let hasta = 0;
  const activos = usos.filter((u) => u.estado === "activa");
  activos.sort((a, b) => a.fecha.localeCompare(b.fecha) || a.hora_inicio.localeCompare(b.hora_inicio));
  for (const u of activos) {
    if (u.fecha !== fecha) {
      fecha = u.fecha;
      hasta = 0;
    }
    const inicio = Math.max(minutos(u.hora_inicio), hasta);
    const fin = minutos(u.hora_fin);
    if (fin > inicio) {
      total += fin - inicio;
      hasta = fin;
    }
  }
  return total;
}
