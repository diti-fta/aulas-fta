"use server";

import { esEmail, exigir, normalizarEmail } from "@/lib/auth";
import { guardarEnvios } from "@/lib/correo";
import { sql, transaccion, type Consulta } from "@/lib/db";
import { claveDeNombre, leerListado, listarDocentes } from "@/lib/docentes";
import { conAtencion, ejecutar } from "@/lib/ejecutar";
import { Aviso, entero, texto } from "@/lib/formularios";
import { puedeAulasYFeriados, puedeCuentas } from "@/lib/permisos";
import { registrar } from "@/lib/registro";

const RUTA = "/admin/docentes";
const SIN_PERMISO = "El listado de docentes lo manejan la Secretaría Académica y la administración total.";

/** Agrega los que faltan y corrige los que ya están. No borra a nadie. */
export async function cargarDocentes(fd: FormData): Promise<void> {
  await ejecutar(fd, RUTA, async (u) => {
    exigir(puedeAulasYFeriados(u), SIN_PERMISO);
    const { docentes: nuevos, ilegibles } = leerListado(texto(fd, "listado") ?? "");
    if (nuevos.length === 0) throw new Aviso("No se encontró ningún correo. Cada renglón lleva el nombre y el correo.");
    const actuales = await listarDocentes();
    const pegados = new Set(nuevos.map((n) => n.email));
    const consultas: Consulta[] = [];
    let agregados = 0;
    for (const n of nuevos) {
      const mismoCorreo = actuales.find((d) => d.email === n.email);
      if (mismoCorreo) {
        if (mismoCorreo.nombre !== n.nombre) {
          consultas.push({ text: "UPDATE docentes SET nombre = $1 WHERE id = $2::int", params: [n.nombre, mismoCorreo.id] });
        }
        continue;
      }
      // El mismo nombre con otro correo: se corrigió el correo.
      const mismoNombre = actuales.filter((d) => claveDeNombre(d.nombre) === claveDeNombre(n.nombre) && !pegados.has(d.email));
      if (mismoNombre.length === 1) {
        consultas.push({ text: "UPDATE docentes SET email = $1 WHERE id = $2::int", params: [n.email, mismoNombre[0].id] });
      } else {
        consultas.push({ text: "INSERT INTO docentes (nombre, email) VALUES ($1, $2)", params: [n.nombre, n.email] });
        agregados += 1;
      }
    }
    if (consultas.length > 0) await transaccion(consultas);
    const corregidos = consultas.length - agregados;
    if (consultas.length > 0) {
      await registrar(u, {
        accion: "modificar",
        objeto: "docente",
        detalle: `Cargó el listado de docentes: ${agregados} nuevos y ${corregidos} corregidos.`,
      });
    }
    return conAtencion(
      `Listo: ${agregados} nuevos, ${corregidos} corregidos y ${nuevos.length - consultas.length} que ya estaban igual.`,
      ilegibles.length > 0 ? `No se entendieron ${ilegibles.length}: ${ilegibles.slice(0, 5).join(" / ")}.` : null
    );
  });
}

export async function actualizarDocente(fd: FormData): Promise<void> {
  await ejecutar(fd, RUTA, async (u) => {
    exigir(puedeAulasYFeriados(u), SIN_PERMISO);
    const nombre = texto(fd, "nombre");
    const email = normalizarEmail(fd.get("email"));
    if (!nombre) throw new Aviso("Falta el nombre.");
    if (!esEmail(email)) throw new Aviso("El correo no es válido.");
    const actuales = await listarDocentes();
    const antes = actuales.find((d) => d.id === entero(fd, "id"));
    if (!antes) throw new Aviso("Ese docente ya no está en el listado.");
    if (actuales.some((d) => d.id !== antes.id && d.email === email)) throw new Aviso("Ya hay otro docente con ese correo.");
    await sql`UPDATE docentes SET nombre = ${nombre}, email = ${email} WHERE id = ${antes.id}`;
    await registrar(u, {
      accion: "modificar",
      objeto: "docente",
      objetoId: antes.id,
      detalle: `Corrigió a ${antes.nombre} (${antes.email}): ahora ${nombre} (${email}).`,
    });
    return `Listo: se guardó ${nombre}.`;
  });
}

export async function eliminarDocente(fd: FormData): Promise<void> {
  await ejecutar(fd, RUTA, async (u) => {
    exigir(puedeAulasYFeriados(u), SIN_PERMISO);
    const id = entero(fd, "id");
    const [usado] = await sql`SELECT 1 FROM propuestas WHERE docente_id = ${id} AND NOT prueba AND enviado_at IS NOT NULL LIMIT 1`;
    if (usado) throw new Aviso("Ya se le mandó una propuesta de mesas. En lugar de borrarlo, corregí sus datos.");
    const [borrado] = (await sql`DELETE FROM docentes WHERE id = ${id} RETURNING nombre, email`) as { nombre: string; email: string }[];
    if (!borrado) throw new Aviso("Ese docente ya no está en el listado.");
    await registrar(u, {
      accion: "eliminar",
      objeto: "docente",
      objetoId: id,
      detalle: `Sacó del listado a ${borrado.nombre} (${borrado.email}).`,
    });
    return `Listo: ${borrado.nombre} ya no está en el listado.`;
  });
}

/** A quién se le puede escribir: a los docentes, o solo a un correo de prueba. */
export async function configurarEnvios(fd: FormData): Promise<void> {
  await ejecutar(fd, RUTA, async (u) => {
    exigir(puedeCuentas(u), "Los envíos los habilita la administración total.");
    const habilitado = fd.get("habilitado") === "si";
    const prueba = normalizarEmail(fd.get("prueba"));
    if (prueba && !esEmail(prueba)) throw new Aviso("El correo de prueba no es válido.");
    await guardarEnvios(habilitado, prueba || null);
    await registrar(u, {
      accion: "modificar",
      objeto: "docente",
      detalle: habilitado
        ? "Habilitó los correos a docentes."
        : `Dejó los correos a docentes solo de prueba${prueba ? ` (van a ${prueba})` : ""}.`,
    });
    return habilitado
      ? "Listo: las coordinaciones ya pueden mandar la propuesta a sus docentes."
      : "Listo: por ahora solo se pueden mandar pruebas.";
  });
}
