import { cache } from "react";
import { cookies } from "next/headers";
import { sql, transaccion } from "@/lib/db";
import { ensureSchema } from "@/lib/schema";
import { Aviso } from "@/lib/formularios";
import { registrar } from "@/lib/registro";
import type { Rol, Usuario } from "@/lib/permisos";

/**
 * Cuentas personales: cada persona entra con su correo y su contraseña.
 *
 * La cookie lleva «id.versión.vencimiento.firma». La firma (HMAC con un
 * secreto guardado en la base) impide fabricarla; la versión permite cerrar
 * todas las sesiones de una persona de golpe: cambiarle la contraseña o
 * desactivarla sube `version_sesion` y las cookies viejas dejan de valer.
 * Cada pedido vuelve a leer la cuenta, así que un cambio de rol o de áreas
 * rige al instante, sin cerrar la sesión.
 *
 * Antes había una sola contraseña compartida (`admin_password_hash` en
 * app_config, sembrada desde ADMIN_PASSWORD). Sirve una única vez más:
 * mientras no exista ninguna cuenta, quien entra con esa contraseña crea la
 * primera cuenta de administración total con su correo y ese mismo hash.
 * Desde ahí la contraseña compartida se borra y deja de servir.
 */

const COOKIE = "aulas_sesion";
/**
 * La sesión de quien entra desde el aula de E-ducativa, con la app embebida.
 * Va aparte porque un navegador no manda la común adentro de otro sitio. Es
 * «Partitioned»: existe solo dentro del aula y no abre la app en otro lado.
 */
const COOKIE_EMBEBIDA = "aulas_sesion_embebida";
const OPCIONES_EMBEBIDA = {
  httpOnly: true,
  secure: true,
  sameSite: "none",
  partitioned: true,
  path: "/",
} as const;
/** La cookie de la contraseña compartida: se borra al entrar y al salir. */
const COOKIE_VIEJA = "aulas_admin";
const MAX_AGE_SECONDS = 60 * 60 * 24 * 7; // una semana

const CLAVE_COMPARTIDA = "admin_password_hash";
const CLAVE_SECRETO = "session_secret";

/** Recomendación de OWASP para PBKDF2-HMAC-SHA256. */
const ITERACIONES = 210_000;

/** Tras tantos intentos fallidos seguidos, la cuenta queda frenada un rato. */
const MAX_INTENTOS = 5;
const MINUTOS_BLOQUEO = 15;

export const LARGO_MINIMO_CLAVE = 8;

const ERROR_GENERICO = "El correo o la contraseña no son correctos.";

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

async function derivar(password: string, salt: Uint8Array, iteraciones: number): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveBits"]
  );
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt: salt as BufferSource, iterations: iteraciones, hash: "SHA-256" },
    key,
    256
  );
  return bytesAHex(bits);
}

/** Formato guardado: pbkdf2$<iteraciones>$<salt hex>$<hash hex> */
export async function hashear(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await derivar(password, salt, ITERACIONES);
  return `pbkdf2$${ITERACIONES}$${bytesAHex(salt.buffer)}$${hash}`;
}

async function verificar(password: string, guardado: string): Promise<boolean> {
  const [algoritmo, iteraciones, saltHex, hashHex] = guardado.split("$");
  if (algoritmo !== "pbkdf2" || !saltHex || !hashHex) return false;
  return iguales(await derivar(password, hexABytes(saltHex), Number(iteraciones)), hashHex);
}

/**
 * Un hash cualquiera contra el cual comparar cuando el correo no existe, para
 * que la respuesta tarde lo mismo y no delate qué correos tienen cuenta.
 */
let relleno: Promise<string> | null = null;
function hashDeRelleno(): Promise<string> {
  relleno ??= hashear(bytesAHex(crypto.getRandomValues(new Uint8Array(16)).buffer));
  return relleno;
}

export function normalizarEmail(valor: unknown): string {
  return typeof valor === "string" ? valor.trim().toLowerCase() : "";
}

export function esEmail(valor: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(valor);
}

/**
 * Una contraseña provisoria fácil de dictar: 12 letras y números sin los que
 * se confunden (0/o, 1/l/i), en tres grupos. Unos 59 bits de azar.
 */
