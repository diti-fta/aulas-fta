"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { sql } from "@/lib/db";
import { ensureSchema } from "@/lib/schema";
import { changePassword, createSessionCookie, exigirAdmin } from "@/lib/auth";
import { diaSemana, esFecha, fechaLarga, sumarDias } from "@/lib/fechas";
import { Aviso, conAviso, entero, mensajeDeError, rutaSegura, texto } from "@/lib/formularios";

async function ejecutar(fd: FormData, porDefecto: string, fn: () => Promise<string>): Promise<never> {
  const volver = rutaSegura(fd.get("volver"), porDefecto);
  let destino: string;
  try {
    await exigirAdmin();
    await ensureSchema();
    destino = conAviso(volver, await fn(), "ok");
    revalidatePath("/", "layout");
  } catch (error) {
    destino = conAviso(volver, mensajeDeError(error), "error");
  }
  redirect(destino);
}

const activo = (fd: FormData) => fd.get("activa") === "on";

/* ---------- aulas ---------- */

function leerAula(fd: FormData) {
  const nombre = texto(fd, "nombre");
  if (!nombre) throw new Aviso("Falta el nombre del aula.");
  const capacidad = entero(fd, "capacidad") ?? 0;
  if (capacidad < 0) throw new Aviso("La capacidad no puede ser negativa.");
  return { nombre, capacidad, equipamiento: texto(fd, "equipamiento"), orden: entero(fd, "orden") ?? 0 };
}

export async function crearAula(fd: FormData) {
  await ejecutar(fd, "/admin/aulas", async () => {
    const a = leerAula(fd);
    await sql`
      INSERT INTO aulas (nombre, capacidad, equipamiento, orden)
      VALUES (${a.nombre}, ${a.capacidad}, ${a.equipamiento},
              COALESCE(NULLIF(${a.orden}::int, 0), (SELECT COALESCE(MAX(orden), 0) + 1 FROM aulas)))
    `;
    return `Se agregó ${a.nombre}.`;
  });
}

export async function actualizarAula(fd: FormData) {
  await ejecutar(fd, "/admin/aulas", async () => {
    const id = entero(fd, "id");
    const a = leerAula(fd);
    await sql`
      UPDATE aulas
         SET nombre = ${a.nombre}, capacidad = ${a.capacidad}, equipamiento = ${a.equipamiento},
             orden = ${a.orden}, activa = ${activo(fd)}
       WHERE id = ${id}
    `;
    return `Se guardó ${a.nombre}.`;
  });
}

export async function eliminarAula(fd: FormData) {
  await ejecutar(fd, "/admin/aulas", async () => {
    const id = entero(fd, "id");
    const filas = (await sql`DELETE FROM aulas WHERE id = ${id} RETURNING nombre`) as { nombre: string }[];
    if (!filas[0]) throw new Aviso("Esa aula ya no existe.");
    return `Se eliminó ${filas[0].nombre}.`;
  });
}

/* ---------- áreas ---------- */

function leerArea(fd: FormData) {
  const nombre = texto(fd, "nombre");
  if (!nombre) throw new Aviso("Falta el nombre.");
  const tipo = fd.get("tipo") === "secretaria" ? "secretaria" : "carrera";
  const email = texto(fd, "email");
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Aviso("El correo no parece válido.");
  return { nombre, tipo, responsable: texto(fd, "responsable"), email };
}

export async function crearArea(fd: FormData) {
  await ejecutar(fd, "/admin/areas", async () => {
    const a = leerArea(fd);
    await sql`
      INSERT INTO areas (nombre, tipo, responsable, email)
      VALUES (${a.nombre}, ${a.tipo}, ${a.responsable}, ${a.email})
    `;
    return `Se agregó ${a.nombre}.`;
  });
}

export async function actualizarArea(fd: FormData) {
  await ejecutar(fd, "/admin/areas", async () => {
    const id = entero(fd, "id");
    const a = leerArea(fd);
    await sql`
      UPDATE areas
         SET nombre = ${a.nombre}, tipo = ${a.tipo}, responsable = ${a.responsable},
             email = ${a.email}, activa = ${activo(fd)}
       WHERE id = ${id}
    `;
    return `Se guardó ${a.nombre}.`;
  });
}

