import { crc32, deflateRawSync, inflateRawSync } from "node:zlib";

/**
 * Leer y escribir planillas .xlsx, lo justo para las mesas de examen: valores
 * de celdas, sin fórmulas ni formatos. Un .xlsx es un zip con archivos XML, y
 * Node trae lo necesario para las dos cosas, así que no hace falta sumar una
 * biblioteca.
 */

/** Las fechas y las horas llegan como número (días desde 1900), como las guarda Excel. */
export type Celda = string | number | null;
export type Hoja = { nombre: string; filas: Celda[][] };

export class ErrorPlanilla extends Error {}

/* ====================================================================== */
/* Zip                                                                     */
/* ====================================================================== */

/** Lo que puede ocupar cada archivo de adentro, ya descomprimido. */
const MAX_DESCOMPRIMIDO = 12 * 1024 * 1024;

/** Los archivos de adentro que interesen, como texto. */
function abrirZip(bytes: Buffer, interesa: (nombre: string) => boolean): Map<string, string> {
  // El índice está al final: se busca su marca de atrás para adelante.
  let fin = bytes.length - 22;
  while (fin >= 0 && bytes.readUInt32LE(fin) !== 0x06054b50) fin--;
  if (fin < 0) throw new ErrorPlanilla("no es un zip");

  const salida = new Map<string, string>();
  const cantidad = bytes.readUInt16LE(fin + 10);
  let p = bytes.readUInt32LE(fin + 16);
  for (let i = 0; i < cantidad; i++) {
    if (bytes.readUInt32LE(p) !== 0x02014b50) throw new ErrorPlanilla("índice dañado");
    const metodo = bytes.readUInt16LE(p + 10);
    const largo = bytes.readUInt32LE(p + 20);
    const largoNombre = bytes.readUInt16LE(p + 28);
    const nombre = bytes.toString("utf8", p + 46, p + 46 + largoNombre);
    const donde = bytes.readUInt32LE(p + 42);
    p += 46 + largoNombre + bytes.readUInt16LE(p + 30) + bytes.readUInt16LE(p + 32);
    if (!interesa(nombre)) continue;

    const inicio = donde + 30 + bytes.readUInt16LE(donde + 26) + bytes.readUInt16LE(donde + 28);
    const datos = bytes.subarray(inicio, inicio + largo);
    if (metodo !== 0 && metodo !== 8) throw new ErrorPlanilla("compresión desconocida");
    salida.set(
      nombre,
      (metodo === 0 ? datos : inflateRawSync(datos, { maxOutputLength: MAX_DESCOMPRIMIDO })).toString("utf8")
    );
  }
  return salida;
}

function armarZip(archivos: [string, string][]): Buffer {
  const cuerpos: Buffer[] = [];
  const indice: Buffer[] = [];
  let posicion = 0;
  for (const [nombre, contenido] of archivos) {
    const crudo = Buffer.from(contenido, "utf8");
    const datos = deflateRawSync(crudo);
    const nombreBytes = Buffer.from(nombre, "utf8");

    // Lo que se repite en la cabecera del archivo y en el índice.
    const comun = Buffer.alloc(26);
    comun.writeUInt16LE(20, 0);
    comun.writeUInt16LE(0x0800, 2);
    comun.writeUInt16LE(8, 4);
    comun.writeUInt16LE(0x0021, 8); // 1/1/1980: la fecha no importa.
    comun.writeUInt32LE(crc32(crudo), 10);
    comun.writeUInt32LE(datos.length, 14);
    comun.writeUInt32LE(crudo.length, 18);
    comun.writeUInt16LE(nombreBytes.length, 22);

    const cabecera = Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), comun, nombreBytes]);
    const entrada = Buffer.alloc(14);
    entrada.writeUInt32LE(posicion, 10);
    indice.push(Buffer.concat([Buffer.from([0x50, 0x4b, 0x01, 0x02, 20, 0]), comun, entrada, nombreBytes]));
    cuerpos.push(cabecera, datos);
    posicion += cabecera.length + datos.length;
  }
  const directorio = Buffer.concat(indice);
  const cierre = Buffer.alloc(22);
  cierre.writeUInt32LE(0x06054b50, 0);
  cierre.writeUInt16LE(archivos.length, 8);
  cierre.writeUInt16LE(archivos.length, 10);
  cierre.writeUInt32LE(directorio.length, 12);
  cierre.writeUInt32LE(posicion, 16);
  return Buffer.concat([...cuerpos, directorio, cierre]);
}

/* ====================================================================== */
/* Leer                                                                    */
/* ====================================================================== */

const ENTIDADES: Record<string, string> = { lt: "<", gt: ">", quot: '"', apos: "'", amp: "&" };

function sinEntidades(texto: string): string {
  return texto.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (todo, e: string) => {
    if (e[0] !== "#") return ENTIDADES[e] ?? todo;
    const codigo = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : Number(e.slice(1));
    return codigo > 0 && codigo <= 0x10ffff ? String.fromCodePoint(codigo) : "";
  });
}