export function generarClaveProvisoria(): string {
  const alfabeto = "abcdefghjkmnpqrstuvwxyz23456789"; // 31 caracteres
  const salida: string[] = [];
  while (salida.length < 12) {
    for (const b of crypto.getRandomValues(new Uint8Array(24))) {
      // Se descartan los bytes de 248 para arriba: así cada carácter es igual de probable.
      if (b < 248 && salida.length < 12) salida.push(alfabeto[b % 31]);
    }
  }
  return `${salida.slice(0, 4).join("")}-${salida.slice(4, 8).join("")}-${salida.slice(8).join("")}`;
}

/** «ana.perez@…» → «Ana Perez». Solo para la primera cuenta; se corrige después. */
function nombreDesdeEmail(email: string): string {
  return email
    .split("@")[0]
    .split(/[._-]+/)
    .filter(Boolean)
    .map((p) => p[0].toUpperCase() + p.slice(1))
    .join(" ");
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
 * consulta poco: cachearlo evita una consulta por cada pedido. Ya no hace
 * falta rotarlo: las sesiones de cada persona se cierran con su versión.
 */
const CACHE_MS = 60_000;
const cacheGlobal = globalThis as typeof globalThis & {
  __secreto?: { valor: string; vence: number };
};

async function secretoDeFirma(): Promise<string> {
  const guardado = cacheGlobal.__secreto;
  if (guardado && guardado.vence > Date.now()) return guardado.valor;

  let secreto = await leerConfig(CLAVE_SECRETO);
  if (!secreto) {
    secreto = bytesAHex(crypto.getRandomValues(new Uint8Array(32)).buffer);
    await guardarConfig(CLAVE_SECRETO, secreto);
  }

  cacheGlobal.__secreto = { valor: secreto, vence: Date.now() + CACHE_MS };
  return secreto;
}

async function firmar(payload: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(await secretoDeFirma()),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const firma = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payload));
  return bytesAHex(firma);
}

/**
 * Un valor con su firma, para mandarlo afuera (un enlace, una cookie) y saber
 * al volver que lo hizo esta app. `uso` separa unos de otros: lo firmado para
 * una cosa no sirve para otra.
 */
export async function sellar(uso: string, valor: string): Promise<string> {
  return `${valor}.${(await firmar(`${uso}:${valor}`)).slice(0, 40)}`;
}

/** El valor, si la firma es buena. */
export async function abrirSello(uso: string, sellado: string | undefined): Promise<string | null> {
  const corte = sellado?.lastIndexOf(".") ?? -1;
  if (!sellado || corte < 1) return null;
  const valor = sellado.slice(0, corte);
  const bueno = await sellar(uso, valor);
  if (bueno.length !== sellado.length) return null;
  let distinto = 0;
  for (let i = 0; i < bueno.length; i++) distinto |= bueno.charCodeAt(i) ^ sellado.charCodeAt(i);
  return distinto === 0 ? valor : null;
}

/* ---------- primer ingreso ---------- */

export async function hayUsuarios(): Promise<boolean> {
  await ensureSchema();
  const filas = await sql`SELECT 1 FROM usuarios LIMIT 1`;
  return filas.length > 0;
}

/**
 * El hash de la contraseña compartida de antes. Si la base no tiene ninguno,
 * lo siembra con ADMIN_PASSWORD, para que una base nueva tenga por dónde
 * entrar la primera vez.
 */
async function hashCompartido(): Promise<string | null> {
  const existente = await leerConfig(CLAVE_COMPARTIDA);
  if (existente) return existente;

  const semilla = process.env.ADMIN_PASSWORD;
  if (!semilla) return null;

  const hash = await hashear(semilla);
  await guardarConfig(CLAVE_COMPARTIDA, hash);
  return hash;
}

/** Para el formulario de ingreso: si todavía falta crear la primera cuenta. */
export async function estadoPrimerIngreso(): Promise<"listo" | "pendiente" | "sin_configurar"> {
  if (await hayUsuarios()) return "listo";
  return (await hashCompartido()) ? "pendiente" : "sin_configurar";
}

