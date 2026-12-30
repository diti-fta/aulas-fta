import { usuarioActual } from "@/lib/auth";
import { nombreCorto, slugCarrera } from "@/lib/clases";
import { estadoCorreo } from "@/lib/correo";
import { listarAreas } from "@/lib/datos";
import { nombreDeMesa } from "@/lib/mesas";
import { puedeArea, puedeCuentas } from "@/lib/permisos";
import { verConvocatoria, versionDe } from "@/lib/propuestas";
import { momentoLegible } from "@/lib/registro";
import { listarTurnos } from "@/lib/turnos";
import { armarXlsx, type Celda, type Columna } from "@/lib/xlsx";

export const dynamic = "force-dynamic";

const COLUMNAS: Columna[] = [
  { titulo: "Docente", ancho: 32 },
  { titulo: "Correo", ancho: 34 },
  { titulo: "Mesa", ancho: 60 },
  { titulo: "Fecha", ancho: 12, tipo: "fecha" },
  { titulo: "Desde", ancho: 9, tipo: "hora" },
  { titulo: "Hasta", ancho: 9, tipo: "hora" },
  { titulo: "Respuesta", ancho: 18 },
  { titulo: "Motivo", ancho: 50 },
  { titulo: "Respondió el", ancho: 18 },
  { titulo: "Entró con", ancho: 34 },
  { titulo: "Contestó la coordinación", ancho: 50 },
  { titulo: "Quién contestó", ancho: 34 },
  { titulo: "Vigente", ancho: 10 },
];

/** La constancia: todas las respuestas, también las que ya no valen, y las mesas sin respuesta. */
export async function GET(pedido: Request) {
  const p = new URL(pedido.url).searchParams;
  const [usuario, turnos, areas, correo] = await Promise.all([usuarioActual(), listarTurnos(), listarAreas(), estadoCorreo()]);
  const turno = turnos.find((t) => String(t.id) === p.get("turno"));
  const area = areas.find((a) => String(a.id) === p.get("carrera") && a.tipo === "carrera");
  if (!turno || !area) return new Response("No existe ese turno o esa carrera.", { status: 404 });
  if (!puedeArea(usuario, area.id) || !(correo.habilitado || puedeCuentas(usuario))) {
    return new Response("Hay que ingresar con una cuenta a cargo de esa carrera.", { status: 403 });
  }

  const c = await verConvocatoria(turno.id, area.id);
  const filas: Celda[][] = [];
  for (const propuesta of c.propuestas.filter((x) => !x.prueba)) {
    const mesas = c.citados.find((x) => x.propuesta?.id === propuesta.id)?.mesas ?? [];
    for (const r of c.respuestas.filter((x) => x.propuesta_id === propuesta.id)) {
      const mesa = mesas.find((m) => m.mesa.asignacion_id === r.asignacion_id);
      const vigente = mesa?.respuesta?.id === r.id && versionDe(mesa.mesa) === versionDe(r);
      filas.push([
        propuesta.nombre, propuesta.email, r.mesa, r.fecha, r.hora_inicio, r.hora_fin,
        r.acepta ? "Aceptó" : "Pidió un cambio", r.motivo, momentoLegible(r.momento_ms),
        r.identidad ?? "Solo con el enlace", r.resolucion, r.resuelto_por, vigente ? "Sí" : "No",
      ]);
    }
    for (const m of mesas.filter((x) => !x.respuesta)) {
      filas.push([
        propuesta.nombre, propuesta.email, nombreDeMesa(m.mesa), m.mesa.fecha, m.mesa.hora_inicio, m.mesa.hora_fin,
        "Sin respuesta", null, null, null, null, null, null,
      ]);
    }
  }

  const archivo = `respuestas-docentes-${slugCarrera(area.nombre)}-${slugCarrera(turno.nombre)}.xlsx`;
  return new Response(new Uint8Array(armarXlsx(nombreCorto(area.nombre), COLUMNAS, filas)), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${archivo}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
