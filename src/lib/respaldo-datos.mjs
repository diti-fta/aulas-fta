/**
 * Qué entra en la copia de seguridad y cómo se vuelve a cargar.
 *
 * Es JavaScript común para que lo usen la app (`src/lib/respaldo.ts`) y el
 * script de restauración (`scripts/restaurar.mjs`).
 */

// En orden: primero lo que las demás tablas referencian.
const TABLAS = [
  { nombre: "app_config", orden: "t.key", donde: "t.key <> 'google_refresh_token' AND t.key <> 'admin_password_hash' AND t.key NOT LIKE 'respaldo\\_%'" },
  { nombre: "aulas", orden: "t.id" },
  { nombre: "areas", orden: "t.id" },
  { nombre: "materias", orden: "t.id" },
  { nombre: "feriados", orden: "t.id" },
  { nombre: "usuarios", orden: "t.id" },
  { nombre: "usuario_areas", orden: "t.usuario_id, t.area_id" },
  { nombre: "turnos", orden: "t.id" },
  { nombre: "llamados", orden: "t.id" },
  { nombre: "turno_areas", orden: "t.turno_id, t.area_id" },
  { nombre: "asignaciones", orden: "t.id" },
  { nombre: "ocurrencias", orden: "t.id" },
  { nombre: "registro", orden: "t.id" },
  { nombre: "docentes", orden: "t.id" },
  { nombre: "docente_nombres", orden: "t.area_id, t.escrito" },
  { nombre: "propuestas", orden: "t.id" },
  { nombre: "propuesta_respuestas", orden: "t.id" },
  { nombre: "avisos_vistos", orden: "t.clave, t.area_id" },
];

/**
 * Todas las tablas en una sola sentencia: así salen de la misma foto de la
 * base, aunque alguien esté cargando clases en ese momento.
 */
export const CONSULTA_COPIA = `SELECT json_build_object(${TABLAS.map(
  (t) =>
    `'${t.nombre}', (SELECT COALESCE(json_agg(t ORDER BY ${t.orden}), '[]'::json) FROM ${t.nombre} t${
      t.donde ? ` WHERE ${t.donde}` : ""
    })`
).join(", ")})::text AS tablas`;

/* ====================================================================== */
/* Restaurar                                                               */
/* ====================================================================== */

/** El JSON como texto de SQL, con un delimitador que no aparezca adentro. */
function literal(filas) {
  const json = JSON.stringify(filas);
  let marca = "$copia$";
  for (let i = 1; json.includes(marca); i++) marca = `$copia${i}$`;
  return `${marca}${json}${marca}::json`;
}

/** Las columnas tal como estaban en la copia, sin las que se quieran omitir. */
function columnas(filas, sin = []) {
  const nombres = Object.keys(filas[0]).filter((c) => !sin.includes(c));
  const rara = nombres.find((c) => !/^[a-z_]+$/.test(c));
  if (rara !== undefined) throw new Error(`Columna inesperada en la copia: ${rara}`);
  return nombres;
}

function insertar(tabla, filas, { sin = [], donde = "", alFinal = "", valores = {} } = {}) {
  // Una copia vieja no trae las tablas que se agregaron después.
  if (!filas?.length) return null;
  const cols = columnas(filas, sin);
  return [
    `INSERT INTO ${tabla} (${cols.join(", ")})`,
    `SELECT ${cols.map((c) => valores[c] ?? `r.${c}`).join(", ")}`,
    `  FROM json_populate_recordset(NULL::${tabla}, ${literal(filas)}) r`,
    donde ? ` WHERE ${donde}` : "",
    alFinal,
  ]
    .filter(Boolean)
    .join("\n");
}

/** Los números automáticos siguen después del último que haya. */
const contadores = ["aulas", "areas", "materias", "feriados", "usuarios", "turnos", "llamados", "asignaciones", "ocurrencias", "registro", "docentes", "propuestas", "propuesta_respuestas"].map(
  (t) => `SELECT setval(pg_get_serial_sequence('${t}', 'id'), COALESCE((SELECT MAX(id) FROM ${t}), 0) + 1, false)`
);

