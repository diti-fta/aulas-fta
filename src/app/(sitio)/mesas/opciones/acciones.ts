"use server";

import { exigir } from "@/lib/auth";
import { transaccion } from "@/lib/db";
import { titulo, type Ocurrencia } from "@/lib/datos";
import { conAtencion, ejecutar, type Salida } from "@/lib/ejecutar";
import { aHora, fechaLarga, minutos } from "@/lib/fechas";
import { Aviso, entero, texto } from "@/lib/formularios";
import { sincronizarVarias } from "@/lib/google";
import { nombreDeMesa } from "@/lib/mesas";
import { estadoDe, horarioOfrecido, mesaPorAsignacion, opcionesDeMesa } from "@/lib/opciones";
import { puedeArea, type Usuario } from "@/lib/permisos";
import { registrar } from "@/lib/registro";

/**
 * Aplicar una de las opciones de una mesa. Se vuelven a buscar en el momento:
 * solo se guarda lo que sigue estando entre las que se ofrecen.
 */
async function leerOpciones(fd: FormData, u: Usuario) {
  const mesa = await mesaPorAsignacion(entero(fd, "mesa"));
  if (!mesa) throw new Aviso("Esa mesa ya no existe.");
  exigir(puedeArea(u, mesa.area_id), `Esta mesa es de ${mesa.area}, que no está entre tus carreras.`);
  const o = await opcionesDeMesa(mesa, { solo: fd.get("solo") === "1", sale: texto(fd, "sale") });
  if ("problema" in o) throw new Aviso(o.problema);
  if (texto(fd, "estado") !== estadoDe(o.tanda)) {
    throw new Aviso("La mesa cambió mientras elegías. Fijate cómo quedó y elegí de nuevo.");
  }
  return o;
}

/** «Bebidas (com. A)» y las otras 2 mesas que se toman junto con ella. */
function cuales(mesas: Ocurrencia[]): string {
  const mas = mesas.length - 1;
  const otras = mas === 1 ? "la otra mesa que se toma" : `las otras ${mas} mesas que se toman`;
  return `«${nombreDeMesa(mesas[0])}»${mas > 0 ? ` y ${otras} junto con ella` : ""}`;
}

/** En la ficha de la mesa se ve cómo quedó y se puede informar el cambio. */
function enLaFicha(mesa: Ocurrencia, mensaje: string, calendario: string | null): Salida {
  const salida = conAtencion(mensaje, calendario);
  return { ...(typeof salida === "string" ? { mensaje: salida } : salida), destino: `/asignaciones/${mesa.asignacion_id}` };
}

const anotar = (u: Usuario, m: Ocurrencia, cambios: string) =>
  registrar(u, {
    accion: "modificar",
    objeto: "asignacion",
    objetoId: m.asignacion_id,
    areaId: m.area_id,
    detalle: `Modificó «${titulo(m)}»${m.comision ? ` (com. ${m.comision})` : ""}: ${cambios}.`,
  });

export async function cambiarHorario(fd: FormData): Promise<void> {
  await ejecutar(fd, "/mesas", async (u) => {
    const o = await leerOpciones(fd, u);
    const h = horarioOfrecido(o, texto(fd, "fecha") ?? "", texto(fd, "hora") ?? "", entero(fd, "aula_id"));
    if (!h) throw new Aviso("Ese horario ya no está libre. Elegí otro.");

    // Cada mesa sigue durando lo que duraba.
    const finDe = (m: Ocurrencia) => aHora(minutos(h.hora) + minutos(m.hora_fin) - minutos(m.hora_inicio));
    const params = [
      JSON.stringify(o.tanda.map((m) => ({ id: m.asignacion_id, ocurrencia_id: m.id, fin: finDe(m) }))),
      h.fecha, h.hora, h.aula.id,
    ];
    await transaccion([
      {
        text: `UPDATE asignaciones a
                  SET fecha_inicio = $2::date, fecha_fin = $2::date, hora_inicio = $3::time, hora_fin = n.fin,
                      aula_id = $4::int, updated_at = NOW()
                 FROM jsonb_to_recordset($1::jsonb) AS n(id int, fin time)
                WHERE a.id = n.id`,
        params,
      },
      {
        text: `UPDATE ocurrencias o
                  SET fecha = $2::date, hora_inicio = $3::time, hora_fin = n.fin, aula_id = $4::int,
                      modificada = FALSE, updated_at = NOW()
                 FROM jsonb_to_recordset($1::jsonb) AS n(ocurrencia_id int, fin time)
                WHERE o.id = n.ocurrencia_id`,
        params,
      },
    ]);

    for (const m of o.tanda) {
      const cambios = [
        m.fecha !== h.fecha && `fecha: ${fechaLarga(m.fecha, true)} → ${fechaLarga(h.fecha, true)}`,
        m.aula_id !== h.aula.id && `aula: ${m.aula} → ${h.aula.nombre}`,
        m.hora_inicio !== h.hora && `horario: ${m.hora_inicio}–${m.hora_fin} → ${h.hora}–${finDe(m)}`,
      ];
      await anotar(u, m, cambios.filter(Boolean).join("; "));
    }
    const varias = o.tanda.length > 1;
    const mismoMomento = h.fecha === o.mesa.fecha && h.hora === o.mesa.hora_inicio;
    return enLaFicha(
      o.mesa,
      mismoMomento
        ? `Listo: ${cuales(o.tanda)} ${varias ? "se toman" : "se toma"} en ${h.aula.nombre}, el mismo día y a la misma hora.`
        : `Listo: ${cuales(o.tanda)} ${varias ? "pasan" : "pasa"} al ${fechaLarga(h.fecha)} a las ${h.hora}, en ${h.aula.nombre}.`,
      await sincronizarVarias(o.tanda.map((m) => m.asignacion_id))
    );
  });
}

export async function cambiarVocal(fd: FormData): Promise<void> {
  await ejecutar(fd, "/mesas", async (u) => {
    const o = await leerOpciones(fd, u);
    const entra = o.posibles.find((p) => p.clave === texto(fd, "entra"));
    if (!entra) throw new Aviso("Ese docente ya no está libre a esa hora. Elegí otro.");

    const nuevos = o.afectadas.map((m) => ({ id: m.asignacion_id, acompanantes: o.conElCambio(m, entra.escrito) }));
    await transaccion([
      {
        text: `UPDATE asignaciones a SET acompanantes = n.acompanantes, updated_at = NOW()
                 FROM jsonb_to_recordset($1::jsonb) AS n(id int, acompanantes text)
                WHERE a.id = n.id`,
        params: [JSON.stringify(nuevos)],
      },
    ]);
    for (const [i, m] of o.afectadas.entries()) {
      await anotar(u, m, `acompañantes: ${m.acompanantes ?? "—"} → ${nuevos[i].acompanantes}`);
    }
    return enLaFicha(
      o.afectadas[0],
      `Listo: ${entra.nombre} es vocal en ${cuales(o.afectadas)}${o.sale ? `, en lugar de ${o.sale.nombre}` : ""}.`,
      await sincronizarVarias(o.afectadas.map((m) => m.asignacion_id))
    );
  });
}
