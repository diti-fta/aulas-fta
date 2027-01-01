"use server";

import { avisarCambio, avisarSiFallo } from "@/lib/cache";
import { redirect } from "next/navigation";
import { codigoError, sql, transaccion } from "@/lib/db";
import { ensureSchema } from "@/lib/schema";
import {
  LARGO_MINIMO_CLAVE,
  cambiarMiClave,
  esEmail,
  exigir,
  exigirUsuario,
  generarClaveProvisoria,
  hashear,
  normalizarEmail,
} from "@/lib/auth";
import {
  ROLES,
  nombreDeRol,
  puedeArea,
  puedeAulasYFeriados,
  puedeCuentas,
  type Rol,
  type Usuario,
} from "@/lib/permisos";
import { registrar } from "@/lib/registro";
import { diaSemana, esFecha, fechaLarga, sumarDias } from "@/lib/fechas";
import { Aviso, conAviso, entero, mensajeDeError, rutaSegura, texto } from "@/lib/formularios";
import { CONTACTO_CORREO, CONTACTO_NOMBRE } from "@/lib/contacto";
import { ErrorGoogle, conexion, desconectar, elegirCalendario, sincronizarVarias } from "@/lib/google";
import { estadoRespaldo, hacerRespaldo } from "@/lib/respaldo";

async function ejecutar(
  fd: FormData,
  porDefecto: string,
  fn: (u: Usuario) => Promise<string>,
  opciones?: { aunqueSeaProvisoria?: boolean }
): Promise<never> {
  const volver = rutaSegura(fd.get("volver"), porDefecto);
  let destino: string;
  try {
    const u = await exigirUsuario(opciones);
    await ensureSchema();
    destino = conAviso(volver, await fn(u), "ok");
    avisarCambio();
  } catch (error) {
    avisarSiFallo(error);
    destino = conAviso(volver, mensajeDeError(error), "error");
  }
  redirect(destino);
}

const activo = (fd: FormData) => fd.get("activa") === "on";

const SIN_PERMISO_AULAS = `Tu cuenta no puede cambiar aulas ni feriados. Si hace falta un cambio, escribile a ${CONTACTO_NOMBRE} (${CONTACTO_CORREO}).`;
const SIN_PERMISO_CUENTAS = "Las cuentas y la lista de carreras y áreas solo las maneja la administración total.";

/** «nombre: A → B» por cada dato que cambió. */
function diferencias(pares: [string, unknown, unknown][]): string[] {
  const mostrar = (v: unknown) =>
    v === null || v === undefined || v === "" ? "—" : typeof v === "boolean" ? (v ? "sí" : "no") : String(v);
  return pares
    .filter(([, antes, despues]) => mostrar(antes) !== mostrar(despues))
    .map(([nombre, antes, despues]) => `${nombre}: ${mostrar(antes)} → ${mostrar(despues)}`);
}

function frase(accion: string, cosa: string, cambios: string[]): string {
  return cambios.length > 0 ? `${accion} ${cosa}: ${cambios.join("; ")}.` : `Guardó ${cosa} sin cambios.`;
}

/* ---------- aulas ---------- */

function leerAula(fd: FormData) {
  const nombre = texto(fd, "nombre");
  if (!nombre) throw new Aviso("Falta el nombre del aula.");
  const capacidad = entero(fd, "capacidad") ?? 0;
  if (capacidad < 0) throw new Aviso("La capacidad no puede ser negativa.");
  return { nombre, capacidad, equipamiento: texto(fd, "equipamiento"), orden: entero(fd, "orden") ?? 0 };
}

export async function crearAula(fd: FormData) {
  await ejecutar(fd, "/admin/aulas", async (u) => {
    exigir(puedeAulasYFeriados(u), SIN_PERMISO_AULAS);
    const a = leerAula(fd);
    const [nueva] = (await sql`
      INSERT INTO aulas (nombre, capacidad, equipamiento, orden)
      VALUES (${a.nombre}, ${a.capacidad}, ${a.equipamiento},
              COALESCE(NULLIF(${a.orden}::int, 0), (SELECT COALESCE(MAX(orden), 0) + 1 FROM aulas)))
      RETURNING id
    `) as { id: number }[];
    await registrar(u, {
      accion: "crear",
      objeto: "aula",
      objetoId: nueva.id,
      detalle: `Agregó el aula ${a.nombre} (capacidad ${a.capacidad || "sin dato"}).`,
    });
    return `Se agregó ${a.nombre}.`;
  });
}