async function primerIngreso(email: string, clave: string, embebida: boolean): Promise<{ error: string } | null> {
  const hash = await hashCompartido();
  if (!hash) {
    return { error: "Todavía no hay cuentas ni contraseña inicial (falta ADMIN_PASSWORD en el servidor)." };
  }
  if (!(await verificar(clave, hash))) return { error: ERROR_GENERICO };

  // El bloqueo evita que dos primeros ingresos simultáneos creen dos cuentas.
  const [, filas] = await transaccion([
    { text: "LOCK TABLE usuarios IN EXCLUSIVE MODE" },
    {
      text: `INSERT INTO usuarios (email, nombre, rol, clave_hash, ultimo_ingreso)
             SELECT $1, $2, 'total', $3, NOW()
              WHERE NOT EXISTS (SELECT 1 FROM usuarios)
             RETURNING id, version_sesion`,
      params: [email, nombreDesdeEmail(email), hash],
    },
  ]);
  const nuevo = filas[0] as { id: number; version_sesion: number } | undefined;
  if (!nuevo) return { error: "La primera cuenta ya se creó. Ingresá con tu correo y tu contraseña." };

  await sql`DELETE FROM app_config WHERE key = ${CLAVE_COMPARTIDA}`;
  await registrar(
    { id: nuevo.id, nombre: nombreDesdeEmail(email), email },
    {
      accion: "crear",
      objeto: "usuario",
      objetoId: nuevo.id,
      detalle:
        "Creó la primera cuenta de administración total con la contraseña compartida anterior, que desde ahora ya no sirve.",
    }
  );
  await crearCookie(nuevo.id, nuevo.version_sesion, embebida);
  return null;
}

/* ---------- sesión ---------- */

/** `embebida`: si no se aclara, sigue siendo del tipo de la que ya había. */
async function crearCookie(id: number, version: number, embebida?: boolean): Promise<void> {
  const vence = Date.now() + MAX_AGE_SECONDS * 1000;
  const payload = `${id}.${version}.${vence}`;
  const jar = await cookies();
  const valor = `${payload}.${await firmar(payload)}`;
  if (embebida ?? (!jar.has(COOKIE) && jar.has(COOKIE_EMBEBIDA))) {
    jar.set(COOKIE_EMBEBIDA, valor, { ...OPCIONES_EMBEBIDA, maxAge: MAX_AGE_SECONDS });
    return;
  }
  jar.set(COOKIE, valor, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: MAX_AGE_SECONDS,
  });
  jar.delete(COOKIE_VIEJA);
}

export async function cerrarSesion(): Promise<void> {
  const jar = await cookies();
  if (jar.has(COOKIE_EMBEBIDA)) {
    // Para borrarla hay que repetir los mismos atributos.
    jar.set(COOKIE_EMBEBIDA, "", { ...OPCIONES_EMBEBIDA, maxAge: 0 });
  }
  jar.delete(COOKIE);
  jar.delete(COOKIE_VIEJA);
}

/** Verifica correo y contraseña y, si están bien, deja la sesión iniciada. */
export async function iniciarSesion(
  emailCrudo: unknown,
  clave: string,
  embebida = false
): Promise<{ error: string } | null> {
  await ensureSchema();
  const email = normalizarEmail(emailCrudo);
  if (!email || !clave) return { error: "Escribí tu correo y tu contraseña." };
  if (!esEmail(email)) return { error: "El correo no parece válido." };

  if (!(await hayUsuarios())) return primerIngreso(email, clave, embebida);

  const [u] = (await sql`
    SELECT id, clave_hash, activo, version_sesion,
           COALESCE(bloqueado_hasta > NOW(), FALSE) AS bloqueado,
           CEIL(EXTRACT(EPOCH FROM (bloqueado_hasta - NOW())) / 60)::int AS minutos
      FROM usuarios WHERE email = ${email}
  `) as {
    id: number;
    clave_hash: string;
    activo: boolean;
    version_sesion: number;
    bloqueado: boolean;
    minutos: number | null;
  }[];

  if (!u || !u.activo) {
    await verificar(clave, await hashDeRelleno());
    return { error: ERROR_GENERICO };
  }
  if (u.bloqueado) {
    const n = Math.max(1, u.minutos ?? MINUTOS_BLOQUEO);
    return { error: `Hubo demasiados intentos fallidos con esta cuenta. Probá de nuevo en ${n} minuto${n === 1 ? "" : "s"}.` };
  }
  if (!(await verificar(clave, u.clave_hash))) {
    await sql`
      UPDATE usuarios
         SET intentos_fallidos = CASE WHEN intentos_fallidos + 1 >= ${MAX_INTENTOS}::int
                                      THEN 0 ELSE intentos_fallidos + 1 END,
             bloqueado_hasta = CASE WHEN intentos_fallidos + 1 >= ${MAX_INTENTOS}::int
                                    THEN NOW() + make_interval(mins => ${MINUTOS_BLOQUEO}::int)
                                    ELSE bloqueado_hasta END
       WHERE id = ${u.id}
    `;
    return { error: ERROR_GENERICO };
  }

  await sql`
    UPDATE usuarios SET intentos_fallidos = 0, bloqueado_hasta = NULL, ultimo_ingreso = NOW(),
           pidio_clave_at = NULL
     WHERE id = ${u.id}
  `;
  await crearCookie(u.id, u.version_sesion, embebida);
  return null;
}