/** El texto de una celda, que puede venir en pedazos con distinto formato. */
function textoDe(xml: string): string {
  const sinFonetica = xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, "");
  return sinEntidades([...sinFonetica.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => m[1]).join(""));
}

function atributo(etiqueta: string, nombre: string): string | null {
  const m = etiqueta.match(new RegExp(`(?:^|\\s)${nombre}="([^"]*)"`));
  return m ? sinEntidades(m[1]) : null;
}

/** «B7» → [6, 1] (fila y columna, desde cero). */
function posicionDe(ref: string): [number, number] {
  const [, letras, fila] = ref.match(/^([A-Z]+)(\d+)$/) ?? [, "A", "1"];
  const columna = [...letras].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;
  return [Number(fila) - 1, columna];
}

const MAX_FILAS = 2000;
const MAX_COLUMNAS = 40;

function leerHoja(xml: string, compartidos: string[]): Celda[][] {
  const filas: Celda[][] = [];
  let siguiente = 0;
  for (const r of xml.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const n = Number(atributo(r[1], "r") ?? siguiente + 1) - 1;
    siguiente = n + 1;
    if (n >= MAX_FILAS) break;
    const fila: Celda[] = [];
    let columna = -1;
    for (const c of (r[2] ?? "").matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const ref = atributo(c[1], "r");
      columna = ref ? posicionDe(ref)[1] : columna + 1;
      if (columna >= MAX_COLUMNAS) continue;
      const tipo = atributo(c[1], "t");
      const cuerpo = c[2] ?? "";
      const v = cuerpo.match(/<v(?:\s[^>]*)?>([\s\S]*?)<\/v>/)?.[1];
      let valor: Celda = null;
      if (tipo === "inlineStr") valor = textoDe(cuerpo);
      else if (v === undefined || tipo === "e") valor = null;
      else if (tipo === "s") valor = compartidos[Number(v)] ?? null;
      else if (tipo === "str" || tipo === "d") valor = sinEntidades(v);
      else if (tipo !== "b") valor = Number.isFinite(Number(v)) ? Number(v) : null;
      if (typeof valor === "string") valor = valor.replace(/\s+/g, " ").trim() || null;
      fila[columna] = valor;
    }
    filas[n] = fila;
  }

  // Celdas combinadas hacia abajo (la misma fecha para varias materias): el
  // valor está solo en la primera. Las combinadas a lo ancho son títulos.
  for (const m of xml.matchAll(/<mergeCell\b([^>]*)\/?>/g)) {
    const [desde, hasta] = (atributo(m[1], "ref") ?? "").split(":");
    if (!desde || !hasta) continue;
    const [f1, c1] = posicionDe(desde);
    const [f2, c2] = posicionDe(hasta);
    if (c1 !== c2 || c1 >= MAX_COLUMNAS) continue;
    const valor = filas[f1]?.[c1] ?? null;
    for (let f = f1 + 1; f <= Math.min(f2, MAX_FILAS - 1); f++) (filas[f] ??= [])[c1] = valor;
  }

  return Array.from(filas, (f) => Array.from(f ?? [], (v) => v ?? null));
}

/** Las hojas visibles de un .xlsx. Tira ErrorPlanilla si no lo es. */
export function leerXlsx(bytes: Buffer): Hoja[] {
  try {
    const zip = abrirZip(bytes, (n) =>
      /^xl\/(workbook\.xml|sharedStrings\.xml|_rels\/workbook\.xml\.rels|worksheets\/[^/]+\.xml)$/.test(n)
    );
    // Algunos programas escriben las etiquetas con prefijo: <x:row>.
    const xml = (nombre: string) => zip.get(nombre)?.replace(/<(\/?)\w+:(?=[a-zA-Z])/g, "<$1");
    const libro = xml("xl/workbook.xml");
    const relaciones = xml("xl/_rels/workbook.xml.rels");
    if (!libro || !relaciones) throw new ErrorPlanilla("no es una planilla");

    const compartidos = [...(xml("xl/sharedStrings.xml") ?? "").matchAll(/<si\b[^>]*?(?:\/>|>([\s\S]*?)<\/si>)/g)].map(
      (m) => textoDe(m[1] ?? "")
    );
    const destino = new Map(
      [...relaciones.matchAll(/<Relationship\b([^>]*)>/g)].map((m) => [atributo(m[1], "Id"), atributo(m[1], "Target")])
    );

    const hojas: Hoja[] = [];
    for (const [, etiqueta] of libro.matchAll(/<sheet\b([^>]*)>/g)) {
      const estado = atributo(etiqueta, "state");
      if (estado === "hidden" || estado === "veryHidden") continue;
      const ruta = destino.get(atributo(etiqueta, "r:id") ?? atributo(etiqueta, "id"));
      const contenido = ruta && xml(`xl/${ruta.replace(/^\/?(xl\/)?/, "")}`);
      if (contenido) hojas.push({ nombre: atributo(etiqueta, "name") ?? "", filas: leerHoja(contenido, compartidos) });
    }
    return hojas;
  } catch (error) {
    // Un archivo cortado o de otro tipo falla de mil maneras: es lo mismo.
    throw error instanceof ErrorPlanilla ? error : new ErrorPlanilla(String(error));
  }
}