export async function actualizarAula(fd: FormData) {
  await ejecutar(fd, "/admin/aulas", async (u) => {
    exigir(puedeAulasYFeriados(u), SIN_PERMISO_AULAS);
    const id = entero(fd, "id");
    const a = leerAula(fd);
    const [antes] = (await sql`
      SELECT nombre, capacidad, equipamiento, orden, activa FROM aulas WHERE id = ${id}
    `) as { nombre: string; capacidad: number; equipamiento: string | null; orden: number; activa: boolean }[];
    if (!antes) throw new Aviso("Esa aula ya no existe.");
    await sql`
      UPDATE aulas
         SET nombre = ${a.nombre}, capacidad = ${a.capacidad}, equipamiento = ${a.equipamiento},
             orden = ${a.orden}, activa = ${activo(fd)}
       WHERE id = ${id}
    `;
    await registrar(u, {
      accion: "modificar",
      objeto: "aula",
      objetoId: id,
      detalle: frase(
        "Modificó",
        `el aula ${antes.nombre}`,
        diferencias([
          ["nombre", antes.nombre, a.nombre],
          ["capacidad", antes.capacidad, a.capacidad],
          ["equipamiento", antes.equipamiento, a.equipamiento],
          ["orden", antes.orden, a.orden],
          ["activa", antes.activa, activo(fd)],
        ])
      ),
    });
    return `Se guardó ${a.nombre}.`;
  });
}

export async function eliminarAula(fd: FormData) {
  await ejecutar(fd, "/admin/aulas", async (u) => {
    exigir(puedeAulasYFeriados(u), SIN_PERMISO_AULAS);
    const id = entero(fd, "id");
    const filas = (await sql`DELETE FROM aulas WHERE id = ${id} RETURNING nombre`) as { nombre: string }[];
    if (!filas[0]) throw new Aviso("Esa aula ya no existe.");
    await registrar(u, { accion: "eliminar", objeto: "aula", objetoId: id, detalle: `Eliminó el aula ${filas[0].nombre}.` });
    return `Se eliminó ${filas[0].nombre}.`;
  });
}

/* ---------- áreas ---------- */

/** Lo que se puede elegir como duración habitual de los exámenes de una carrera. */
const DURACIONES_EXAMEN = [30, 45, 60, 90, 120];

function leerArea(fd: FormData) {
  const nombre = texto(fd, "nombre");
  if (!nombre) throw new Aviso("Falta el nombre.");
  const tipo = fd.get("tipo") === "secretaria" ? "secretaria" : "carrera";
  const email = texto(fd, "email");
  if (email && !esEmail(email)) throw new Aviso("El correo no parece válido.");
  return { nombre, tipo, responsable: texto(fd, "responsable"), email };
}

export async function crearArea(fd: FormData) {
  await ejecutar(fd, "/admin/areas", async (u) => {
    exigir(puedeCuentas(u), SIN_PERMISO_CUENTAS);
    const a = leerArea(fd);
    const [nueva] = (await sql`
      INSERT INTO areas (nombre, tipo, responsable, email)
      VALUES (${a.nombre}, ${a.tipo}, ${a.responsable}, ${a.email})
      RETURNING id
    `) as { id: number }[];
    await registrar(u, {
      accion: "crear",
      objeto: "area",
      objetoId: nueva.id,
      areaId: nueva.id,
      detalle: `Agregó ${a.tipo === "carrera" ? "la carrera" : "el área"} ${a.nombre}.`,
    });
    return `Se agregó ${a.nombre}.`;
  });
}

