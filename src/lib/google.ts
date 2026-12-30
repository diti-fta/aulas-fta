import { headers } from "next/headers";
import { sql } from "@/lib/db";
import { ensureSchema } from "@/lib/schema";
import { NOMBRE } from "@/lib/marca";
import { ZONA } from "@/lib/fechas";
import { titulo } from "@/lib/datos";

/**
 * El calendario de Google compartido de la facultad.
 *
 * La cuenta dueña del calendario (tecnologia.fta) da permiso una sola vez
 * desde Administración → Google Calendar. Google devuelve un «refresh token»
 * que no vence solo: se guarda cifrado en app_config y con él la app pide,
 * cuando hace falta, un permiso de una hora para crear, cambiar o borrar
 * eventos.
 *
 * La clave para cifrarlo sale de GOOGLE_CLIENT_SECRET, que vive solo en
 * Vercel: quien lea la base no puede usar el token sin ese secreto. Si se
 * cambia el secreto, el token guardado deja de servir y hay que volver a
 * conectar (la app lo avisa).
 *
 * La app manda: el evento se arma siempre a partir de la reserva. Si alguien
 * lo cambia a mano en Calendar, se pisa la próxima vez que se guarde la
 * reserva. Si Google falla, la reserva se guarda igual y se avisa.
 */

export const ALCANCES = [
  "https://www.googleapis.com/auth/calendar.events",
  "https://www.googleapis.com/auth/calendar.calendarlist.readonly",
  // Para las copias de seguridad: solo archivos creados por la app.
  "https://www.googleapis.com/auth/drive.file",
];

/**
 * Mandar correos desde la cuenta conectada (src/lib/correo.ts). Se pide junto
 * con los demás, pero si no lo dan, el resto funciona igual.
 */
export const ALCANCE_CORREO = "https://www.googleapis.com/auth/gmail.send";

const API = "https://www.googleapis.com/calendar/v3";
const TOKEN = "https://oauth2.googleapis.com/token";
const ESPERA_MS = 10_000;

const CLAVES = {
  token: "google_refresh_token",
  cuenta: "google_cuenta",
  calendario: "google_calendario_id",
  nombre: "google_calendario_nombre",
} as const;

/* ====================================================================== */
/* Configuración                                                           */
/* ====================================================================== */

export function credenciales(): { id: string; secreto: string } | null {
  const id = process.env.GOOGLE_CLIENT_ID?.trim();
  const crudo = process.env.GOOGLE_CLIENT_SECRET?.trim();
  // Si al pegarlo quedaron comillas o un pedazo del JSON que baja Google,
  // se usa solo el secreto en sí.
  const secreto = crudo?.match(/GOCSPX-[A-Za-z0-9_-]+/)?.[0] ?? crudo;
  return id && secreto ? { id, secreto } : null;
}

/** La dirección de esta app tal como llegó el pedido: sirve en Vercel y en local. */
export async function origen(): Promise<string> {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3011";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto.split(",")[0]}://${host.split(",")[0]}`;
}

export async function redireccion(): Promise<string> {
  return `${await origen()}/api/google/vuelta`;
}

export type Conexion = {
  /** Están GOOGLE_CLIENT_ID y GOOGLE_CLIENT_SECRET. */
  configurada: boolean;
  /** Hay un permiso guardado. */
  conectada: boolean;
  cuenta: string | null;
  calendarioId: string | null;
  calendarioNombre: string | null;
};

async function leerConfig(): Promise<Map<string, string>> {
  await ensureSchema();
  const filas = (await sql`
    SELECT key, value FROM app_config WHERE key LIKE 'google\\_%'
  `) as { key: string; value: string }[];
  return new Map(filas.map((f) => [f.key, f.value]));
}

export async function conexion(): Promise<Conexion> {
  const c = await leerConfig();
  return {
    configurada: credenciales() !== null,
    conectada: c.has(CLAVES.token),
    cuenta: c.get(CLAVES.cuenta) ?? null,
    calendarioId: c.get(CLAVES.calendario) ?? null,
    calendarioNombre: c.get(CLAVES.nombre) ?? null,
  };
}

/** Si se pueden crear eventos: hay credenciales, permiso y calendario elegido. */
export async function calendarioListo(): Promise<{ id: string; nombre: string } | null> {
  const c = await conexion();
  if (!c.configurada || !c.conectada || !c.calendarioId) return null;
  return { id: c.calendarioId, nombre: c.calendarioNombre ?? c.calendarioId };
}