export async function eliminarArea(fd: FormData) {
  await ejecutar(fd, "/admin/areas", async () => {
    const id = entero(fd, "id");
    const filas = (await sql`DELETE FROM areas WHERE id = ${id} RETURNING nombre`) as { nombre: string }[];
    if (!filas[0]) throw new Aviso("Esa área ya no existe.");
    return `Se eliminó ${filas[0].nombre}.`;
  });
}

/* ---------- materias ---------- */

function leerAnio(fd: FormData): number | null {
  const anio = entero(fd, "anio");
  if (anio !== null && (anio < 1 || anio > 6)) throw new Aviso("El año tiene que ir de 1 a 6.");
  return anio;
}

/** Una o muchas: el campo admite una materia por renglón. */
export async function crearMaterias(fd: FormData) {
  await ejecutar(fd, "/admin/materias", async () => {
    const areaId = entero(fd, "area_id");
    if (!areaId) throw new Aviso("Elegí la carrera.");
    const anio = leerAnio(fd);
    const nombres = [
      ...new Set(
        String(fd.get("nombres") ?? "")
          .split(/\r?\n/)
          .map((n) => n.trim().replace(/\s+/g, " "))
          .filter(Boolean)
      ),
    ];
    if (nombres.length === 0) throw new Aviso("Escribí al menos una materia.");

    const filas = await sql`
      INSERT INTO materias (area_id, nombre, anio)
      SELECT ${areaId}::int, n, ${anio}::int
        FROM jsonb_array_elements_text(${JSON.stringify(nombres)}::jsonb) AS n
      ON CONFLICT (area_id, nombre) DO NOTHING
      RETURNING id
    `;
    const repetidas = nombres.length - filas.length;
    return repetidas > 0
      ? `Se agregaron ${filas.length} materia(s). ${repetidas} ya estaban cargadas.`
      : `Se agregaron ${filas.length} materia(s).`;
  });
}

export async function actualizarMateria(fd: FormData) {
  await ejecutar(fd, "/admin/materias", async () => {
    const id = entero(fd, "id");
    const nombre = texto(fd, "nombre");
    if (!nombre) throw new Aviso("Falta el nombre de la materia.");
    const areaId = entero(fd, "area_id");
    if (!areaId) throw new Aviso("Elegí la carrera.");
    await sql`
      UPDATE materias
         SET nombre = ${nombre}, area_id = ${areaId}, anio = ${leerAnio(fd)}, activa = ${activo(fd)}
       WHERE id = ${id}
    `;
    return `Se guardó ${nombre}.`;
  });
}

export async function eliminarMateria(fd: FormData) {
  await ejecutar(fd, "/admin/materias", async () => {
    const id = entero(fd, "id");
    const filas = (await sql`DELETE FROM materias WHERE id = ${id} RETURNING nombre`) as { nombre: string }[];
    if (!filas[0]) throw new Aviso("Esa materia ya no existe.");
    return `Se eliminó ${filas[0].nombre}.`;
  });
}

/* ---------- feriados ---------- */

/**
 * Carga un feriado o un rango (un receso, por ejemplo). Las clases que ya
 * estaban cargadas esos días se suspenden solas, con el feriado como motivo.
 */
