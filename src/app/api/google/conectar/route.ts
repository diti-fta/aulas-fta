import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { usuarioActual } from "@/lib/auth";
import { puedeCuentas } from "@/lib/permisos";
import { ALCANCES, ALCANCE_CORREO, credenciales, origen, redireccion } from "@/lib/google";
import { conAviso } from "@/lib/formularios";

export const dynamic = "force-dynamic";

const PANTALLA = "/admin/google";

/**
 * Manda a la pantalla de permisos de Google. Solo una cuenta de
 * administración total. El «state» al azar viaja en una cookie y vuelve con
 * Google: así nadie puede colar el permiso de otra cuenta desde afuera.
 */
export async function GET() {
  const base = await origen();
  const u = await usuarioActual();
  if (!u) return NextResponse.redirect(`${base}/ingresar?siguiente=${encodeURIComponent(PANTALLA)}`);
  if (!puedeCuentas(u) || u.debeCambiar) {
    return NextResponse.redirect(base + conAviso(PANTALLA, "Solo una cuenta de administración total puede conectar Google Calendar.", "error"));
  }
  const cred = credenciales();
  if (!cred) {
    return NextResponse.redirect(base + conAviso(PANTALLA, "Faltan GOOGLE_CLIENT_ID y GOOGLE_CLIENT_SECRET en el servidor.", "error"));
  }

  const estado = Buffer.from(crypto.getRandomValues(new Uint8Array(24))).toString("base64url");
  (await cookies()).set("aulas_google_estado", estado, {
    httpOnly: true,
    sameSite: "lax",
    secure: base.startsWith("https"),
    path: "/api/google",
    maxAge: 600,
  });

  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.search = new URLSearchParams({
    client_id: cred.id,
    redirect_uri: await redireccion(),
    response_type: "code",
    scope: [...ALCANCES, ALCANCE_CORREO].join(" "),
    access_type: "offline",
    // Siempre pide el permiso de nuevo: es la única forma de que Google
    // vuelva a entregar el refresh token si ya se había conectado antes.
    prompt: "consent select_account",
    include_granted_scopes: "false",
    state: estado,
  }).toString();
  return NextResponse.redirect(url.toString());
}