async function guardar(clave: string, valor: string): Promise<void> {
  await sql`
    INSERT INTO app_config (key, value) VALUES (${clave}, ${valor})
    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()
  `;
}

/* ====================================================================== */
/* Cifrado del permiso                                                     */
/* ====================================================================== */

const b64 = (b: ArrayBuffer | Uint8Array) => Buffer.from(b as ArrayBuffer).toString("base64url");
const deB64 = (s: string) => new Uint8Array(Buffer.from(s, "base64url"));

async function claveDeCifrado(): Promise<CryptoKey> {
  const cred = credenciales();
  if (!cred) throw new ErrorGoogle("Faltan GOOGLE_CLIENT_ID y GOOGLE_CLIENT_SECRET en el servidor.");
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(cred.secreto), "HKDF", false, [
    "deriveKey",
  ]);
  return crypto.subtle.deriveKey(
    {
      name: "HKDF",
      hash: "SHA-256",
      salt: new TextEncoder().encode("aulas-fta"),
      info: new TextEncoder().encode("google-refresh-token"),
    },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

async function cifrar(texto: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const datos = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    await claveDeCifrado(),
    new TextEncoder().encode(texto)
  );
  return `v1.${b64(iv)}.${b64(datos)}`;
}

async function descifrar(guardado: string): Promise<string> {
  const [version, iv, datos] = guardado.split(".");
  if (version !== "v1" || !iv || !datos) throw new ErrorGoogle(DESCONECTADA);
  try {
    const claro = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: deB64(iv) },
      await claveDeCifrado(),
      deB64(datos)
    );
    return new TextDecoder().decode(claro);
  } catch {
    // Otro GOOGLE_CLIENT_SECRET que el de cuando se conectó.
    throw new ErrorGoogle(DESCONECTADA);
  }
}

/* ====================================================================== */
/* Pedidos a Google                                                        */
/* ====================================================================== */

/** Un problema con Google, con un texto para mostrar tal cual. */
export class ErrorGoogle extends Error {
  constructor(
    mensaje: string,
    readonly estado?: number
  ) {
    super(mensaje);
  }
}

const DESCONECTADA =
  "La conexión con Google Calendar venció o la quitaron. Una cuenta de administración total tiene que volver a conectarla en Administración → Google Calendar.";

async function pedir(url: string, init: RequestInit, intento = 1): Promise<Response> {
  try {
    return await fetch(url, { ...init, cache: "no-store", signal: AbortSignal.timeout(ESPERA_MS) });
  } catch (error) {
    if (error instanceof Error && error.name === "TimeoutError") {
      throw new ErrorGoogle("Google Calendar no respondió a tiempo.");
    }
    // Un corte de red (por ejemplo, una conexión vieja que Google ya cerró):
    // se prueba una vez más antes de rendirse.
    if (intento === 1) return pedir(url, init, 2);
    console.error("Google Calendar: falló la conexión", error);
    throw new ErrorGoogle("No se pudo hablar con Google Calendar (problema de red).");
  }
}

type Permisos = {
  access_token?: string;
  expires_in?: number;
  refresh_token?: string;
  scope?: string;
  id_token?: string;
  error?: string;
};

/** Cambia por permisos el código que devuelve Google al volver de su pantalla. */
async function canjear(codigo: string): Promise<Permisos & { access_token: string }> {
  const cred = credenciales();
  if (!cred) throw new ErrorGoogle("Faltan GOOGLE_CLIENT_ID y GOOGLE_CLIENT_SECRET en el servidor.");
  const r = await pedir(TOKEN, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code: codigo,
      client_id: cred.id,
      client_secret: cred.secreto,
      redirect_uri: await redireccion(),
      grant_type: "authorization_code",
    }),
  });
  const datos = (await r.json().catch(() => ({}))) as Permisos;
  if (!r.ok || !datos.access_token) {
    if (datos.error === "invalid_client") {
      throw new ErrorGoogle(
        "Google no reconoce el par cliente y secreto. Revisá en Vercel que GOOGLE_CLIENT_SECRET sea el del cliente «Aulas FTA (web)» (empieza con GOCSPX-) y volvé a desplegar."
      );
    }
    throw new ErrorGoogle(`Google no aceptó el permiso (${datos.error ?? r.status}).`);
  }
  return { ...datos, access_token: datos.access_token };
}

