import { normalizar } from "@/lib/clases";
import { fechaLarga } from "@/lib/fechas";

/**
 * El buscador de Exámenes: por fecha, hora, aula, docente, materia, comisión o
 * año, todo en el mismo cuadro y en cualquier orden. Corre en el navegador.
 */

export type MesaBuscable = {
  id: number;
  asignacion_id: number;
  fecha: string;
  hora_inicio: string;
  aula: string;
  /** Sin la comisión, que va en el detalle. */
  nombre: string;
  /** «2° año · com. 1». */
  detalle: string;
  integrantes: string;
  /** Solo si la lista junta varias carreras: en la de una, se sobreentiende. */
  carrera: string | null;
  suspendida: boolean;
  /** El número de llamado. */
  llamado: number | null;
  anios: number[];
  comisiones: string[];
  /** Lo que no se ve en la lista pero también se busca: observaciones, motivo. */
  otros: string;
};

type Preparada = { mesa: MesaBuscable; palabras: string[] };
type Criterio = (p: Preparada) => boolean;

const MESES = [
  "enero", "febrero", "marzo", "abril", "mayo", "junio",
  "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
];

/** No dicen nada por sí solas: «mesas del profesor Pérez en el aula 102». */
const SIN_PESO = new Set(
  "a al con de del e el en la las lo los y aula aulas carrera dia fecha hora mesa mesas examen examenes docente docentes prof profe profesor profesora".split(" ")
);

const palabrasDe = (texto: string) => normalizar(texto).split(/[^a-z0-9]+/).filter(Boolean);
const dos = (n: string) => n.padStart(2, "0");

/** Las palabras de cada mesa, una sola vez y no en cada tecla. */
export function prepararMesas(mesas: MesaBuscable[]): Preparada[] {
  return mesas.map((mesa) => {
    const [, , dia] = mesa.fecha.split("-");
    const hora = mesa.hora_inicio.slice(0, 2);
    return {
      mesa,
      palabras: [
        ...palabrasDe([fechaLarga(mesa.fecha), mesa.nombre, mesa.detalle, mesa.aula, mesa.integrantes, mesa.carrera ?? "", mesa.otros].join(" ")),
        dia,
        hora,
        String(Number(hora)),
        ...(mesa.comisiones.length > 0 ? ["comision"] : []),
        ...(mesa.suspendida ? ["suspendida"] : []),
      ],
    };
  });
}

/** Lo que pide una búsqueda. Tiene que cumplirse todo. */
function criteriosDe(consulta: string): Criterio[] {
  const criterios: Criterio[] = [];
  let resto = normalizar(consulta)
    .replace(/\bprimer[oa]?(?= (?:ano|llamado)\b)/g, "1")
    .replace(/\bsegund[oa](?= (?:ano|llamado)\b)/g, "2")
    .replace(/\btercer[oa]?(?= (?:ano|llamado)\b)/g, "3");
  /** Saca del texto lo que reconoce. Si `armar` devuelve null, lo deja como está. */
  const reconocer = (patron: RegExp, armar: (...grupos: string[]) => Criterio | null) => {
    resto = resto.replace(patron, (todo: string, ...g: string[]) => {
      const criterio = armar(...g);
      if (criterio) criterios.push(criterio);
      return criterio ? " " : todo;
    });
  };
  const enFecha = (dia: string, mes: string, anio = ""): Criterio => ({ mesa }) => {
    const [a, m, d] = mesa.fecha.split("-");
    // Mientras se escribe, «17/1» todavía puede ser «17/12».
    const esElMes = dos(mes) === m || (mes.length === 1 && m.startsWith(mes));
    return dos(dia) === d && esElMes && (a.startsWith(anio) || a.slice(2) === anio);
  };
  const empieza = (hora: string, minutos = ""): Criterio => ({ mesa }) => mesa.hora_inicio.startsWith(`${dos(hora)}:${minutos}`);
  const ORDINAL = "(\\d) ?(?:[°º]|er|ero|era|do|da|ro|ra|to|ta)?";

  reconocer(new RegExp(`\\b${ORDINAL} ano\\b`, "g"), (n) => ({ mesa }) => mesa.anios.includes(Number(n)));
  reconocer(new RegExp(`\\b${ORDINAL} llamado\\b`, "g"), (n) => ({ mesa }) => mesa.llamado === Number(n));
  reconocer(/\bcom(?:ision(?:es)?)?\.? ?c?(\d{1,2}|[a-z])(?![a-z0-9])/g, (c) => ({ mesa }) => mesa.comisiones.includes(c.toUpperCase()));
  reconocer(/\baulas? (\d{1,3})(?!\d)/g, (n) => ({ mesa }) => palabrasDe(mesa.aula).some((x) => x.startsWith(n)));
  reconocer(/\b(\d{4})-(\d{2})-(\d{2})\b/g, (a, m, d) => enFecha(d, m, a));
  reconocer(/(?<![\d/-])(\d{1,2})[/-](\d{1,2})(?:[/-](\d{1,4}))?(?![\d/-])/g, (d, m, a) => enFecha(d, m, a));
  reconocer(/\b(\d{1,2}) (?:de )?([a-z]{3,})\b/g, (d, palabra) => {
    const mes = MESES.findIndex((m) => m.startsWith(palabra));
    return mes < 0 ? null : enFecha(d, dos(String(mes + 1)));
  });
  reconocer(/\b(?:a las )?(\d{1,2}):(\d{0,2})(?: ?(?:hs?|horas)\b)?/g, empieza);
  reconocer(/\b(?:a las )?(\d{1,2}) ?(?:hs?|horas)\b/g, (h) => empieza(h));
  reconocer(/\ba las (\d{1,2})\b/g, (h) => empieza(h));

  for (const p of palabrasDe(resto)) {
    if (SIN_PESO.has(p)) continue;
    if (/^\d{4}$/.test(p)) criterios.push(({ mesa }) => mesa.fecha.startsWith(p));
    else criterios.push(({ palabras }) => palabras.some((x) => x.startsWith(p)));
  }
  return criterios;
}

export function buscarMesas(consulta: string, mesas: Preparada[]): MesaBuscable[] {
  const criterios = criteriosDe(consulta);
  return mesas.filter((p) => criterios.every((c) => c(p))).map((p) => p.mesa);
}
