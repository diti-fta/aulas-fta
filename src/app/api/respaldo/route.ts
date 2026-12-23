import { NextResponse } from "next/server";
import { hacerRespaldo } from "@/lib/respaldo";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * La llama cada noche la tarea programada de Vercel (`vercel.json`). Es
 * pública a propósito, para no depender de otro secreto: solo puede disparar
 * la copia del día, una vez, y no devuelve ningún dato.
 */
export async function GET() {
  const resultado = await hacerRespaldo();
  return NextResponse.json({ resultado }, { status: resultado === "error" ? 500 : 200 });
}