export async function crearFeriados(fd: FormData) {
  await ejecutar(fd, "/admin/feriados", async () => {
    const desde = texto(fd, "desde");
    const hastaPedido = texto(fd, "hasta");
    const nombre = texto(fd, "nombre");
    const tipo = ["nacional", "local", "academico"].includes(String(fd.get("tipo")))
      ? String(fd.get("tipo"))
      : "nacional";
    if (!esFecha(desde)) throw new Aviso("Falta la fecha.");
    if (!nombre) throw new Aviso("Falta el nombre del feriado.");
    const hasta = esFecha(hastaPedido) ? hastaPedido : desde;
    if (hasta < desde) throw new Aviso("La fecha de fin es anterior a la de inicio.");
    if (hasta > sumarDias(desde, 62)) throw new Aviso("Un rango de feriados no puede pasar de dos meses.");

    const fechas: string[] = [];
    for (let f = desde; f <= hasta; f = sumarDias(f, 1)) {
      if (diaSemana(f) !== 7 || desde === hasta) fechas.push(f);
    }

    const nuevos = (await sql`
      INSERT INTO feriados (fecha, nombre, tipo)
      SELECT f::date, ${nombre}, ${tipo}
        FROM jsonb_array_elements_text(${JSON.stringify(fechas)}::jsonb) AS f
      ON CONFLICT (fecha) DO NOTHING
      RETURNING id
    `) as { id: number }[];

    const suspendidas = await sql`
      UPDATE ocurrencias o
         SET estado = 'cancelada', feriado_id = f.id,
             motivo = 'Feriado: ' || f.nombre, updated_at = NOW()
        FROM feriados f
       WHERE f.id IN (SELECT (x)::int FROM jsonb_array_elements_text(${JSON.stringify(nuevos.map((n) => n.id))}::jsonb) AS x)
         AND o.fecha = f.fecha
         AND o.estado = 'activa'
      RETURNING o.id
    `;

    const cuantos =
      fechas.length === 1 ? `el feriado del ${fechaLarga(desde, true)}` : `${nuevos.length} día(s) de feriado`;
    const repetidos = fechas.length - nuevos.length;
    return [
      `Se cargó ${cuantos}.`,
      repetidos > 0 ? `${repetidos} fecha(s) ya estaban cargadas.` : "",
      suspendidas.length > 0 ? `Se suspendieron ${suspendidas.length} clase(s) que caían en esos días.` : "",
    ]
      .filter(Boolean)
      .join(" ");
  });
}

/**
 * Borra un feriado y devuelve a la agenda las clases que se habían suspendido
 * por él, salvo que mientras tanto alguien haya ocupado el aula.
 */
export async function eliminarFeriado(fd: FormData) {
  await ejecutar(fd, "/admin/feriados", async () => {
    const id = entero(fd, "id");
    const reactivadas = await sql`
      UPDATE ocurrencias o
         SET estado = 'activa', motivo = NULL, feriado_id = NULL, updated_at = NOW()
       WHERE o.feriado_id = ${id}
         AND NOT EXISTS (
           SELECT 1 FROM ocurrencias x
            WHERE x.aula_id = o.aula_id AND x.fecha = o.fecha AND x.estado = 'activa'
              AND x.hora_inicio < o.hora_fin AND x.hora_fin > o.hora_inicio
         )
      RETURNING o.id
    `;
    const borrado = (await sql`
      DELETE FROM feriados WHERE id = ${id} RETURNING to_char(fecha, 'YYYY-MM-DD') AS fecha
    `) as { fecha: string }[];
    if (!borrado[0]) throw new Aviso("Ese feriado ya no existe.");
    return reactivadas.length > 0
      ? `Se borró el feriado del ${fechaLarga(borrado[0].fecha)} y volvieron ${reactivadas.length} clase(s) a la agenda.`
      : `Se borró el feriado del ${fechaLarga(borrado[0].fecha)}.`;
  });
}

/* ---------- contraseña ---------- */

export async function cambiarClave(fd: FormData) {
  await ejecutar(fd, "/admin/clave", async () => {
    const actual = String(fd.get("actual") ?? "");
    const nueva = String(fd.get("nueva") ?? "");
    const repetida = String(fd.get("repetida") ?? "");
    if (nueva.length < 8) throw new Aviso("La contraseña nueva tiene que tener al menos 8 caracteres.");
    if (nueva !== repetida) throw new Aviso("Las dos contraseñas nuevas no coinciden.");
    if (!(await changePassword(actual, nueva))) throw new Aviso("La contraseña actual no es correcta.");
    // Cambiar la contraseña rota el secreto de las sesiones: se vuelve a
    // firmar la de esta persona para que no la saque a ella también.
    await createSessionCookie();
    return "Se cambió la contraseña. Las sesiones abiertas en otros dispositivos se cerraron.";
  });
}
