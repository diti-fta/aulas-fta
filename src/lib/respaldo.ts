import { gzipSync } from "node:zlib";
import { sql } from "@/lib/db";
import { ensureSchema } from "@/lib/schema";
import { SCHEMA_VERSION } from "@/lib/schema-statements.mjs";
import { CONSULTA_COPIA } from "@/lib/respaldo-datos.mjs";
import { ahora, hoy, sumarDias } from "@/lib/fechas";
import { acceso, ErrorGoogle } from "@/lib/google";
import { NOMBRE } from "@/lib/marca";

/**
 * Copia diaria de la base en el Drive de la cuenta de Google conectada.
 *
 * El plan gratuito de Neon solo permite volver unas horas atrás. Cada noche
 * (`vercel.json`) se guarda un archivo con todas las tablas en la carpeta
 * «PUERTA - Copias de seguridad». El permiso pedido (drive.file) solo deja
 * ver y tocar lo que la app creó. No se borra ninguna copia: comprimidas
 * pesan muy poco.
 *
 * Para volver a cargar una: `scripts/restaurar.mjs`.
 */

const DRIVE = "https://www.googleapis.com/drive/v3/files";
const SUBIDA = "https://www.googleapis.com/upload/drive/v3/files";
const CARPETA = `${NOMBRE} - Copias de seguridad`;
const TIPO_CARPETA = "application/vnd.google-apps.folder";
const ESPERA_MS = 30_000;

export type EstadoRespaldo = {
  /** La cuenta conectada dio permiso para guardar en Drive. */
  disponible: boolean;
  /** «AAAA-MM-DD HH:MM» de la última copia que salió bien. */
  ultimo: string | null;
  error: string | null;
  carpetaUrl: string | null;
  /** Hace más de dos días que no hay copia, o no se puede hacer. */
  atrasado: boolean;
};

export async function estadoRespaldo(): Promise<EstadoRespaldo> {
  await ensureSchema();
  const filas = (await sql`
    SELECT key, value FROM app_config
     WHERE key IN ('google_drive', 'respaldo_ultimo', 'respaldo_error', 'respaldo_carpeta')
  `) as { key: string; value: string }[];
  const c = new Map(filas.map((f) => [f.key, f.value]));
  const disponible = c.has("google_drive");
  const ultimo = c.get("respaldo_ultimo") ?? null;
  const carpeta = c.get("respaldo_carpeta");
  return {
    disponible,
    ultimo,
    error: c.get("respaldo_error") ?? null,
    carpetaUrl: carpeta ? `https://drive.google.com/drive/folders/${encodeURIComponent(carpeta)}` : null,
    atrasado: !disponible || !ultimo || ultimo.slice(0, 10) < sumarDias(hoy(), -2),
  };
}

async function guardar(clave: string, valor: string): Promise<void> {
  await sql`
    INSERT INTO app_config (key, value) VALUES (${clave}, ${valor})
    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()
  `;
}

async function drive<T>(url: string, init: RequestInit = {}): Promise<T> {
  const r = await fetch(url, {
    ...init,
    headers: { Authorization: `Bearer ${await acceso()}`, ...init.headers },
    cache: "no-store",
    signal: AbortSignal.timeout(ESPERA_MS),
  });
  const datos = (await r.json().catch(() => null)) as (T & { error?: { message?: string } }) | null;
  if (!r.ok || !datos) {
    throw new ErrorGoogle(`Google Drive devolvió un error: ${datos?.error?.message ?? r.status}`, r.status);
  }
  return datos;
}

/** La carpeta de las copias. Si la borraron o la mandaron a la papelera, otra. */
async function carpeta(): Promise<string> {
  const [fila] = (await sql`SELECT value FROM app_config WHERE key = 'respaldo_carpeta'`) as { value: string }[];
  if (fila) {
    try {
      const actual = await drive<{ trashed?: boolean }>(`${DRIVE}/${encodeURIComponent(fila.value)}?fields=trashed`);
      if (!actual.trashed) return fila.value;
    } catch (error) {
      if (!(error instanceof ErrorGoogle) || error.estado !== 404) throw error;
    }
  }
  const nueva = await drive<{ id: string }>(`${DRIVE}?fields=id`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: CARPETA, mimeType: TIPO_CARPETA }),
  });
  await guardar("respaldo_carpeta", nueva.id);
  return nueva.id;
}

async function subir(nombre: string, contenido: Buffer): Promise<void> {
  const limite = `copia-${crypto.randomUUID()}`;
  const ficha = JSON.stringify({ name: nombre, parents: [await carpeta()], mimeType: "application/gzip" });
  const cuerpo = Buffer.concat([
    Buffer.from(`--${limite}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${ficha}\r\n`),
    Buffer.from(`--${limite}\r\nContent-Type: application/gzip\r\n\r\n`),
    contenido,
    Buffer.from(`\r\n--${limite}--\r\n`),
  ]);
  await drive<{ id: string }>(`${SUBIDA}?uploadType=multipart&fields=id`, {
    method: "POST",
    headers: { "Content-Type": `multipart/related; boundary=${limite}` },
    body: new Uint8Array(cuerpo),
  });
}

export type Resultado = "hecha" | "ya estaba" | "sin permiso" | "error";

/**
 * Hace la copia del día. Sin `forzar`, a lo sumo una por día y un intento
 * cada diez minutos: la dirección que llama la tarea nocturna es pública y no
 * tiene que servir para hacer trabajar de más a la app. No devuelve datos.
 */
export async function hacerRespaldo({ forzar = false } = {}): Promise<Resultado> {
  const estado = await estadoRespaldo();
  if (!estado.disponible) return "sin permiso";

  if (!forzar) {
    if (estado.ultimo?.slice(0, 10) === hoy()) return "ya estaba";
    const turno = await sql`
      INSERT INTO app_config (key, value) VALUES ('respaldo_intento', '1')
      ON CONFLICT (key) DO UPDATE SET updated_at = NOW()
       WHERE app_config.updated_at < NOW() - INTERVAL '10 minutes'
      RETURNING key
    `;
    if (turno.length === 0) return "ya estaba";
  }

  try {
    const [fila] = (await sql(CONSULTA_COPIA)) as { tablas: string }[];
    const momento = `${hoy()} ${ahora()}`;
    const copia = { formato: 1, esquema: SCHEMA_VERSION, tomada: momento, tablas: JSON.parse(fila.tablas) };
    await subir(`puerta-${momento.replace(" ", "-").replace(":", "")}.json.gz`, gzipSync(JSON.stringify(copia)));
    await guardar("respaldo_ultimo", momento);
    await sql`DELETE FROM app_config WHERE key = 'respaldo_error'`;
    return "hecha";
  } catch (error) {
    console.error("Copia de seguridad", error);
    await guardar(
      "respaldo_error",
      error instanceof ErrorGoogle ? error.message : "Falló la copia. El detalle quedó en los registros de Vercel."
    );
    return "error";
  }
}