export async function actualizarArea(fd: FormData) {
  await ejecutar(fd, "/admin/areas", async (u) => {
    exigir(puedeCuentas(u), SIN_PERMISO_CUENTAS);
    const id = entero(fd, "id");
    const a = leerArea(fd);
    const [antes] = (await sql`
      SELECT nombre, tipo, responsable, email, activa, examen_minutos, vocales FROM areas WHERE id = ${id}
    `) as {
      nombre: string; tipo: string; responsable: string | null; email: string | null; activa: boolean; examen_minutos: number;
      vocales: number;
    }[];
    if (!antes) throw new Aviso("Esa área ya no existe.");
    // Las secretarías no muestran ni la duración ni los vocales: quedan como estaban.
    const duracion = entero(fd, "examen_minutos") ?? antes.examen_minutos;
    if (duracion !== antes.examen_minutos && !DURACIONES_EXAMEN.includes(duracion)) {
      throw new Aviso("Elegí cuánto duran los exámenes de la carrera.");
    }
    const vocales = entero(fd, "vocales") ?? antes.vocales;
    if (vocales < 1 || vocales > 3) throw new Aviso("Elegí cuántos vocales lleva cada mesa: de uno a tres.");
    await sql`
      UPDATE areas
         SET nombre = ${a.nombre}, tipo = ${a.tipo}, responsable = ${a.responsable},
             email = ${a.email}, activa = ${activo(fd)}, examen_minutos = ${duracion},
             vocales = ${vocales}
       WHERE id = ${id}
    `;
    await registrar(u, {
      accion: "modificar",
      objeto: "area",
      objetoId: id,
      areaId: id,
      detalle: frase(
        "Modificó",
        antes.nombre,
        diferencias([
          ["nombre", antes.nombre, a.nombre],
          ["tipo", antes.tipo, a.tipo],
          ["responsable", antes.responsable, a.responsable],
          ["correo", antes.email, a.email],
          ["activa", antes.activa, activo(fd)],
          ["duración de los exámenes", `${antes.examen_minutos} min`, `${duracion} min`],
          ["vocales por mesa", String(antes.vocales), String(vocales)],
        ])
      ),
    });
    return `Se guardó ${a.nombre}.`;
  });
}

export async function eliminarArea(fd: FormData) {
  await ejecutar(fd, "/admin/areas", async (u) => {
    exigir(puedeCuentas(u), SIN_PERMISO_CUENTAS);
    const id = entero(fd, "id");
    const filas = (await sql`DELETE FROM areas WHERE id = ${id} RETURNING nombre`) as { nombre: string }[];
    if (!filas[0]) throw new Aviso("Esa área ya no existe.");
    await registrar(u, { accion: "eliminar", objeto: "area", objetoId: id, areaId: id, detalle: `Eliminó ${filas[0].nombre}.` });
    return `Se eliminó ${filas[0].nombre}.`;
  });
}

/* ---------- materias ---------- */

function leerAnio(fd: FormData): number | null {
  const anio = entero(fd, "anio");
  if (anio !== null && (anio < 1 || anio > 6)) throw new Aviso("El año tiene que ir de 1 a 6.");
  return anio;
}

/** El nombre de la carrera o área, si existe y la cuenta puede manejar sus materias. */
async function areaPermitida(u: Usuario, areaId: number | null): Promise<string> {
  if (!areaId) throw new Aviso("Elegí la carrera.");
  const [area] = (await sql`SELECT nombre FROM areas WHERE id = ${areaId}`) as { nombre: string }[];
  if (!area) throw new Aviso("Esa carrera o área no existe.");
  exigir(
    puedeArea(u, areaId),
    `Las materias de ${area.nombre} las maneja quien tiene esa carrera o área a cargo.`
  );
  return area.nombre;
}

