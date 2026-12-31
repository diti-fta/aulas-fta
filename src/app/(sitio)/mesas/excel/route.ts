import { usuarioActual } from "@/lib/auth";
import { puedeArea } from "@/lib/permisos";
import { listarAreas, listarMaterias, mesasDeTurno } from "@/lib/datos";
import { nombreCorto, slugCarrera } from "@/lib/clases";
import { COLUMNAS_MESAS, mesasAFilas, modeloDeMesas } from "@/lib/mesas";
import { listarTurnos } from "@/lib/turnos";
import { armarXlsx } from "@/lib/xlsx";

export const dynamic = "force-dynamic";

/**
 * El Excel de una carrera para un turno: las mesas cargadas o, si todavía no
 * hay ninguna (o con &modelo=1), el modelo con las materias del plan.
 */
export async function GET(pedido: Request) {
  const p = new URL(pedido.url).searchParams;
  const [usuario, turnos, areas] = await Promise.all([usuarioActual(), listarTurnos(), listarAreas()]);
  const turno = turnos.find((t) => String(t.id) === p.get("turno"));
  const area = areas.find((a) => String(a.id) === p.get("carrera") && a.tipo === "carrera");
  if (!turno || !area) return new Response("No existe ese turno o esa carrera.", { status: 404 });
  if (!puedeArea(usuario, area.id)) return new Response("Hay que ingresar con una cuenta a cargo de esa carrera.", { status: 403 });

  const mesas = p.get("modelo") === "1" ? [] : (await mesasDeTurno(turno.id, area.id)).filter((m) => m.estado === "activa");
  const filas = mesas.length
    ? mesasAFilas(mesas, turno, area.examen_minutos)
    : modeloDeMesas((await listarMaterias(true)).filter((m) => m.area_id === area.id), turno);

  const archivo = `mesas-${slugCarrera(area.nombre)}-${slugCarrera(turno.nombre)}${mesas.length ? "" : "-modelo"}.xlsx`;
  return new Response(new Uint8Array(armarXlsx(nombreCorto(area.nombre), COLUMNAS_MESAS, filas)), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${archivo}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