/**
 * Las sentencias para volver a cargar una copia.
 *
 * Sin `completa`, solo agrega las reservas (y sus fechas) que hoy faltan: no
 * pisa ni borra nada. Con `asignaciones`, solo esas. Ojo que sin esa lista
 * vuelve todo lo eliminado desde la copia, también lo que se borró adrede.
 *
 * Con `completa`, vacía la base y la deja como estaba en la copia. Se usa
 * cuando se perdió todo.
 */
export function sentenciasRestaurar(copia, { completa = false, asignaciones = null } = {}) {
  const t = copia?.tablas;
  if (copia?.formato !== 1 || !t) throw new Error("Ese archivo no es una copia de seguridad de PUERTA.");

  if (completa) {
    return [
      // Los turnos de examen y los docentes se vacían solo si la copia los trae.
      `TRUNCATE avisos_vistos, propuesta_respuestas, propuestas, docente_nombres, ${t.docentes ? "docentes, " : ""}ocurrencias, asignaciones, ${t.turnos ? "turnos, llamados, " : ""}turno_areas, registro, usuario_areas, usuarios, materias, feriados, areas, aulas`,
      insertar("app_config", t.app_config, {
        alFinal: "ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value",
      }),
      ...TABLAS.slice(1).map(({ nombre }) => insertar(nombre, t[nombre])),
      ...contadores,
    ].filter(Boolean);
  }

  const elegidas = asignaciones ? t.asignaciones.filter((a) => asignaciones.includes(a.id)) : t.asignaciones;
  const ids = new Set(elegidas.map((a) => a.id));
  const fechas = t.ocurrencias.filter((o) => ids.has(o.asignacion_id));

  return [
    insertar("aulas", t.aulas, { alFinal: "ON CONFLICT DO NOTHING" }),
    insertar("areas", t.areas, { alFinal: "ON CONFLICT DO NOTHING" }),
    insertar("materias", t.materias, { alFinal: "ON CONFLICT DO NOTHING" }),
    insertar("turnos", t.turnos, { alFinal: "ON CONFLICT DO NOTHING" }),
    insertar("llamados", t.llamados, {
      donde: "EXISTS (SELECT 1 FROM turnos t WHERE t.id = r.turno_id)",
      alFinal: "ON CONFLICT DO NOTHING",
    }),
    // El evento de Calendar se borró junto con la reserva: sin estos datos, la
    // app crea uno nuevo la próxima vez que se guarde.
    insertar("asignaciones", elegidas, {
      sin: ["google_evento_id", "google_evento_url", "google_firma", "google_error"],
      valores: { llamado_id: "(SELECT l.id FROM llamados l WHERE l.id = r.llamado_id)" },
      alFinal: "ON CONFLICT DO NOTHING",
    }),
    // Si el aula ya se volvió a ocupar en ese horario, esa fecha no vuelve.
    insertar("ocurrencias", fechas, {
      valores: { feriado_id: "(SELECT f.id FROM feriados f WHERE f.id = r.feriado_id)" },
      donde: `EXISTS (SELECT 1 FROM asignaciones a WHERE a.id = r.asignacion_id)
   AND NOT EXISTS (
     SELECT 1 FROM ocurrencias o
      WHERE o.id = r.id
         OR (o.asignacion_id = r.asignacion_id AND o.fecha = r.fecha)
         OR (r.estado = 'activa' AND o.estado = 'activa' AND o.aula_id = r.aula_id
             AND o.fecha = r.fecha AND o.hora_inicio < r.hora_fin AND r.hora_inicio < o.hora_fin
             AND NOT (o.examen AND COALESCE(r.examen, FALSE))))`,
    }),
    ...contadores,
  ].filter(Boolean);
}
