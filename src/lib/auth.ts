import { cookies } from "next/headers";
import { sql } from "@/lib/db";
import { ensureSchema } from "@/lib/schema";

const COOKIE_NAME = "aulas_admin";
const MAX_AGE_SECONDS = 60 * 60 * 24 * 7; // una semana

const CLAVE_HASH = "admin_password_hash";
const CLAVE_SECRETO = "session_secret";

/** Recomendación de OWASP para PBKDF2-HMAC-SHA256. */
const ITERACIONES = 210_000;

/**
 * La contraseña vive en la base, no en una variable de entorno, así que se
 * puede cambiar desde el panel y toma efecto al instante, sin redesplegar.
 *
 * ADMIN_PASSWORD quedó solo como semilla: se usa para sembrar la primera
 * contraseña si la base todavía no tiene ninguna. Después de eso se ignora.
 */

/* ---------- utilidades ---------- */

function bytesAHex(bytes: ArrayBuffer): string {
  return Array.from(new Uint8Array(bytes))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function hexABytes(hex: string): Uint8Array {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

/** Comparación en tiempo constante, para no filtrar nada por el reloj. */
function iguales(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function derivar(password: string, salt: Uint8Array): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveBits"]
  );
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt: salt as BufferSource, iterations: ITERACIONES, hash: "SHA-256" },
    key,
    256
  );
  return bytesAHex(bits);
}

/** Formato guardado: pbkdf2$<iteraciones>$<salt hex>$<hash hex> */
async function hashear(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await derivar(password, salt);
  return `pbkdf2$${ITERACIONES}$${bytesAHex(salt.buffer)}$${hash}`;
}

async function verificar(password: string, guardado: string): Promise<boolean> {
  const [algoritmo, iteraciones, saltHex, hashHex] = guardado.split("$");
  if (algoritmo !== "pbkdf2" || !saltHex || !hashHex) return false;

  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveBits"]
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      salt: hexABytes(saltHex) as BufferSource,
      iterations: Number(iteraciones),
      hash: "SHA-256",
    },
    key,
    256
  );
  return iguales(bytesAHex(bits), hashHex);
}

/* ---------- configuración en la base ---------- */

async function leerConfig(key: string): Promise<string | null> {
  const filas = (await sql`
    SELECT value FROM app_config WHERE key = ${key}
  `) as { value: string }[];
  return filas[0]?.value ?? null;
}

async function guardarConfig(key: string, value: string): Promise<void> {
  await sql`
    INSERT INTO app_config (key, value) VALUES (${key}, ${value})
    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()
  `;
}

/**
 * El secreto con el que se firman las cookies. Se guarda en la base y se
 * consulta poco: cachearlo evita una consulta por cada pedido.
 *
 * Al cambiar la contraseña se rota, así que las sesiones abiertas en otros
 * dispositivos se caen. El caché hace que eso tarde a lo sumo un minuto en
 * propagarse a las instancias que ya estaban levantadas.
 */
const CACHE_MS = 60_000;
const cache = globalThis as typeof globalThis & {
  __secreto?: { valor: string; vence: number };
};

async function secretoDeFirma(): Promise<string> {
  const guardado = cache.__secreto;
  if (guardado && guardado.vence > Date.now()) return guardado.valor;

  let secreto = await leerConfig(CLAVE_SECRETO);
  if (!secreto) {
    secreto = bytesAHex(crypto.getRandomValues(new Uint8Array(32)).buffer);
    await guardarConfig(CLAVE_SECRETO, secreto);
  }

  cache.__secreto = { valor: secreto, vence: Date.now() + CACHE_MS };
  return secreto;
}

function olvidarSecreto() {
  cache.__secreto = undefined;
}

/* ---------- contraseña ---------- */

/**
 * Devuelve el hash guardado. Si la base todavía no tiene contraseña, la siembra
 * con ADMIN_PASSWORD para no dejar el panel afuera en el primer arranque.
 */
async function hashGuardado(): Promise<string | null> {
  const existente = await leerConfig(CLAVE_HASH);
  if (existente) return existente;

  const semilla = process.env.ADMIN_PASSWORD;
  if (!semilla) return null;

  const hash = await hashear(semilla);
  await guardarConfig(CLAVE_HASH, hash);
  return hash;
}

export async function checkPassword(candidata: string): Promise<boolean> {
  await ensureSchema();
  const hash = await hashGuardado();
  if (!hash) return false;
  return verificar(candidata, hash);
}

/**
 * Falso cuando no hay contraseña en la base ni ADMIN_PASSWORD para sembrarla.
 * Sirve para avisar que el panel está sin configurar en vez de contestar que
 * la contraseña es incorrecta, que manda a buscar el problema donde no está.
 */
export async function passwordConfigurada(): Promise<boolean> {
  await ensureSchema();
  return (await hashGuardado()) !== null;
}

/** Cambia la contraseña y rota el secreto, lo que cierra las demás sesiones. */
export async function changePassword(actual: string, nueva: string): Promise<boolean> {
  await ensureSchema();
  if (!(await checkPassword(actual))) return false;

  await guardarConfig(CLAVE_HASH, await hashear(nueva));
  await guardarConfig(
    CLAVE_SECRETO,
    bytesAHex(crypto.getRandomValues(new Uint8Array(32)).buffer)
  );
  olvidarSecreto();
  return true;
}

/* ---------- sesión ---------- */

async function firmar(payload: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(await secretoDeFirma()),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const firma = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(payload)
  );
  return bytesAHex(firma);
}

export async function createSessionCookie() {
  const vence = Date.now() + MAX_AGE_SECONDS * 1000;
  const payload = String(vence);

  (await cookies()).set(COOKIE_NAME, `${payload}.${await firmar(payload)}`, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: MAX_AGE_SECONDS,
  });
}

export async function destroySessionCookie() {
  (await cookies()).delete(COOKIE_NAME);
}

export async function isAdmin(): Promise<boolean> {
  const raw = (await cookies()).get(COOKIE_NAME)?.value;
  if (!raw) return false;

  const [payload, firma] = raw.split(".");
  if (!payload || !firma) return false;
  if (!(Number(payload) > Date.now())) return false;

  try {
    await ensureSchema();
    return iguales(firma, await firmar(payload));
  } catch {
    // Si la base no responde, no se puede validar nada: se niega el paso.
    return false;
  }
}

/**
 * Para usar al principio de cada acción que cambia algo. Las acciones de
 * servidor se pueden llamar desde afuera de la pantalla, así que esconder el
 * botón no alcanza: el control tiene que estar acá.
 */
export async function exigirAdmin(): Promise<void> {
  if (!(await isAdmin())) {
    throw new Error("Hay que ingresar con la contraseña de administración.");
  }
}
