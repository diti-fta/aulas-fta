import { sql } from "@/lib/db";
import { ensureSchema } from "@/lib/schema";
import { acceso, conexion, ErrorGoogle } from "@/lib/google";
import { NOMBRE, NOMBRE_COMPLETO } from "@/lib/marca";

/**
 * Los correos que manda la app, desde la cuenta de Google conectada en
 * Administración → Google Calendar (tecnologia.fta), con la API de Gmail.
 *
 * Mientras los envíos a docentes no estén habilitados, todo va al correo de
 * prueba: `enviarCorreo` rechaza cualquier otro destino, venga de donde venga.
 */

const ENVIAR = "https://gmail.googleapis.com/gmail/v1/users/me/messages/send";
const ESPERA_MS = 20_000;

export type EstadoCorreo = {
  /** La cuenta conectada dio permiso para mandar correos. */
  permiso: boolean;
  cuenta: string | null;
  /** Se les puede escribir a los docentes. Si no, solo a `prueba`. */
  habilitado: boolean;
  prueba: string | null;
};

export async function estadoCorreo(): Promise<EstadoCorreo> {
  await ensureSchema();
  const [c, filas] = await Promise.all([
    conexion(),
    sql`SELECT key, value FROM app_config WHERE key IN ('google_correo', 'correo_habilitado', 'correo_prueba')`,
  ]);
  const valores = new Map((filas as { key: string; value: string }[]).map((f) => [f.key, f.value]));
  return {
    permiso: c.configurada && c.conectada && valores.has("google_correo"),
    cuenta: c.cuenta,
    habilitado: valores.get("correo_habilitado") === "si",
    prueba: valores.get("correo_prueba") ?? null,
  };
}

export async function guardarEnvios(habilitado: boolean, prueba: string | null): Promise<void> {
  for (const [clave, valor] of [
    ["correo_habilitado", habilitado ? "si" : null],
    ["correo_prueba", prueba],
  ] as const) {
    if (valor === null) await sql`DELETE FROM app_config WHERE key = ${clave}`;
    else {
      await sql`
        INSERT INTO app_config (key, value) VALUES (${clave}, ${valor})
        ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()
      `;
    }
  }
}

export type Correo = { para: string; responderA: string | null; asunto: string; html: string; texto: string };

/** Un encabezado con tildes, en trozos de a lo sumo 75 caracteres. */
function encabezado(valor: string): string {
  const limpio = valor.replace(/[\r\n]+/g, " ");
  if (/^[\x20-\x7e]*$/.test(limpio)) return limpio;
  const trozos: string[] = [];
  let actual = "";
  for (const letra of limpio) {
    if (Buffer.byteLength(actual + letra) > 42) {
      trozos.push(actual);
      actual = "";
    }
    actual += letra;
  }
  return [...trozos, actual].map((t) => `=?UTF-8?B?${Buffer.from(t).toString("base64")}?=`).join("\r\n ");
}

const enRenglones = (t: string) => (Buffer.from(t).toString("base64").match(/.{1,76}/g) ?? []).join("\r\n");

/** El mensaje completo, con una versión en texto para quien no ve HTML. */
export function armarMensaje(c: Correo, desde: string | null): string {
  const corte = `puerta-${crypto.randomUUID()}`;
  const parte = (tipo: string, contenido: string) =>
    `--${corte}\r\nContent-Type: ${tipo}; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n${enRenglones(contenido)}\r\n`;
  return [
    ...(desde ? [`From: ${encabezado(`${NOMBRE} · Facultad de Turismo y Ambiente`)} <${desde}>`] : []),
    `To: ${c.para}`,
    ...(c.responderA ? [`Reply-To: ${c.responderA}`] : []),
    `Subject: ${encabezado(c.asunto)}`,
    "MIME-Version: 1.0",
    `Content-Type: multipart/alternative; boundary="${corte}"`,
    "",
    parte("text/plain", c.texto) + parte("text/html", c.html) + `--${corte}--`,
  ].join("\r\n");
}

