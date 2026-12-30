import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { usuarioActual } from "@/lib/auth";
import { puedeCuentas } from "@/lib/permisos";
import { registrar } from "@/lib/registro";
import { canjearCodigo, conexion, correoDeQuienEntro, ErrorGoogle, origen } from "@/lib/google";
import { COOKIE_ESTADO_DOCENTE, recordarDocente } from "@/lib/propuestas";
import { hacerRespaldo } from "@/lib/respaldo";
import { conAviso } from "@/lib/formularios";

export const dynamic = "force-dynamic";

const PANTALLA = "/admin/google";

/** Vuelve un docente que solo mostró con qué cuenta entra, para responder su propuesta. */
async function volverADocente(p: URLSearchParams, base: string, token: string) {
  const ruta = `/propuesta/${token}`;
  const falla = (mensaje: string) => NextResponse.redirect(base + conAviso(ruta, mensaje, "error"));
  const codigo = p.get("code");
  if (!codigo) return falla("No se completó el ingreso con Google. Probá de nuevo.");
  try {
    await recordarDocente(await correoDeQuienEntro(codigo), base.startsWith("https"));
  } catch (error) {
    if (!(error instanceof ErrorGoogle)) console.error("Ingreso de un docente", error);
    return falla(error instanceof ErrorGoogle ? error.message : "No se pudo completar el ingreso con Google.");
  }
  return NextResponse.redirect(base + ruta);
}

/** Adonde vuelve Google después de sus pantallas: la de permisos y la de ingreso de docentes. */
export async function GET(req: NextRequest) {
  const base = await origen();
  const volver = (mensaje: string, tipo: "ok" | "error") =>
    NextResponse.redirect(base + conAviso(PANTALLA, mensaje, tipo));

  const jar = await cookies();
  const p = req.nextUrl.searchParams;
  const [estadoDocente, token] = jar.get(COOKIE_ESTADO_DOCENTE)?.value.split("|") ?? [];
  if (token && estadoDocente === p.get("state")) {
    jar.delete({ name: COOKIE_ESTADO_DOCENTE, path: "/api/google" });
    return volverADocente(p, base, token);
  }

  const esperado = jar.get("aulas_google_estado")?.value;
  jar.delete({ name: "aulas_google_estado", path: "/api/google" });

  const u = await usuarioActual();
  if (!u) return NextResponse.redirect(`${base}/ingresar?siguiente=${encodeURIComponent(PANTALLA)}`);
  if (!puedeCuentas(u) || u.debeCambiar) {
    return volver("Solo una cuenta de administración total puede conectar Google Calendar.", "error");
  }

  if (p.get("error")) {
    return volver(
      p.get("error") === "access_denied"
        ? "No se conectó: en la pantalla de Google se canceló o no se dio el permiso."
        : `Google no dio el permiso (${p.get("error")}).`,
      "error"
    );
  }
  const codigo = p.get("code");
  if (!codigo || !esperado || p.get("state") !== esperado) {
    return volver("No se conectó: el pedido venció o no salió de esta pantalla. Probá de nuevo.", "error");
  }

  try {
    await canjearCodigo(codigo);
  } catch (error) {
    if (!(error instanceof ErrorGoogle)) console.error("Conexión con Google", error);
    return volver(error instanceof ErrorGoogle ? error.message : "No se pudo completar la conexión con Google.", "error");
  }

  const c = await conexion();
  await registrar(u, {
    accion: "conectar",
    objeto: "google",
    detalle: `Conectó Google Calendar con la cuenta ${c.cuenta}.`,
  });
  // La primera copia se hace ya, así se ve que el permiso sirve.
  const copia = await hacerRespaldo({ forzar: true });
  const siguiente = c.calendarioId ? "" : " Ahora elegí el calendario de la facultad.";
  return copia === "hecha"
    ? volver(`Listo: quedó conectada la cuenta ${c.cuenta} y se guardó una copia de seguridad.${siguiente}`, "ok")
    : volver(`Quedó conectada la cuenta ${c.cuenta}, pero la copia de seguridad falló: el motivo está más abajo.${siguiente}`, "error");
}
