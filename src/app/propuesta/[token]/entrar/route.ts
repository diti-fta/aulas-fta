import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { credenciales, origen, redireccion } from "@/lib/google";
import { conAviso } from "@/lib/formularios";
import { COOKIE_ESTADO_DOCENTE, propuestaDelToken } from "@/lib/propuestas";

export const dynamic = "force-dynamic";

/**
 * El docente muestra quién es con su cuenta de la universidad. No pide ningún
 * permiso: solo el correo. Vuelve por /api/google/vuelta.
 */
export async function GET(_: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const base = await origen();
  const p = await propuestaDelToken(token);
  if (!p) return NextResponse.redirect(`${base}/propuesta/${encodeURIComponent(token)}`);
  const cred = credenciales();
  if (!cred) return NextResponse.redirect(base + conAviso(`/propuesta/${token}`, "El ingreso con Google no está disponible.", "error"));

  const estado = Buffer.from(crypto.getRandomValues(new Uint8Array(24))).toString("base64url");
  (await cookies()).set(COOKIE_ESTADO_DOCENTE, `${estado}|${token}`, {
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
    scope: "openid email",
    prompt: "select_account",
    login_hint: p.email,
    state: estado,
  }).toString();
  return NextResponse.redirect(url.toString());
}