/** Una o muchas: el campo admite una materia por renglón. */
export async function crearMaterias(fd: FormData) {
  await ejecutar(fd, "/admin/materias", async (u) => {
    const areaId = entero(fd, "area_id");
    const area = await areaPermitida(u, areaId);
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

    const filas = (await sql`
      INSERT INTO materias (area_id, nombre, anio)
      SELECT ${areaId}::int, n, ${anio}::int
        FROM jsonb_array_elements_text(${JSON.stringify(nombres)}::jsonb) AS n
      ON CONFLICT (area_id, nombre) DO NOTHING
      RETURNING id, nombre
    `) as { id: number; nombre: string }[];
    if (filas.length > 0) {
      const lista = filas.slice(0, 10).map((f) => `«${f.nombre}»`).join(", ");
      await registrar(u, {
        accion: "crear",
        objeto: "materia",
        objetoId: filas.length === 1 ? filas[0].id : null,
        areaId,
        detalle: `Agregó ${filas.length} materia(s) a ${area}${anio ? ` (${anio}.º año)` : ""}: ${lista}${filas.length > 10 ? "…" : ""}.`,
      });
    }
    const repetidas = nombres.length - filas.length;
    return repetidas > 0
      ? `Se agregaron ${filas.length} materia(s). ${repetidas} ya estaban cargadas.`
      : `Se agregaron ${filas.length} materia(s).`;
  });
}

type FilaMateria = { area_id: number; area: string; nombre: string; anio: number | null; activa: boolean };

async function materiaPermitida(u: Usuario, id: number | null): Promise<FilaMateria> {
  const [m] = (await sql`
    SELECT m.area_id, ar.nombre AS area, m.nombre, m.anio, m.activa
      FROM materias m JOIN areas ar ON ar.id = m.area_id
     WHERE m.id = ${id}
  `) as FilaMateria[];
  if (!m) throw new Aviso("Esa materia ya no existe.");
  exigir(puedeArea(u, m.area_id), `Las materias de ${m.area} las maneja quien tiene esa carrera o área a cargo.`);
  return m;
}

export async function actualizarMateria(fd: FormData) {
  await ejecutar(fd, "/admin/materias", async (u) => {
    const id = entero(fd, "id");
    const antes = await materiaPermitida(u, id);
    const nombre = texto(fd, "nombre");
    if (!nombre) throw new Aviso("Falta el nombre de la materia.");
    const areaId = entero(fd, "area_id");
    // Pasarla a otra carrera también exige poder en la de destino.
    const area = await areaPermitida(u, areaId);
    const anio = leerAnio(fd);
    await sql`
      UPDATE materias
         SET nombre = ${nombre}, area_id = ${areaId}, anio = ${anio}, activa = ${activo(fd)}
       WHERE id = ${id}
    `;
    await registrar(u, {
      accion: "modificar",
      objeto: "materia",
      objetoId: id,
      areaId,
      detalle: frase(
        "Modificó",
        `la materia «${antes.nombre}» de ${antes.area}`,
        diferencias([
          ["nombre", antes.nombre, nombre],
          ["carrera", antes.area, area],
          ["año", antes.anio, anio],
          ["activa", antes.activa, activo(fd)],
        ])
      ),
    });
    return `Se guardó ${nombre}.`;
  });
}

export async function eliminarMateria(fd: FormData) {
  await ejecutar(fd, "/admin/materias", async (u) => {
    const id = entero(fd, "id");
    const m = await materiaPermitida(u, id);
    const filas = (await sql`DELETE FROM materias WHERE id = ${id} RETURNING nombre`) as { nombre: string }[];
    if (!filas[0]) throw new Aviso("Esa materia ya no existe.");
    await registrar(u, {
      accion: "eliminar",
      objeto: "materia",
      objetoId: id,
      areaId: m.area_id,
      detalle: `Eliminó la materia «${m.nombre}» de ${m.area}.`,
    });
    return `Se eliminó ${filas[0].nombre}.`;
  });
}

/* ---------- feriados ---------- */

/**
 * Carga un feriado o un rango (un receso, por ejemplo). Las clases que ya
 * estaban cargadas esos días se suspenden solas, con el feriado como motivo.
 */