export async function enviarCorreo(c: Correo): Promise<void> {
  const estado = await estadoCorreo();
  if (!estado.permiso) {
    throw new ErrorGoogle("Falta el permiso para mandar correos: hay que volver a conectar en Administración → Google Calendar.");
  }
  if (!estado.habilitado && c.para !== estado.prueba) {
    throw new ErrorGoogle("Los envíos a docentes todavía no están habilitados: solo se manda al correo de prueba.");
  }
  const cuerpo = JSON.stringify({ raw: Buffer.from(armarMensaje(c, estado.cuenta)).toString("base64url") });
  const mandar = async (nuevo: boolean) =>
    fetch(ENVIAR, {
      method: "POST",
      headers: { Authorization: `Bearer ${await acceso({ nuevo })}`, "Content-Type": "application/json" },
      body: cuerpo,
      cache: "no-store",
      signal: AbortSignal.timeout(ESPERA_MS),
    });
  let r: Response;
  try {
    r = await mandar(false);
    // El permiso en memoria puede ser de antes de volver a conectar.
    if (r.status === 401 || (r.status === 403 && /insufficient/i.test(await r.clone().text()))) r = await mandar(true);
  } catch (error) {
    if (error instanceof ErrorGoogle) throw error;
    // No se reintenta solo: puede haber salido y sería un correo repetido.
    console.error("Gmail: falló la conexión", error);
    throw new ErrorGoogle("No se supo si el correo salió: Gmail no respondió.");
  }
  if (r.ok) return;
  const datos = (await r.json().catch(() => null)) as { error?: { message?: string; errors?: { reason?: string }[] } } | null;
  const motivo = datos?.error?.errors?.[0]?.reason;
  if (motivo === "accessNotConfigured") {
    throw new ErrorGoogle("Falta activar la API de Gmail en el proyecto de Google Cloud «Aulas FTA».");
  }
  if (r.status === 429 || motivo === "rateLimitExceeded" || motivo === "userRateLimitExceeded" || motivo === "dailyLimitExceeded") {
    throw new ErrorGoogle("Gmail pidió esperar: se llegó al límite de correos por ahora.");
  }
  throw new ErrorGoogle(`Gmail no aceptó el correo: ${datos?.error?.message ?? r.status}`, r.status);
}

/* ====================================================================== */
/* El diseño                                                               */
/* ====================================================================== */

export const escaparHtml = (t: string) =>
  t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** La tarjeta de todos los correos. `cuerpo` ya es HTML. */
export function tarjetaDeCorreo(titulo: string, bajada: string, cuerpo: string, pie: string): string {
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"></head>
<body style="margin:0;padding:24px 12px;background:#f4f4f5;font-family:Arial,Helvetica,sans-serif;color:#18181b">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:12px;overflow:hidden">
<tr><td style="background:#059669;color:#ffffff;padding:20px 24px"><div style="font-size:19px;font-weight:bold">${escaparHtml(titulo)}</div><div style="font-size:13px;padding-top:4px">${escaparHtml(bajada)}</div></td></tr>
<tr><td style="padding:24px;font-size:15px;line-height:1.5">${cuerpo}</td></tr>
<tr><td style="background:#fafafa;border-top:1px solid #e4e4e7;padding:16px 24px;font-size:12px;line-height:1.5;color:#52525b">${escaparHtml(pie)}<br>${NOMBRE} · ${NOMBRE_COMPLETO}<br>Facultad de Turismo y Ambiente, Universidad Provincial de Córdoba</td></tr>
</table></td></tr></table></body></html>`;
}

export function botonDeCorreo(texto: string, url: string): string {
  return `<p style="margin:24px 0"><a href="${escaparHtml(url)}" style="background:#059669;color:#ffffff;text-decoration:none;font-weight:bold;padding:12px 20px;border-radius:8px;display:inline-block">${escaparHtml(texto)}</a></p>`;
}