/**
 * Con qué cuenta entró alguien que solo tenía que mostrar quién es. El dato
 * viene directo de Google por una conexión segura, así que no hace falta
 * controlar la firma del id_token.
 */
export async function correoDeQuienEntro(codigo: string): Promise<string> {
  const { id_token } = await canjear(codigo);
  try {
    const datos = JSON.parse(Buffer.from(id_token!.split(".")[1], "base64url").toString("utf8")) as {
      email?: string;
      email_verified?: boolean;
    };
    if (datos.email && datos.email_verified) return datos.email.toLowerCase();
  } catch {
    // Sin id_token, o ilegible.
  }
  throw new ErrorGoogle("Google no confirmó tu cuenta. Probá de nuevo.");
}

/** Guarda la conexión de la cuenta que va a manejar el calendario, las copias y los correos. */
export async function canjearCodigo(codigo: string): Promise<void> {
  const datos = await canjear(codigo);
  if (!datos.refresh_token) {
    throw new ErrorGoogle(
      `Google no entregó un permiso permanente. Quitá el acceso de «${NOMBRE}» en myaccount.google.com/permissions y volvé a conectar.`
    );
  }
  const concedidos = (datos.scope ?? "").split(" ");
  const faltan = ALCANCES.filter((a) => !concedidos.includes(a));
  if (faltan.length > 0) {
    throw new ErrorGoogle("Hay que marcar todos los permisos que pide la pantalla de Google. Volvé a conectar.");
  }

  // El calendario «primary» se llama como la cuenta: así se sabe cuál conectó.
  const yo: { id?: string } = await fetch(`${API}/users/me/calendarList/primary`, {
    headers: { Authorization: `Bearer ${datos.access_token}` },
    cache: "no-store",
    signal: AbortSignal.timeout(ESPERA_MS),
  })
    .then((x) => (x.ok ? (x.json() as Promise<{ id?: string }>) : {}))
    .catch(() => ({}));

  const cuenta = yo.id ?? "cuenta de Google";
  const anterior = (await leerConfig()).get(CLAVES.cuenta);
  await guardar(CLAVES.token, await cifrar(datos.refresh_token));
  await guardar(CLAVES.cuenta, cuenta);
  await guardar("google_drive", "si");
  if (concedidos.includes(ALCANCE_CORREO)) await guardar("google_correo", "si");
  else await sql`DELETE FROM app_config WHERE key = 'google_correo'`;
  // Si es otra cuenta, hay que volver a elegir el calendario.
  if (anterior !== cuenta) {
    await sql`DELETE FROM app_config WHERE key IN (${CLAVES.calendario}, ${CLAVES.nombre})`;
  }
  accesoEnMemoria = { token: datos.access_token, vence: Date.now() + (datos.expires_in ?? 3600) * 1000 };
}

/** El permiso de una hora, guardado en memoria mientras dure la función. */
let accesoEnMemoria: { token: string; vence: number } | null = null;

/**
 * Con `nuevo` no usa el que tenga en memoria: puede ser de antes de volver a
 * conectar, y no traer un permiso que se dio recién.
 */
export async function acceso({ nuevo = false } = {}): Promise<string> {
  if (!nuevo && accesoEnMemoria && accesoEnMemoria.vence > Date.now() + 60_000) return accesoEnMemoria.token;
  const cred = credenciales();
  if (!cred) throw new ErrorGoogle("Faltan GOOGLE_CLIENT_ID y GOOGLE_CLIENT_SECRET en el servidor.");
  const guardado = (await leerConfig()).get(CLAVES.token);
  if (!guardado) throw new ErrorGoogle(DESCONECTADA);

  const r = await pedir(TOKEN, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: cred.id,
      client_secret: cred.secreto,
      refresh_token: await descifrar(guardado),
      grant_type: "refresh_token",
    }),
  });
  const datos = (await r.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; error?: string };
  if (!r.ok || !datos.access_token) {
    if (datos.error === "invalid_grant") throw new ErrorGoogle(DESCONECTADA);
    throw new ErrorGoogle(`Google no dio permiso (${datos.error ?? r.status}).`);
  }
  accesoEnMemoria = { token: datos.access_token, vence: Date.now() + (datos.expires_in ?? 3600) * 1000 };
  return datos.access_token;
}

