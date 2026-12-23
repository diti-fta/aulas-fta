/**
 * Convierte una copia de seguridad en SQL para pegar en el editor de la base
 * (Vercel → aulas-fta → Storage → Query).
 *
 *   node scripts/restaurar.mjs copia.json.gz --asignaciones=12,15 > restaurar.sql
 *       solo esas reservas, si se borraron
 *   node scripts/restaurar.mjs copia.json.gz > restaurar.sql
 *       todo lo que falte desde la copia (también lo borrado adrede)
 *   node scripts/restaurar.mjs copia.json.gz --completa > restaurar.sql
 *       vacía la base y la deja como en la copia
 *
 * La copia y el SQL tienen nombres y correos: no van al repositorio.
 */
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { sentenciasRestaurar } from "../src/lib/respaldo-datos.mjs";

const [archivo, ...opciones] = process.argv.slice(2);
if (!archivo) {
  console.error("Uso: node scripts/restaurar.mjs copia.json.gz [--asignaciones=12,15 | --completa]");
  process.exit(1);
}

let completa = false;
let asignaciones = null;
for (const o of opciones) {
  if (o === "--completa") completa = true;
  else if (/^--asignaciones=\d+(,\d+)*$/.test(o)) asignaciones = o.split("=")[1].split(",").map(Number);
  else {
    console.error(`Opción desconocida: ${o}`);
    process.exit(1);
  }
}

const crudo = readFileSync(archivo);
const copia = JSON.parse((archivo.endsWith(".gz") ? gunzipSync(crudo) : crudo).toString("utf8"));
const sentencias = sentenciasRestaurar(copia, { completa, asignaciones });

console.log(`-- Copia del ${copia.tomada}${completa ? " (restauración completa: borra lo actual)" : ""}`);
console.log(["BEGIN", ...sentencias, "COMMIT"].join(";\n\n") + ";");