/* ====================================================================== */
/* Fechas y horas de Excel                                                 */
/* ====================================================================== */

/** El día cero de Excel es el 30/12/1899. */
const DIA_CERO = Date.UTC(1899, 11, 30);

export function fechaAExcel(fecha: string): number {
  return Math.round((Date.parse(`${fecha}T00:00:00Z`) - DIA_CERO) / 86_400_000);
}

export function fechaDeExcel(n: number): string {
  return new Date(DIA_CERO + Math.floor(n) * 86_400_000).toISOString().slice(0, 10);
}

export function horaAExcel(hora: string): number {
  const [h, m] = hora.split(":").map(Number);
  return (h * 60 + m) / 1440;
}

export function horaDeExcel(n: number): string {
  const min = Math.round((n - Math.floor(n)) * 1440) % 1440;
  return `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
}

/* ====================================================================== */
/* Escribir                                                                */
/* ====================================================================== */

export type Columna = { titulo: string; ancho: number; tipo?: "fecha" | "hora" };

const escapar = (texto: string) =>
  texto
    // Los caracteres de control no se pueden escribir en XML.
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const CABECERA = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const NS = "http://schemas.openxmlformats.org";

/**
 * Una planilla de una hoja, con los títulos fijos arriba. Las fechas
 * («AAAA-MM-DD») y las horas («HH:MM») se guardan como fechas y horas de
 * verdad, para que Excel las ordene y las valide.
 */
export function armarXlsx(nombreHoja: string, columnas: Columna[], filas: Celda[][]): Buffer {
  // Estilos: 0 común, 1 título, 2 fecha, 3 hora.
  const estilo = { fecha: 2, hora: 3 };
  const letra = (i: number) => String.fromCharCode(65 + i);
  const texto = (ref: string, valor: string, s: number) =>
    `<c r="${ref}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${escapar(valor)}</t></is></c>`;

  const celda = (valor: Celda, i: number, fila: number): string => {
    if (valor === null || valor === "") return "";
    const ref = `${letra(i)}${fila}`;
    const tipo = columnas[i].tipo;
    if (typeof valor === "number") return `<c r="${ref}" s="0"><v>${valor}</v></c>`;
    if (tipo) return `<c r="${ref}" s="${estilo[tipo]}"><v>${(tipo === "fecha" ? fechaAExcel : horaAExcel)(valor)}</v></c>`;
    return texto(ref, valor, 0);
  };

  const hoja =
    `${CABECERA}<worksheet xmlns="${NS}/spreadsheetml/2006/main">` +
    `<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>` +
    `<cols>${columnas.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${c.ancho}" customWidth="1"/>`).join("")}</cols>` +
    `<sheetData><row r="1">${columnas.map((c, i) => texto(`${letra(i)}1`, c.titulo, 1)).join("")}</row>` +
    filas.map((f, n) => `<row r="${n + 2}">${f.map((v, i) => celda(v, i, n + 2)).join("")}</row>`).join("") +
    `</sheetData><autoFilter ref="A1:${letra(columnas.length - 1)}${filas.length + 1}"/></worksheet>`;

  const estilos =
    `${CABECERA}<styleSheet xmlns="${NS}/spreadsheetml/2006/main">` +
    `<numFmts count="2"><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/><numFmt numFmtId="165" formatCode="hh:mm"/></numFmts>` +
    `<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts>` +
    `<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF059669"/><bgColor indexed="64"/></patternFill></fill></fills>` +
    `<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>` +
    `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>` +
    `<cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>` +
    `<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>` +
    `<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>` +
    `<xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs>` +
    `<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;

  // Excel no admite estos caracteres en el nombre de una hoja, ni más de 31.
  const nombre = nombreHoja.replace(/[\\/?*[\]:]/g, " ").slice(0, 31);

  return armarZip([
    [
      "[Content_Types].xml",
      `${CABECERA}<Types xmlns="${NS}/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`,
    ],
    [
      "_rels/.rels",
      `${CABECERA}<Relationships xmlns="${NS}/package/2006/relationships"><Relationship Id="rId1" Type="${NS}/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    ],
    [
      "xl/workbook.xml",
      `${CABECERA}<workbook xmlns="${NS}/spreadsheetml/2006/main" xmlns:r="${NS}/officeDocument/2006/relationships"><sheets><sheet name="${escapar(nombre)}" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    ],
    [
      "xl/_rels/workbook.xml.rels",
      `${CABECERA}<Relationships xmlns="${NS}/package/2006/relationships"><Relationship Id="rId1" Type="${NS}/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${NS}/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
    ],
    ["xl/worksheets/sheet1.xml", hoja],
    ["xl/styles.xml", estilos],
  ]);
}