async function api<T>(metodo: string, ruta: string, cuerpo?: unknown): Promise<T | null> {
  const r = await pedir(`${API}${ruta}`, {
    method: metodo,
    headers: {
      Authorization: `Bearer ${await acceso()}`,
      ...(cuerpo ? { "Content-Type": "application/json" } : {}),
    },
    body: cuerpo ? JSON.stringify(cuerpo) : undefined,
  });
  if (r.status === 204) return null;
  const datos = (await r.json().catch(() => null)) as (T & { error?: { message?: string } }) | null;
  if (!r.ok) {
    if (r.status === 401) accesoEnMemoria = null;
    const detalle = datos?.error?.message;
    const mensaje =
      r.status === 403 || r.status === 404
        ? "La cuenta conectada no puede escribir en ese calendario (o el calendario ya no existe)."
        : `Google Calendar devolvió un error${detalle ? `: ${detalle}` : ` (${r.status})`}.`;
    throw new ErrorGoogle(mensaje, r.status);
  }
  return datos;
}

export type Calendario = { id: string; nombre: string; principal: boolean };

/** Los calendarios donde la cuenta conectada puede crear eventos. */
export async function listarCalendarios(): Promise<Calendario[]> {
  const datos = await api<{ items?: { id: string; summary?: string; summaryOverride?: string; primary?: boolean }[] }>(
    "GET",
    "/users/me/calendarList?minAccessRole=writer&maxResults=250"
  );
  return (datos?.items ?? [])
    .map((c) => ({ id: c.id, nombre: c.summaryOverride ?? c.summary ?? c.id, principal: !!c.primary }))
    .sort((a, b) => Number(b.principal) - Number(a.principal) || a.nombre.localeCompare(b.nombre, "es"));
}

export async function elegirCalendario(id: string): Promise<Calendario> {
  const elegido = (await listarCalendarios()).find((c) => c.id === id);
  if (!elegido) throw new ErrorGoogle("Ese calendario no está entre los que la cuenta conectada puede editar.");
  await guardar(CLAVES.calendario, elegido.id);
  await guardar(CLAVES.nombre, elegido.nombre);
  return elegido;
}