type FilaSesion = {
  id: number;
  email: string;
  nombre: string;
  rol: Rol;
  debe_cambiar: boolean;
  activo: boolean;
  version_sesion: number;
  areas: unknown;
};

/**
 * La cuenta de quien hace el pedido, o null. Se calcula una vez por pedido
 * (cache de React), aunque la pidan el encabezado y la página.
 */
export const usuarioActual = cache(async (): Promise<Usuario | null> => {
  const jar = await cookies();
  const raw = (jar.get(COOKIE) ?? jar.get(COOKIE_EMBEBIDA))?.value;
  if (!raw) return null;

  const partes = raw.split(".");
  if (partes.length !== 4) return null;
  const [id, version, vence, firma] = partes;
  if (!/^\d+$/.test(id) || !/^\d+$/.test(version) || !(Number(vence) > Date.now())) return null;

  try {
    await ensureSchema();
    if (!iguales(firma, await firmar(`${id}.${version}.${vence}`))) return null;

    const [u] = (await sql`
      SELECT u.id, u.email, u.nombre, u.rol, u.debe_cambiar, u.activo, u.version_sesion,
             COALESCE((SELECT json_agg(ua.area_id ORDER BY ua.area_id)
                         FROM usuario_areas ua WHERE ua.usuario_id = u.id), '[]'::json) AS areas
        FROM usuarios u
       WHERE u.id = ${Number(id)}
    `) as FilaSesion[];
    if (!u || !u.activo || Number(u.version_sesion) !== Number(version)) return null;

    const areas = typeof u.areas === "string" ? JSON.parse(u.areas) : u.areas;
    return {
      id: u.id,
      email: u.email,
      nombre: u.nombre,
      rol: u.rol,
      areas: Array.isArray(areas) ? areas.map(Number) : [],
      debeCambiar: u.debe_cambiar,
    };
  } catch {
    // Si la base no responde, no se puede validar nada: se niega el paso.
    return null;
  }
});

/** Si hay alguien con la sesión iniciada, con el rol que sea. */
export async function isAdmin(): Promise<boolean> {
  return (await usuarioActual()) !== null;
}

/**
 * Para el principio de cada acción que cambia algo. Las acciones de servidor
 * se pueden llamar desde afuera de la pantalla, así que esconder el botón no
 * alcanza: el control tiene que estar acá.
 *
 * Con una contraseña provisoria solo se puede cambiar la contraseña.
 */
export async function exigirUsuario(opciones?: { aunqueSeaProvisoria?: boolean }): Promise<Usuario> {
  const u = await usuarioActual();
  if (!u) throw new Aviso("Tu sesión se cerró. Volvé a ingresar con tu correo y tu contraseña.");
  if (u.debeCambiar && !opciones?.aunqueSeaProvisoria) {
    throw new Aviso("Antes de guardar cambios reemplazá tu contraseña provisoria, en Administración → Mi cuenta.");
  }
  return u;
}

/** Corta la acción con un mensaje claro si la cuenta no tiene permiso. */
export function exigir(permitido: boolean, mensaje: string): void {
  if (!permitido) throw new Aviso(mensaje);
}

/* ---------- contraseñas ---------- */

/** La persona cambia la suya. Cierra sus otras sesiones y mantiene esta. */
export async function cambiarMiClave(u: Usuario, actual: string, nueva: string): Promise<boolean> {
  const [fila] = (await sql`SELECT clave_hash FROM usuarios WHERE id = ${u.id}`) as { clave_hash: string }[];
  if (!fila || !(await verificar(actual, fila.clave_hash))) return false;

  const [nuevo] = (await sql`
    UPDATE usuarios
       SET clave_hash = ${await hashear(nueva)}, debe_cambiar = FALSE,
           version_sesion = version_sesion + 1, updated_at = NOW()
     WHERE id = ${u.id}
    RETURNING version_sesion
  `) as { version_sesion: number }[];
  await crearCookie(u.id, nuevo.version_sesion);
  return true;
}
