/**
 * Fechas como texto «AAAA-MM-DD» y horas como «HH:MM», siempre.
 *
 * Nunca se pasa una fecha por `new Date()` local: Vercel corre en UTC y a las
 * 21 de Córdoba ya sería «mañana». El prototipo de Create mostraba «Invalid
 * Date» justamente por mezclar objetos Date con texto.
 */

export const ZONA = "America/Argentina/Cordoba";

/** Rango horario del edificio, para las grillas y la validación. */
export const HORA_APERTURA = "07:00";
export const HORA_CIERRE = "23:00";
export const DURACION_MINIMA_MIN = 60;
/** Un examen final puede ser más corto que una clase. */
export const DURACION_MINIMA_EXAMEN_MIN = 30;
/** Lo que se propone para un examen final, salvo que la carrera tenga otra duración (`areas.examen_minutos`). */
export const DURACION_EXAMEN_MIN = 60;

export const DIAS = ["", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"];
/** En plural: «los martes», «los sábados». */
export const DIAS_PLURAL = ["", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábados", "Domingos"];
export const DIAS_CORTOS = ["", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];
const MESES = [
  "enero", "febrero", "marzo", "abril", "mayo", "junio",
  "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
];

/** Hoy en Córdoba. */
export function hoy(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: ZONA,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

/** La hora actual en Córdoba, «HH:MM». */
export function ahora(): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: ZONA,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date());
}

function partes(fecha: string): [number, number, number] {
  const [y, m, d] = fecha.split("-").map(Number);
  return [y, m, d];
}

function aTexto(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

export function esFecha(valor: unknown): valor is string {
  if (typeof valor !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(valor)) return false;
  const [y, m, d] = partes(valor);
  return aTexto(Date.UTC(y, m - 1, d)) === valor;
}

export function esHora(valor: unknown): valor is string {
  return typeof valor === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(valor);
}

/** 1 = lunes … 7 = domingo. */
export function diaSemana(fecha: string): number {
  const [y, m, d] = partes(fecha);
  const js = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return js === 0 ? 7 : js;
}

export function sumarDias(fecha: string, dias: number): string {
  const [y, m, d] = partes(fecha);
  return aTexto(Date.UTC(y, m - 1, d + dias));
}

/** El lunes de la semana de esa fecha. */
export function lunesDe(fecha: string): string {
  return sumarDias(fecha, 1 - diaSemana(fecha));
}

/** Todas las fechas entre dos, inclusive, que caen en ese día de la semana. */
export function fechasDelDia(desde: string, hasta: string, dia: number): string[] {
  const salida: string[] = [];
  let f = sumarDias(desde, (dia - diaSemana(desde) + 7) % 7);
  while (f <= hasta) {
    salida.push(f);
    f = sumarDias(f, 7);
  }
  return salida;
}

/** Cuántos días van de una fecha a otra (0 si son la misma). */
export function diasEntre(desde: string, hasta: string): number {
  const [y1, m1, d1] = partes(desde);
  const [y2, m2, d2] = partes(hasta);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86_400_000);
}

/** «11 de marzo» (con el año si se pide). */
export function diaYMes(fecha: string, conAnio = false): string {
  const [y, m, d] = partes(fecha);
  return `${d} de ${MESES[m - 1]}${conAnio ? ` de ${y}` : ""}`;
}

/** «HH:MM» → minutos desde la medianoche. */
export function minutos(hora: string): number {
  const [h, m] = hora.split(":").map(Number);
  return h * 60 + m;
}

/** 510 → «08:30». */
export function aHora(min: number): string {
  return `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
}

/** A qué hora termina un examen que empieza a esa hora, si dura lo habitual en su carrera. */
export function finDeExamen(inicio: string, duracion = DURACION_EXAMEN_MIN): string {
  return aHora(Math.min(minutos(inicio) + duracion, minutos(HORA_CIERRE)));
}

/** «jueves 11 de marzo» (con el año si se pide). */
export function fechaLarga(fecha: string, conAnio = false): string {
  const [y, m, d] = partes(fecha);
  const dia = DIAS[diaSemana(fecha)].toLowerCase();
  return `${dia} ${d} de ${MESES[m - 1]}${conAnio ? ` de ${y}` : ""}`;
}

/** «11/03/2027». */
export function fechaCorta(fecha: string): string {
  const [y, m, d] = partes(fecha);
  return `${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")}/${y}`;
}

/** «Jue 11/03». */
export function fechaConDia(fecha: string): string {
  const [, m, d] = partes(fecha);
  return `${DIAS_CORTOS[diaSemana(fecha)]} ${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")}`;
}

export function capitalizar(texto: string): string {
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

/** «del 3 al 10 de febrero», «del 28 de febrero al 6 de marzo» o «el 4 de mayo». */
export function periodo(desde: string, hasta: string): string {
  if (desde === hasta) return `el ${diaYMes(desde)}`;
  const inicio = desde.slice(0, 7) === hasta.slice(0, 7) ? String(partes(desde)[2]) : diaYMes(desde);
  return `del ${inicio} al ${diaYMes(hasta)}`;
}
