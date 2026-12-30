"use server";

import { redirect } from "next/navigation";
import { transaccion } from "@/lib/db";
import { Aviso, conAviso, mensajeDeError, texto } from "@/lib/formularios";
import { cuantasMesas } from "@/lib/mesas";
import { registrar } from "@/lib/registro";
import {
  descripcionDeMesa,
  docenteQueEntro,
  faltaResponder,
  loQueSabe,
  mandarConstancia,
  pideGoogle,
  propuestaDelToken,
  verPropuesta,
  versionDe,
  type Respondida,
} from "@/lib/propuestas";

const MAX_MOTIVO = 1000;

/**
 * Guarda lo que respondió el docente: por cada mesa, `r-<id>` dice «acepta» o
 * «cambio», y `v-<id>`, el día y la hora que tenía a la vista. Con `todas`,
 * acepta las que le faltaban.
 */
export async function responder(fd: FormData): Promise<void> {
  const token = texto(fd, "token") ?? "";
  const ruta = `/propuesta/${encodeURIComponent(token)}`;
  let destino: string;
  try {
    const p = await propuestaDelToken(token);
    if (!p) throw new Aviso("Ese enlace no es válido.");
    const quien = await docenteQueEntro();
    if (pideGoogle(p) && quien !== p.email) throw new Aviso("Pasó un rato desde que entraste: volvé a entrar y respondé de nuevo.");
    const v = await verPropuesta(p);
    if (v.cerrada) throw new Aviso("El plazo para responder ya terminó. Escribile a la coordinación.");

    const todas = fd.get("todas") === "si";
    const respondidas: Respondida[] = [];
    for (const m of v.mesas) {
      const id = m.mesa.asignacion_id;
      const decision = todas ? (faltaResponder(m) ? "acepta" : null) : texto(fd, `r-${id}`);
      if (decision !== "acepta" && decision !== "cambio") continue;
      if (decision === "acepta" && m.estado === "aceptada") continue;
      if (fd.get(`v-${id}`) !== versionDe(m.mesa)) {
        throw new Aviso("Una de tus mesas cambió mientras respondías. No se guardó nada: revisala y respondé de nuevo.");
      }
      const motivo = decision === "cambio" ? texto(fd, `motivo-${id}`)?.slice(0, MAX_MOTIVO) ?? null : null;
      if (decision === "cambio" && !motivo) throw new Aviso("Para pedir un cambio hay que escribir el motivo. No se guardó nada.");
      respondidas.push({ mesa: m.mesa, acepta: decision === "acepta", motivo });
    }
    if (respondidas.length === 0) throw new Aviso("No marcaste ninguna respuesta.");

    await transaccion([
      ...respondidas.map((r) => ({
        text: `INSERT INTO propuesta_respuestas (propuesta_id, asignacion_id, mesa, fecha, hora_inicio, hora_fin, acepta, motivo, identidad)
               VALUES ($1::int, $2::int, $3, $4::date, $5::time, $6::time, $7::boolean, $8, $9)`,
        params: [
          p.id,
          r.mesa.asignacion_id,
          descripcionDeMesa(r.mesa),
          r.mesa.fecha,
          r.mesa.hora_inicio,
          r.mesa.hora_fin,
          r.acepta,
          r.motivo,
          pideGoogle(p) ? quien : null,
        ],
      })),
      {
        text: "UPDATE propuestas SET avisadas = COALESCE(avisadas, '{}'::jsonb) || $2::jsonb WHERE id = $1::int",
        params: [p.id, loQueSabe(respondidas.map((r) => r.mesa))],
      },
    ]);

    const aceptadas = respondidas.filter((r) => r.acepta).length;
    const cambios = respondidas.length - aceptadas;
    if (!p.prueba) {
      const hizo = [aceptadas && `aceptó ${cuantasMesas(aceptadas)}`, cambios && `pidió cambiar ${cuantasMesas(cambios)}`];
      await registrar(
        { id: null, nombre: p.nombre, email: p.email },
        {
          accion: "responder",
          objeto: "examen",
          objetoId: p.turno_id,
          areaId: p.area_id,
          detalle: `Respondió la propuesta de ${v.carrera} del turno «${v.turno}»: ${hizo.filter(Boolean).join(" y ")}.`,
        }
      );
    }
    const copia = await mandarConstancia(p, respondidas, v);
    const quedo = [aceptadas && `aceptaste ${cuantasMesas(aceptadas)}`, cambios && `pediste cambiar ${cuantasMesas(cambios)}`];
    destino = conAviso(
      ruta,
      `Listo, quedó registrado: ${quedo.filter(Boolean).join(" y ")}.${copia ? " Te mandamos la constancia por correo." : ""}`,
      "ok"
    );
  } catch (error) {
    destino = conAviso(ruta, mensajeDeError(error), "error");
  }
  redirect(destino);
}