export async function crearFeriados(fd: FormData) {
  await ejecutar(fd, "/admin/feriados", async (u) => {
    exigir(puedeAulasYFeriados(u), SIN_PERMISO_AULAS);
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

    const suspendidas = (await sql`
      UPDATE ocurrencias o
         SET estado = 'cancelada', feriado_id = f.id,
             motivo = 'Feriado: ' || f.nombre, updated_at = NOW()
        FROM feriados f
       WHERE f.id IN (SELECT (x)::int FROM jsonb_array_elements_text(${JSON.stringify(nuevos.map((n) => n.id))}::jsonb) AS x)
         AND o.fecha = f.fecha
         AND o.estado = 'activa'
      RETURNING o.id, o.asignacion_id
    `) as { id: number; asignacion_id: number }[];
    const avisoCalendario = await sincronizarVarias(suspendidas.map((s) => s.asignacion_id));

    const cuantos =
      fechas.length === 1 ? `el feriado del ${fechaLarga(desde, true)}` : `${nuevos.length} día(s) de feriado`;
    if (nuevos.length > 0) {
      await registrar(u, {
        accion: "crear",
        objeto: "feriado",
        objetoId: nuevos.length === 1 ? nuevos[0].id : null,
        detalle:
          `Cargó «${nombre}»: ${fechas.length === 1 ? `el ${fechaLarga(desde, true)}` : `${nuevos.length} día(s) del ${fechaLarga(desde, true)} al ${fechaLarga(hasta, true)}`}` +
          (suspendidas.length > 0 ? `. Se suspendieron ${suspendidas.length} clase(s).` : "."),
      });
    }
    const repetidos = fechas.length - nuevos.length;
    return [
      `Se cargó ${cuantos}.`,
      repetidos > 0 ? `${repetidos} fecha(s) ya estaban cargadas.` : "",
      suspendidas.length > 0 ? `Se suspendieron ${suspendidas.length} clase(s) que caían en esos días.` : "",
      avisoCalendario ?? "",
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
  await ejecutar(fd, "/admin/feriados", async (u) => {
    exigir(puedeAulasYFeriados(u), SIN_PERMISO_AULAS);
    const id = entero(fd, "id");
    const reactivadas = (await sql`
      UPDATE ocurrencias o
         SET estado = 'activa', motivo = NULL, feriado_id = NULL, updated_at = NOW()
       WHERE o.feriado_id = ${id}
         AND NOT EXISTS (
           SELECT 1 FROM ocurrencias x
            WHERE x.aula_id = o.aula_id AND x.fecha = o.fecha AND x.estado = 'activa'
              AND x.hora_inicio < o.hora_fin AND x.hora_fin > o.hora_inicio
              AND NOT (x.examen AND o.examen)
         )
      RETURNING o.id, o.asignacion_id
    `) as { id: number; asignacion_id: number }[];
    const borrado = (await sql`
      DELETE FROM feriados WHERE id = ${id}
      RETURNING to_char(fecha, 'YYYY-MM-DD') AS fecha, nombre
    `) as { fecha: string; nombre: string }[];
    if (!borrado[0]) throw new Aviso("Ese feriado ya no existe.");
    await registrar(u, {
      accion: "eliminar",
      objeto: "feriado",
      objetoId: id,
      detalle:
        `Borró el feriado «${borrado[0].nombre}» del ${fechaLarga(borrado[0].fecha, true)}` +
        (reactivadas.length > 0 ? `. Volvieron ${reactivadas.length} clase(s) a la agenda.` : "."),
    });
    const avisoCalendario = await sincronizarVarias(reactivadas.map((r) => r.asignacion_id));
    return (
      (reactivadas.length > 0
        ? `Se borró el feriado del ${fechaLarga(borrado[0].fecha)} y volvieron ${reactivadas.length} clase(s) a la agenda.`
        : `Se borró el feriado del ${fechaLarga(borrado[0].fecha)}.`) + (avisoCalendario ? ` ${avisoCalendario}` : "")
    );
  });
}

/* ---------- mi cuenta ---------- */

export async function cambiarClave(fd: FormData) {
  await ejecutar(
    fd,
    "/admin/cuenta",
    async (u) => {
      const actual = String(fd.get("actual") ?? "");
      const nueva = String(fd.get("nueva") ?? "");
      const repetida = String(fd.get("repetida") ?? "");
      if (nueva.length < LARGO_MINIMO_CLAVE) {
        throw new Aviso(`La contraseña nueva tiene que tener al menos ${LARGO_MINIMO_CLAVE} caracteres.`);
      }
      if (nueva !== repetida) throw new Aviso("Las dos contraseñas nuevas no coinciden.");
      if (nueva === actual) throw new Aviso("La contraseña nueva tiene que ser distinta de la actual.");
      if (!(await cambiarMiClave(u, actual, nueva))) throw new Aviso("La contraseña actual no es correcta.");
      await registrar(u, { accion: "cambiar_clave", objeto: "usuario", objetoId: u.id, detalle: "Cambió su contraseña." });
      return "Se cambió tu contraseña. Tus sesiones abiertas en otros dispositivos se cerraron.";
    },
    { aunqueSeaProvisoria: true }
  );
}

/* ---------- cuentas de usuario ---------- */

export type ResultadoCuenta = {
  ok: boolean;
  mensaje: string;
  /** La contraseña provisoria: se muestra una sola vez y no se guarda en ningún lado. */
  clave?: string;
  email?: string;
  envio: number;
} | null;

type DatosCuenta = { nombre: string; email: string; rol: Rol; areas: number[]; nombresAreas: string[] };

async function leerCuenta(fd: FormData): Promise<DatosCuenta> {
  const nombre = texto(fd, "nombre");
  if (!nombre) throw new Aviso("Falta el nombre.");
  const email = normalizarEmail(fd.get("email"));
  if (!esEmail(email)) throw new Aviso("El correo no parece válido.");
  const rol = String(fd.get("rol")) as Rol;
  if (!ROLES.some((r) => r.valor === rol)) throw new Aviso("Elegí el rol.");

  let areas: number[] = [];
  let nombresAreas: string[] = [];
  if (rol === "area") {
    const pedidas = [...new Set(fd.getAll("areas").map(Number))].filter((n) => Number.isInteger(n) && n > 0);
    const existentes = (await sql`
      SELECT id, nombre FROM areas
       WHERE id IN (SELECT (x)::int FROM jsonb_array_elements_text(${JSON.stringify(pedidas)}::jsonb) AS x)
       ORDER BY nombre
    `) as { id: number; nombre: string }[];
    areas = existentes.map((a) => a.id);
    nombresAreas = existentes.map((a) => a.nombre);
    if (areas.length === 0) throw new Aviso("Marcá al menos una carrera o área a cargo.");
  }
  return { nombre, email, rol, areas, nombresAreas };
}

function describirCuenta(c: DatosCuenta): string {
  return `rol ${nombreDeRol(c.rol)}${c.nombresAreas.length > 0 ? `, a cargo de ${c.nombresAreas.join(", ")}` : ""}`;
}

function correoRepetido(error: unknown): never {
  if (codigoError(error) === "23505") throw new Aviso("Ya hay una cuenta con ese correo.");
  throw error;
}

export async function crearUsuario(_prev: ResultadoCuenta, fd: FormData): Promise<ResultadoCuenta> {
  const envio = Date.now();
  try {
    const u = await exigirUsuario();
    exigir(puedeCuentas(u), SIN_PERMISO_CUENTAS);
    await ensureSchema();
    const c = await leerCuenta(fd);
    const clave = generarClaveProvisoria();

    const [nuevo] = (await sql(
      `WITH nuevo AS (
         INSERT INTO usuarios (email, nombre, rol, clave_hash, debe_cambiar)
         VALUES ($1, $2, $3, $4, TRUE)
         RETURNING id
       ), a AS (
         INSERT INTO usuario_areas (usuario_id, area_id)
         SELECT nuevo.id, (x)::int FROM nuevo, jsonb_array_elements_text($5::jsonb) AS x
       )
       SELECT id FROM nuevo`,
      [c.email, c.nombre, c.rol, await hashear(clave), JSON.stringify(c.areas)]
    ).catch(correoRepetido)) as { id: number }[];

    await registrar(u, {
      accion: "crear",
      objeto: "usuario",
      objetoId: nuevo.id,
      detalle: `Creó la cuenta de ${c.nombre} (${c.email}), ${describirCuenta(c)}.`,
    });
    avisarCambio();
    return {
      ok: true,
      envio,
      email: c.email,
      clave,
      mensaje: `Se creó la cuenta de ${c.nombre}. Pasale esta contraseña provisoria: la va a tener que cambiar antes de guardar cualquier cosa.`,
    };
  } catch (error) {
    return { ok: false, envio, mensaje: mensajeDeError(error) };
  }
}

export async function actualizarUsuario(fd: FormData) {
  await ejecutar(fd, "/admin/usuarios", async (u) => {
    exigir(puedeCuentas(u), SIN_PERMISO_CUENTAS);
    const id = entero(fd, "id");
    const c = await leerCuenta(fd);
    const queda = fd.get("activo") === "on";
    if (id === u.id) {
      exigir(
        c.rol === "total" && queda,
        "No podés quitarte la administración total ni desactivar tu propia cuenta: pedíselo a otra cuenta total."
      );
    }

    const [antes] = (await sql`
      SELECT u.nombre, u.email, u.rol, u.activo,
             COALESCE((SELECT string_agg(ar.nombre, ', ' ORDER BY ar.nombre)
                         FROM usuario_areas ua JOIN areas ar ON ar.id = ua.area_id
                        WHERE ua.usuario_id = u.id), '') AS areas
        FROM usuarios u WHERE u.id = ${id}
    `) as { nombre: string; email: string; rol: Rol; activo: boolean; areas: string }[];
    if (!antes) throw new Aviso("Esa cuenta ya no existe.");

    // Desactivar sube la versión de sesión: se le cierran todas al instante.
    // Un cambio de rol o de áreas no hace falta: se lee en cada pedido.
    await transaccion([
      {
        text: `UPDATE usuarios
                  SET nombre = $2, email = $3, rol = $4, activo = $5::boolean,
                      version_sesion = version_sesion + CASE WHEN activo AND NOT $5::boolean THEN 1 ELSE 0 END,
                      updated_at = NOW()
                WHERE id = $1::int`,
        params: [id, c.nombre, c.email, c.rol, queda],
      },
      { text: `DELETE FROM usuario_areas WHERE usuario_id = $1::int`, params: [id] },
      {
        text: `INSERT INTO usuario_areas (usuario_id, area_id)
               SELECT $1::int, (x)::int FROM jsonb_array_elements_text($2::jsonb) AS x`,
        params: [id, JSON.stringify(c.areas)],
      },
    ]).catch(correoRepetido);

    await registrar(u, {
      accion: queda ? "modificar" : "desactivar",
      objeto: "usuario",
      objetoId: id,
      detalle: frase(
        "Modificó",
        `la cuenta de ${antes.nombre}`,
        diferencias([
          ["nombre", antes.nombre, c.nombre],
          ["correo", antes.email, c.email],
          ["rol", nombreDeRol(antes.rol), nombreDeRol(c.rol)],
          ["a cargo de", antes.areas, c.nombresAreas.join(", ")],
          ["activa", antes.activo, queda],
        ])
      ),
    });
    return queda || !antes.activo
      ? `Se guardó la cuenta de ${c.nombre}.`
      : `Se desactivó la cuenta de ${c.nombre} y se cerraron sus sesiones.`;
  });
}

export async function reiniciarClave(_prev: ResultadoCuenta, fd: FormData): Promise<ResultadoCuenta> {
  const envio = Date.now();
  try {
    const u = await exigirUsuario();
    exigir(puedeCuentas(u), SIN_PERMISO_CUENTAS);
    await ensureSchema();
    const id = entero(fd, "id");
    exigir(id !== u.id, "Para cambiar tu propia contraseña usá Mi cuenta.");

    const clave = generarClaveProvisoria();
    const [fila] = (await sql`
      UPDATE usuarios
         SET clave_hash = ${await hashear(clave)}, debe_cambiar = TRUE,
             version_sesion = version_sesion + 1, intentos_fallidos = 0, bloqueado_hasta = NULL,
             pidio_clave_at = NULL, updated_at = NOW()
       WHERE id = ${id}
      RETURNING nombre, email
    `) as { nombre: string; email: string }[];
    if (!fila) throw new Aviso("Esa cuenta ya no existe.");

    await registrar(u, {
      accion: "reiniciar_clave",
      objeto: "usuario",
      objetoId: id,
      detalle: `Le dio una contraseña provisoria nueva a ${fila.nombre} (${fila.email}); se le cerraron las sesiones.`,
    });
    avisarCambio();
    return {
      ok: true,
      envio,
      email: fila.email,
      clave,
      mensaje: `Nueva contraseña provisoria para ${fila.nombre}. Sus sesiones abiertas se cerraron.`,
    };
  } catch (error) {
    return { ok: false, envio, mensaje: mensajeDeError(error) };
  }
}

/** Saca de la lista un pedido de contraseña nueva sin tocar la cuenta (por ejemplo, si no era de la persona). */
export async function descartarPedidoClave(fd: FormData): Promise<void> {
  await ejecutar(fd, "/admin/usuarios", async (u) => {
    exigir(puedeCuentas(u), SIN_PERMISO_CUENTAS);
    const id = entero(fd, "id");
    const [fila] = (await sql`
      UPDATE usuarios SET pidio_clave_at = NULL
       WHERE id = ${id} AND pidio_clave_at IS NOT NULL
      RETURNING nombre, email
    `) as { nombre: string; email: string }[];
    if (!fila) throw new Aviso("Ese pedido ya no está pendiente.");
    await registrar(u, {
      accion: "descartar_pedido_clave",
      objeto: "usuario",
      objetoId: id,
      detalle: `Descartó el pedido de contraseña nueva de ${fila.nombre} (${fila.email}), sin cambiarle la contraseña.`,
    });
    return `Se descartó el pedido de ${fila.nombre}. Su contraseña sigue igual.`;
  });
}

/* ---------- Google Calendar ---------- */

const SIN_PERMISO_GOOGLE = "La conexión con Google Calendar solo la maneja la administración total.";

export async function guardarCalendarioGoogle(fd: FormData) {
  await ejecutar(fd, "/admin/google", async (u) => {
    exigir(puedeCuentas(u), SIN_PERMISO_GOOGLE);
    const id = texto(fd, "calendario");
    if (!id) throw new Aviso("Elegí un calendario.");
    try {
      const elegido = await elegirCalendario(id);
      await registrar(u, {
        accion: "modificar",
        objeto: "google",
        detalle: `Eligió el calendario «${elegido.nombre}» para los eventos de las reservas.`,
      });
      return `Listo: los eventos nuevos van al calendario «${elegido.nombre}».`;
    } catch (error) {
      if (error instanceof ErrorGoogle) throw new Aviso(error.message);
      throw error;
    }
  });
}

export async function hacerCopiaAhora(fd: FormData) {
  await ejecutar(fd, "/admin/google", async (u) => {
    exigir(puedeCuentas(u), SIN_PERMISO_GOOGLE);
    const resultado = await hacerRespaldo({ forzar: true });
    if (resultado === "sin permiso") throw new Aviso("Falta el permiso de Drive: volvé a conectar con Google.");
    if (resultado === "error") throw new Aviso((await estadoRespaldo()).error ?? "Falló la copia de seguridad.");
    return "Listo: se guardó una copia de seguridad en Drive.";
  });
}

export async function desconectarGoogle(fd: FormData) {
  await ejecutar(fd, "/admin/google", async (u) => {
    exigir(puedeCuentas(u), SIN_PERMISO_GOOGLE);
    if (fd.get("confirmar") !== "si") throw new Aviso("Para desconectar, marcá la casilla de confirmación.");
    const antes = await conexion();
    await desconectar();
    await registrar(u, {
      accion: "desconectar",
      objeto: "google",
      detalle: `Desconectó Google Calendar${antes.cuenta ? ` (cuenta ${antes.cuenta})` : ""}.`,
    });
    return "Se desconectó Google. Los eventos ya creados quedan en el calendario, y se dejan de hacer copias de seguridad.";
  });
}