/** Quita el permiso en Google y lo borra de la base. Los eventos creados quedan. */
export async function desconectar(): Promise<void> {
  const guardado = (await leerConfig()).get(CLAVES.token);
  if (guardado) {
    try {
      const token = await descifrar(guardado);
      await pedir(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(token)}`, { method: "POST" });
    } catch {
      // Si ya no servía, no hay nada que revocar.
    }
  }
  await sql`DELETE FROM app_config WHERE key LIKE 'google\\_%'`;
  accesoEnMemoria = null;
}

/* ====================================================================== */
/* Invitados                                                               */
/* ====================================================================== */

export const MAX_INVITADOS = 50;

/**
 * Lee la lista de invitados tal como la escriben: separados por coma, punto
 * y coma, espacio o renglón. Devuelve los correos limpios y sin repetir, o
 * el primero que no parece un correo.
 */
export function leerInvitados(valor: string | null): { correos: string[] } | { invalido: string } {
  const correos: string[] = [];
  for (const parte of (valor ?? "").split(/[\s,;]+/)) {
    const limpio = parte.replace(/^<|>$/g, "").trim().toLowerCase();
    if (!limpio) continue;
    if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(limpio)) return { invalido: parte };
    if (!correos.includes(limpio)) correos.push(limpio);
  }
  return { correos };
}

/* ====================================================================== */
/* El evento de una reserva                                                */
/* ====================================================================== */

type Estado = {
  id: number;
  tipo: "especifica" | "recurrente";
  en_calendario: boolean;
  invitados: string | null;
  google_calendario: string | null;
  google_evento_id: string | null;
  google_firma: string | null;
  google_error: string | null;
  area: string;
  materia: string | null;
  actividad: string | null;
  examen: boolean;
  comision: string | null;
  docente: string | null;
  acompanantes: string | null;
  observaciones: string | null;
  fecha: string | null;
  hora_inicio: string | null;
  hora_fin: string | null;
  aula: string | null;
  activa: boolean;
};

async function leerEstado(id: number): Promise<Estado | null> {
  const [fila] = (await sql`
    SELECT a.id, a.tipo, a.en_calendario, a.invitados, a.google_calendario,
           a.google_evento_id, a.google_firma, a.google_error, ar.nombre AS area, m.nombre AS materia,
           a.actividad, a.examen, a.comision, a.docente, a.acompanantes, a.observaciones,
           to_char(o.fecha, 'YYYY-MM-DD') AS fecha,
           to_char(o.hora_inicio, 'HH24:MI') AS hora_inicio,
           to_char(o.hora_fin, 'HH24:MI') AS hora_fin,
           au.nombre AS aula, COALESCE(o.estado = 'activa', FALSE) AS activa
      FROM asignaciones a
      JOIN areas ar ON ar.id = a.area_id
      LEFT JOIN materias m ON m.id = a.materia_id
      LEFT JOIN LATERAL (
        SELECT * FROM ocurrencias x WHERE x.asignacion_id = a.id ORDER BY x.fecha LIMIT 1
      ) o ON TRUE
      LEFT JOIN aulas au ON au.id = o.aula_id
     WHERE a.id = ${id}
  `) as Estado[];
  return fila ?? null;
}

function armarEvento(e: Estado, base: string) {
  const enlace = `${base}/asignaciones/${e.id}`;
  const quienes = [e.docente, e.acompanantes].filter(Boolean).join("; ");
  const descripcion = [
    `${e.area}`,
    quienes ? `${e.examen ? "Mesa examinadora" : "Docente o responsable"}: ${quienes}` : null,
    e.observaciones ? `Observaciones: ${e.observaciones}` : null,
    "",
    `Reserva en ${NOMBRE}: ${enlace}`,
    "Los cambios se hacen en la app, no acá: lo que se cambie en el calendario se pierde al volver a guardar la reserva.",
  ]
    .filter((x) => x !== null)
    .join("\n");
  const invitados = leerInvitados(e.invitados);
  return {
    summary: `${titulo(e)}${e.comision ? ` (com. ${e.comision})` : ""}`,
    location: e.aula ?? undefined,
    description: descripcion,
    start: { dateTime: `${e.fecha}T${e.hora_inicio}:00`, timeZone: ZONA },
    end: { dateTime: `${e.fecha}T${e.hora_fin}:00`, timeZone: ZONA },
    attendees: "correos" in invitados ? invitados.correos.map((email) => ({ email })) : [],
    guestsCanModify: false,
    guestsCanInviteOthers: false,
    status: "confirmed",
    source: { title: NOMBRE, url: enlace },
    extendedProperties: { private: { aulasFta: String(e.id) } },
  };
}

async function firma(evento: unknown): Promise<string> {
  const datos = new TextEncoder().encode(JSON.stringify(evento));
  return b64(await crypto.subtle.digest("SHA-256", datos)).slice(0, 22);
}

type EventoGoogle = { id: string; htmlLink?: string };

async function borrarEvento(calendario: string, eventoId: string): Promise<void> {
  try {
    await api("DELETE", `/calendars/${encodeURIComponent(calendario)}/events/${encodeURIComponent(eventoId)}?sendUpdates=all`);
  } catch (error) {
    // Ya borrado a mano en Calendar: el resultado es el buscado.
    if (error instanceof ErrorGoogle && (error.estado === 404 || error.estado === 410)) return;
    throw error;
  }
}

/**
 * Deja el evento de la reserva como tiene que estar: lo crea, lo actualiza o
 * lo borra. Nunca tira: devuelve un aviso para mostrar si algo falló (y lo
 * deja anotado en la reserva para reintentar), o null si salió bien o no
 * había nada que hacer.
 */
export async function sincronizar(asignacionId: number): Promise<string | null> {
  let e: Estado | null = null;
  try {
    e = await leerEstado(asignacionId);
    if (!e) return null;
    // Por ahora solo reservas de una sola fecha.
    const quiere = e.en_calendario && e.tipo === "especifica" && e.activa && !!e.fecha;
    if (!quiere && !e.google_evento_id) {
      if (e.google_error) await anotar(e.id, {});
      return null;
    }

    if (!quiere) {
      await borrarEvento(e.google_calendario!, e.google_evento_id!);
      await anotar(e.id, {});
      return null;
    }

    const evento = armarEvento(e, await origen());
    const nuevaFirma = await firma(evento);
    if (e.google_evento_id && e.google_firma === nuevaFirma) {
      if (e.google_error) await sql`UPDATE asignaciones SET google_error = NULL WHERE id = ${e.id}`;
      return null;
    }

    let calendario = e.google_calendario;
    let hecho: EventoGoogle | null = null;
    if (e.google_evento_id && calendario) {
      try {
        hecho = await api<EventoGoogle>(
          "PATCH",
          `/calendars/${encodeURIComponent(calendario)}/events/${encodeURIComponent(e.google_evento_id)}?sendUpdates=all`,
          evento
        );
      } catch (error) {
        // Lo borraron del todo en Calendar: se crea de nuevo.
        if (!(error instanceof ErrorGoogle && (error.estado === 404 || error.estado === 410))) throw error;
      }
    }
    if (!hecho) {
      const listo = await calendarioListo();
      if (!listo) throw new ErrorGoogle(DESCONECTADA);
      calendario = listo.id;
      hecho = await api<EventoGoogle>(
        "POST",
        `/calendars/${encodeURIComponent(calendario)}/events?sendUpdates=all`,
        evento
      );
    }
    await anotar(e.id, { calendario, eventoId: hecho!.id, url: hecho!.htmlLink ?? null, firma: nuevaFirma });
    return null;
  } catch (error) {
    const mensaje =
      error instanceof ErrorGoogle ? error.message : "No se pudo hablar con Google Calendar.";
    if (!(error instanceof ErrorGoogle)) console.error("Google Calendar", error);
    if (e) {
      await sql`UPDATE asignaciones SET google_error = ${mensaje} WHERE id = ${e.id}`.catch(() => undefined);
    }
    return `La reserva quedó guardada, pero no se pudo actualizar el evento del calendario: ${mensaje}`;
  }
}

async function anotar(
  id: number,
  r: { calendario?: string | null; eventoId?: string | null; url?: string | null; firma?: string }
): Promise<void> {
  await sql`
    UPDATE asignaciones
       SET google_calendario = ${r.calendario ?? null}, google_evento_id = ${r.eventoId ?? null},
           google_evento_url = ${r.url ?? null}, google_firma = ${r.firma ?? null}, google_error = NULL
     WHERE id = ${id}
  `;
}

/** Para borrar el evento de una reserva que se va a eliminar: leerlo antes. */
export async function eventoDe(asignacionId: number): Promise<{ calendario: string; eventoId: string } | null> {
  const [fila] = (await sql`
    SELECT google_calendario, google_evento_id FROM asignaciones WHERE id = ${asignacionId}
  `) as { google_calendario: string | null; google_evento_id: string | null }[];
  return fila?.google_calendario && fila.google_evento_id
    ? { calendario: fila.google_calendario, eventoId: fila.google_evento_id }
    : null;
}

/** Borra el evento de una reserva que ya no existe. Devuelve un aviso si falló. */
export async function borrarEventoSuelto(ev: { calendario: string; eventoId: string }): Promise<string | null> {
  try {
    await borrarEvento(ev.calendario, ev.eventoId);
    return null;
  } catch (error) {
    const mensaje = error instanceof ErrorGoogle ? error.message : "No se pudo hablar con Google Calendar.";
    return `Se eliminó la reserva, pero el evento sigue en el calendario y hay que borrarlo a mano: ${mensaje}`;
  }
}

/** Lo que muestra el detalle de una reserva (solo con sesión). */
export async function calendarioDeAsignacion(id: number): Promise<{
  en_calendario: boolean;
  invitados: string[];
  url: string | null;
  error: string | null;
}> {
  const [fila] = (await sql`
    SELECT en_calendario, invitados, google_evento_url, google_error FROM asignaciones WHERE id = ${id}
  `) as { en_calendario: boolean; invitados: string | null; google_evento_url: string | null; google_error: string | null }[];
  const inv = leerInvitados(fila?.invitados ?? null);
  return {
    en_calendario: !!fila?.en_calendario,
    invitados: "correos" in inv ? inv.correos : [],
    url: fila?.google_evento_url ?? null,
    error: fila?.google_error ?? null,
  };
}

/**
 * Para los cambios que tocan muchas reservas a la vez (cargar o borrar un
 * feriado): sincroniza solo las que tienen evento o lo piden. Devuelve un
 * aviso si alguna falló.
 */
export async function sincronizarVarias(ids: number[]): Promise<string | null> {
  if (ids.length === 0) return null;
  const conEvento = (await sql`
    SELECT id FROM asignaciones
     WHERE id IN (SELECT (x)::int FROM jsonb_array_elements_text(${JSON.stringify([...new Set(ids)])}::jsonb) AS x)
       AND (en_calendario OR google_evento_id IS NOT NULL)
  `) as { id: number }[];
  let fallas = 0;
  for (const { id } of conEvento) if (await sincronizar(id)) fallas++;
  return fallas > 0
    ? `Ojo: ${fallas} evento(s) del calendario de la facultad no se pudieron actualizar. Se pueden reintentar desde cada reserva.`
    : null;
}
