/**
 * El esquema de la base, en un único lugar.
 *
 * Lo aplica `ensureSchema()` en el primer pedido que llega después de un
 * despliegue. Todo es IF NOT EXISTS o está protegido para correr de más sin
 * romper ni duplicar nada.
 *
 * Al cambiar estas sentencias hay que subir SCHEMA_VERSION: si no, la
 * migración no llega a las bases que ya existen.
 */
export const SCHEMA_VERSION = 14;

export const SCHEMA_STATEMENTS = [
  // Necesaria para que la base misma impida dos usos del mismo aula que se
  // pisen (la restricción EXCLUDE de `ocurrencias`, más abajo).
  `CREATE EXTENSION IF NOT EXISTS btree_gist`,

  `CREATE TABLE IF NOT EXISTS app_config (
     key        TEXT PRIMARY KEY,
     value      TEXT NOT NULL,
     updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
   )`,

  `CREATE TABLE IF NOT EXISTS aulas (
     id           SERIAL PRIMARY KEY,
     nombre       TEXT NOT NULL UNIQUE,
     capacidad    INTEGER NOT NULL DEFAULT 0 CHECK (capacidad >= 0),
     equipamiento TEXT,
     orden        INTEGER NOT NULL DEFAULT 0,
     activa       BOOLEAN NOT NULL DEFAULT TRUE,
     created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
   )`,

  // Carreras y secretarías. El responsable de una carrera es su coordinador
  // (el director de la carrera).
  `CREATE TABLE IF NOT EXISTS areas (
     id          SERIAL PRIMARY KEY,
     nombre      TEXT NOT NULL UNIQUE,
     tipo        TEXT NOT NULL CHECK (tipo IN ('carrera','secretaria')),
     responsable TEXT,
     email       TEXT,
     activa      BOOLEAN NOT NULL DEFAULT TRUE,
     created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
   )`,

  `CREATE TABLE IF NOT EXISTS materias (
     id         SERIAL PRIMARY KEY,
     area_id    INTEGER NOT NULL REFERENCES areas(id),
     nombre     TEXT NOT NULL,
     anio       INTEGER CHECK (anio IS NULL OR anio BETWEEN 1 AND 6),
     activa     BOOLEAN NOT NULL DEFAULT TRUE,
     created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
     UNIQUE (area_id, nombre)
   )`,

  `CREATE TABLE IF NOT EXISTS feriados (
     id         SERIAL PRIMARY KEY,
     fecha      DATE NOT NULL UNIQUE,
     nombre     TEXT NOT NULL,
     tipo       TEXT NOT NULL DEFAULT 'nacional'
                CHECK (tipo IN ('nacional','local','academico')),
     created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
   )`,

  // Una asignación es lo que se pidió: una fecha suelta («específica») o una
  // serie semanal («recurrente», un día de la semana entre dos fechas). Guarda
  // el aula y el horario habituales; lo que pasa cada día vive en ocurrencias.
  `CREATE TABLE IF NOT EXISTS asignaciones (
     id            SERIAL PRIMARY KEY,
     tipo          TEXT NOT NULL CHECK (tipo IN ('especifica','recurrente')),
     area_id       INTEGER NOT NULL REFERENCES areas(id),
     materia_id    INTEGER REFERENCES materias(id),
     actividad     TEXT,
     comision      TEXT,
     docente       TEXT,
     observaciones TEXT,
     aula_id       INTEGER NOT NULL REFERENCES aulas(id),
     dia_semana    INTEGER CHECK (dia_semana IS NULL OR dia_semana BETWEEN 1 AND 6),
     fecha_inicio  DATE NOT NULL,
     fecha_fin     DATE NOT NULL,
     hora_inicio   TIME NOT NULL,
     hora_fin      TIME NOT NULL,
     created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
     updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
     CHECK (hora_fin > hora_inicio),
     CHECK (fecha_fin >= fecha_inicio),
     CHECK (materia_id IS NOT NULL OR actividad IS NOT NULL)
   )`,

  // Cada fecha concreta en la que se usa un aula. Una serie de 16 jueves son
  // 16 filas: así se puede mover una sola clase a otra aula, o suspenderla,
  // sin tocar el resto.
  //
  // La restricción EXCLUDE es la regla de oro del sistema: dos ocurrencias
  // activas en la misma aula no pueden tener horarios que se pisen. La app lo
  // revisa antes para dar un mensaje claro, pero esto es lo que lo garantiza
  // aunque dos personas carguen al mismo tiempo. Los rangos son [inicio, fin),
  // así que una clase de 8 a 10 y otra de 10 a 12 no chocan.
  `CREATE TABLE IF NOT EXISTS ocurrencias (
     id            SERIAL PRIMARY KEY,
     asignacion_id INTEGER NOT NULL REFERENCES asignaciones(id) ON DELETE CASCADE,
     fecha         DATE NOT NULL,
     aula_id       INTEGER NOT NULL REFERENCES aulas(id),
     hora_inicio   TIME NOT NULL,
     hora_fin      TIME NOT NULL,
     estado        TEXT NOT NULL DEFAULT 'activa' CHECK (estado IN ('activa','cancelada')),
     motivo        TEXT,
     modificada    BOOLEAN NOT NULL DEFAULT FALSE,
     feriado_id    INTEGER REFERENCES feriados(id) ON DELETE SET NULL,
     updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
     UNIQUE (asignacion_id, fecha),
     CHECK (hora_fin > hora_inicio),
     CONSTRAINT ocurrencias_sin_superposicion EXCLUDE USING gist (
       aula_id WITH =,
       tsrange(fecha + hora_inicio, fecha + hora_fin) WITH &&
     ) WHERE (estado = 'activa') DEFERRABLE INITIALLY IMMEDIATE
   )`,

  `CREATE INDEX IF NOT EXISTS ocurrencias_fecha_idx ON ocurrencias (fecha)`,
  `CREATE INDEX IF NOT EXISTS ocurrencias_asignacion_idx ON ocurrencias (asignacion_id)`,

  /* ---------- cuentas y registro de cambios (versión 2) ---------- */

  // Cada persona entra con su correo y su contraseña. El correo se guarda
  // siempre en minúsculas. `version_sesion` viaja dentro de la cookie:
  // subirla (al cambiar la contraseña o desactivar la cuenta) cierra todas
  // las sesiones abiertas de esa persona.
  //
  // Roles: «total» puede todo, cuentas incluidas (decanato y dirección de
  // tecnología); «academico» maneja aulas, feriados y las clases y materias
  // de cualquier carrera, pero no las cuentas; «area» solo las clases y
  // materias de las carreras o áreas que tiene a cargo (usuario_areas).
  `CREATE TABLE IF NOT EXISTS usuarios (
     id                SERIAL PRIMARY KEY,
     email             TEXT NOT NULL UNIQUE CHECK (email = lower(email)),
     nombre            TEXT NOT NULL,
     rol               TEXT NOT NULL CHECK (rol IN ('total','academico','area')),
     clave_hash        TEXT NOT NULL,
     debe_cambiar      BOOLEAN NOT NULL DEFAULT FALSE,
     activo            BOOLEAN NOT NULL DEFAULT TRUE,
     version_sesion    INTEGER NOT NULL DEFAULT 1,
     intentos_fallidos INTEGER NOT NULL DEFAULT 0,
     bloqueado_hasta   TIMESTAMPTZ,
     ultimo_ingreso    TIMESTAMPTZ,
     created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
     updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
   )`,

  `CREATE TABLE IF NOT EXISTS usuario_areas (
     usuario_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
     area_id    INTEGER NOT NULL REFERENCES areas(id) ON DELETE CASCADE,
     PRIMARY KEY (usuario_id, area_id)
   )`,

  // Quién hizo qué y cuándo. `usuario` guarda el nombre y el correo de ese
  // momento, para que el rastro siga legible aunque la cuenta cambie.
  // `objeto_id` no es clave foránea a propósito: lo borrado conserva su
  // historia.
  `CREATE TABLE IF NOT EXISTS registro (
     id         SERIAL PRIMARY KEY,
     momento    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
     usuario_id INTEGER REFERENCES usuarios(id) ON DELETE SET NULL,
     usuario    TEXT NOT NULL,
     accion     TEXT NOT NULL,
     objeto     TEXT NOT NULL,
     objeto_id  INTEGER,
     area_id    INTEGER,
     detalle    TEXT NOT NULL
   )`,

  `CREATE INDEX IF NOT EXISTS registro_objeto_idx ON registro (objeto, objeto_id)`,
  `CREATE INDEX IF NOT EXISTS registro_momento_idx ON registro (momento DESC)`,

  /* ---------- lo que ven los estudiantes (versión 3) ---------- */

  // Si una reserva aparece en la consulta de estudiantes y en la pantalla del
  // hall. NULL quiere decir «lo que corresponda al área»: visible si es de una
  // carrera, interna si es de una secretaría o un área. Así lo ya cargado, y
  // lo que se cargue a mano por SQL, toma el valor sin tener que tocarlo.
  // Quien no ingresó ve una reserva interna solo como «Reservado».
  `ALTER TABLE asignaciones ADD COLUMN IF NOT EXISTS publica BOOLEAN`,

  /* ---------- pedidos de contraseña nueva (versión 4) ---------- */

  // Cuándo pidió la persona, desde Ingresar, una contraseña nueva. Mientras
  // la app no pueda mandar correos, el pedido les aparece a las cuentas
  // totales en Usuarios. Se borra al darle una provisoria, al descartarlo o
  // cuando la persona vuelve a entrar con su contraseña.
  `ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS pidio_clave_at TIMESTAMPTZ`,

  /* ---------- evento en Google Calendar (versión 5) ---------- */

  // Las reservas de una sola fecha pueden tener su evento en el calendario
  // compartido de la facultad. `en_calendario` es lo que se pidió; el evento
  // se crea, se actualiza o se borra para que coincida con la reserva (la app
  // manda: lo que se cambie a mano en Calendar se pisa al volver a guardar).
  // `invitados` son correos separados por coma. `google_firma` resume lo que
  // se mandó la última vez, para no reenviar invitaciones si nada cambió.
  // `google_error` guarda el último problema, para avisar y reintentar.
  // La conexión misma (cuenta, calendario elegido y el permiso cifrado) vive
  // en app_config, con claves que empiezan con «google_».
  `ALTER TABLE asignaciones ADD COLUMN IF NOT EXISTS en_calendario BOOLEAN NOT NULL DEFAULT FALSE`,
  `ALTER TABLE asignaciones ADD COLUMN IF NOT EXISTS invitados TEXT`,
  `ALTER TABLE asignaciones ADD COLUMN IF NOT EXISTS google_calendario TEXT`,
  `ALTER TABLE asignaciones ADD COLUMN IF NOT EXISTS google_evento_id TEXT`,
  `ALTER TABLE asignaciones ADD COLUMN IF NOT EXISTS google_evento_url TEXT`,
  `ALTER TABLE asignaciones ADD COLUMN IF NOT EXISTS google_firma TEXT`,
  `ALTER TABLE asignaciones ADD COLUMN IF NOT EXISTS google_error TEXT`,

  /* ---------- exámenes finales (versión 6) ---------- */

  // Una misma mesa examinadora suele tomar varias materias a la vez, en la
  // misma aula. Por eso dos exámenes sí se pueden superponer entre ellos; una
  // clase, en cambio, sigue sin poder pisarse con nada, tampoco con un examen.
  //
  // La restricción compara además un «grupo»: 0 para todos los exámenes y el
  // propio id para lo demás. Solo choca lo que es de grupos distintos, así que
  // la regla de oro la sigue garantizando la base. `examen` está repetido en
  // `ocurrencias` porque una restricción solo ve su propia tabla.
  //
  // Va todo en un bloque, que se aplica entero o nada y una sola vez. Marca
  // también lo que ya se había cargado escribiendo «Examen final» a mano.
  `DO $$
   BEGIN
     IF NOT EXISTS (
       SELECT 1 FROM information_schema.columns
        WHERE table_schema = current_schema() AND table_name = 'ocurrencias' AND column_name = 'examen'
     ) THEN
       ALTER TABLE asignaciones ADD COLUMN IF NOT EXISTS examen BOOLEAN NOT NULL DEFAULT FALSE;
       ALTER TABLE ocurrencias ADD COLUMN IF NOT EXISTS examen BOOLEAN NOT NULL DEFAULT FALSE;
       ALTER TABLE ocurrencias DROP CONSTRAINT IF EXISTS ocurrencias_sin_superposicion;
       ALTER TABLE ocurrencias ADD CONSTRAINT ocurrencias_sin_superposicion EXCLUDE USING gist (
         aula_id WITH =,
         (CASE WHEN examen THEN 0 ELSE id END) WITH <>,
         tsrange(fecha + hora_inicio, fecha + hora_fin) WITH &&
       ) WHERE (estado = 'activa') DEFERRABLE INITIALLY IMMEDIATE;
       UPDATE asignaciones SET examen = TRUE
        WHERE tipo = 'especifica' AND actividad ~* 'ex[aá]men(es)? final(es)?';
       UPDATE ocurrencias o SET examen = TRUE
         FROM asignaciones a WHERE a.id = o.asignacion_id AND a.examen;
     END IF;
   END $$`,

  /* ---------- turnos de examen (versión 7) ---------- */

  // Un turno («Febrero y marzo de 2027») tiene uno o más llamados, cada uno
  // con sus fechas de inscripción y de mesas. Son de toda la facultad: salen
  // del calendario académico. Los especiales (mayo, septiembre) reservan aulas
  // como cualquiera, pero sus mesas no se publican.
  `CREATE TABLE IF NOT EXISTS turnos (
     id         SERIAL PRIMARY KEY,
     nombre     TEXT NOT NULL UNIQUE,
     especial   BOOLEAN NOT NULL DEFAULT FALSE,
     created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
   )`,

  // Dos llamados no comparten fechas (lo controla la app al guardarlos): así,
  // por la fecha de una mesa se sabe de cuál es.
  `CREATE TABLE IF NOT EXISTS llamados (
     id                SERIAL PRIMARY KEY,
     turno_id          INTEGER NOT NULL REFERENCES turnos(id) ON DELETE CASCADE,
     numero            INTEGER NOT NULL CHECK (numero BETWEEN 1 AND 3),
     inscripcion_desde DATE,
     inscripcion_hasta DATE,
     mesas_desde       DATE NOT NULL,
     mesas_hasta       DATE NOT NULL,
     UNIQUE (turno_id, numero),
     CHECK (inscripcion_hasta >= inscripcion_desde),
     CHECK (mesas_hasta >= mesas_desde)
   )`,

  // Cada carrera publica sus mesas del turno cuando las tiene cerradas. Hasta
  // entonces los estudiantes no las ven (el aula figura como «Reservado»).
  // `notas` es la información que la carrera agrega para sus estudiantes.
  `CREATE TABLE IF NOT EXISTS turno_areas (
     turno_id     INTEGER NOT NULL REFERENCES turnos(id) ON DELETE CASCADE,
     area_id      INTEGER NOT NULL REFERENCES areas(id) ON DELETE CASCADE,
     publicado_at TIMESTAMPTZ,
     notas        TEXT,
     PRIMARY KEY (turno_id, area_id)
   )`,

  // El llamado de cada mesa, y sus acompañantes (en un examen, `docente` es
  // quien preside). Va en un bloque para que las fechas de febrero y marzo de
  // 2027 se carguen una sola vez, aunque después se borren o se cambien.
  `DO $$
   BEGIN
     IF NOT EXISTS (
       SELECT 1 FROM information_schema.columns
        WHERE table_schema = current_schema() AND table_name = 'asignaciones' AND column_name = 'llamado_id'
     ) THEN
       ALTER TABLE asignaciones ADD COLUMN IF NOT EXISTS acompanantes TEXT;
       ALTER TABLE asignaciones ADD COLUMN llamado_id INTEGER REFERENCES llamados(id);
       INSERT INTO turnos (nombre) VALUES ('Febrero y marzo de 2027') ON CONFLICT DO NOTHING;
       INSERT INTO llamados (turno_id, numero, inscripcion_desde, inscripcion_hasta, mesas_desde, mesas_hasta)
       SELECT t.id, v.numero, v.a::date, v.b::date, v.c::date, v.d::date
         FROM turnos t,
              (VALUES (1, '2027-02-03', '2027-02-10', '2027-02-15', '2027-02-20'),
                      (2, '2027-02-24', '2027-02-26', '2027-03-01', '2027-03-06')) AS v(numero, a, b, c, d)
        WHERE t.nombre = 'Febrero y marzo de 2027'
       ON CONFLICT DO NOTHING;
       UPDATE asignaciones a SET llamado_id = l.id
         FROM llamados l, areas ar
        WHERE a.examen AND ar.id = a.area_id AND ar.tipo = 'carrera'
          AND a.fecha_inicio BETWEEN l.mesas_desde AND l.mesas_hasta;
     END IF;
   END $$`,

  `CREATE INDEX IF NOT EXISTS asignaciones_llamado_idx ON asignaciones (llamado_id)`,

  /* ---------- los exámenes duran una hora (versión 8) ---------- */

  // Al principio se proponía una hora y media. Los que faltan tomar y duran
  // exactamente eso pasan a una hora; los que tienen otra duración fueron
  // elegidos a mano y no se tocan. La marca en app_config hace que corra una
  // sola vez: después, una hora y media vuelve a ser una elección válida.
  `DO $$
   DECLARE cuantos INTEGER;
   BEGIN
     IF NOT EXISTS (SELECT 1 FROM app_config WHERE key = 'examenes_de_una_hora') THEN
       UPDATE ocurrencias SET hora_fin = hora_inicio + INTERVAL '1 hour', updated_at = NOW()
        WHERE examen AND fecha >= CURRENT_DATE AND hora_fin - hora_inicio = INTERVAL '90 minutes';
       GET DIAGNOSTICS cuantos = ROW_COUNT;
       UPDATE asignaciones SET hora_fin = hora_inicio + INTERVAL '1 hour', updated_at = NOW()
        WHERE examen AND fecha_inicio >= CURRENT_DATE AND hora_fin - hora_inicio = INTERVAL '90 minutes';
       IF cuantos > 0 THEN
         INSERT INTO registro (usuario, accion, objeto, detalle)
         VALUES ('PUERTA', 'modificar', 'examen',
                 'La duración habitual de un examen pasó de una hora y media a una hora: se ajustaron ' || cuantos || ' ya cargados.');
       END IF;
       INSERT INTO app_config (key, value) VALUES ('examenes_de_una_hora', cuantos::text);
     END IF;
   END $$`,

  /* ---------- propuesta de mesas a los docentes (versión 9) ---------- */

  // El listado de docentes con su correo. Las mesas los nombran con texto
  // libre; quién es quién lo resuelve src/lib/docentes.ts.
  `CREATE TABLE IF NOT EXISTS docentes (
     id         SERIAL PRIMARY KEY,
     nombre     TEXT NOT NULL,
     email      TEXT NOT NULL UNIQUE CHECK (email = lower(email)),
     created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
   )`,

  // Lo que la coordinación aclaró de un nombre dudoso: «Pérez», en una carrera,
  // es tal docente. Con docente_id NULL es alguien de afuera de la facultad y
  // no se le escribe. `escrito` va normalizado.
  `CREATE TABLE IF NOT EXISTS docente_nombres (
     area_id    INTEGER NOT NULL REFERENCES areas(id) ON DELETE CASCADE,
     escrito    TEXT NOT NULL,
     docente_id INTEGER REFERENCES docentes(id) ON DELETE CASCADE,
     PRIMARY KEY (area_id, escrito)
   )`,

  // Hasta qué día (inclusive) los docentes pueden responder.
  `ALTER TABLE turno_areas ADD COLUMN IF NOT EXISTS plazo_docentes DATE`,

  // Un correo a un docente con sus mesas de una carrera en un turno. Guarda el
  // nombre y el correo de ese momento. Las de `prueba` van a un correo propio,
  // con las mesas de un docente, y no cuentan.
  `CREATE TABLE IF NOT EXISTS propuestas (
     id          SERIAL PRIMARY KEY,
     turno_id    INTEGER NOT NULL REFERENCES turnos(id) ON DELETE CASCADE,
     area_id     INTEGER NOT NULL REFERENCES areas(id) ON DELETE CASCADE,
     docente_id  INTEGER REFERENCES docentes(id) ON DELETE SET NULL,
     nombre      TEXT NOT NULL,
     email       TEXT NOT NULL,
     prueba      BOOLEAN NOT NULL DEFAULT FALSE,
     responder_a TEXT,
     enviado_at  TIMESTAMPTZ,
     recordado_at TIMESTAMPTZ,
     visto_at    TIMESTAMPTZ,
     error       TEXT,
     created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
     UNIQUE (turno_id, area_id, docente_id, prueba)
   )`,

  // Cada respuesta, sin pisar las anteriores: es la constancia. Se guarda qué
  // decía la mesa al responder; si después cambia de día u hora, esa respuesta
  // deja de valer y hay que pedir otra. `identidad` es la cuenta de Google con
  // la que entró, o NULL si respondió solo con el enlace.
  `CREATE TABLE IF NOT EXISTS propuesta_respuestas (
     id            SERIAL PRIMARY KEY,
     propuesta_id  INTEGER NOT NULL REFERENCES propuestas(id) ON DELETE CASCADE,
     asignacion_id INTEGER REFERENCES asignaciones(id) ON DELETE SET NULL,
     mesa          TEXT NOT NULL,
     fecha         DATE NOT NULL,
     hora_inicio   TIME NOT NULL,
     hora_fin      TIME NOT NULL,
     acepta        BOOLEAN NOT NULL,
     motivo        TEXT,
     identidad     TEXT,
     momento       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
     resuelto_at   TIMESTAMPTZ,
     resuelto_por  TEXT,
     resolucion    TEXT,
     CHECK (acepta OR motivo IS NOT NULL)
   )`,

  `CREATE INDEX IF NOT EXISTS propuesta_respuestas_idx ON propuesta_respuestas (propuesta_id)`,

  // (versión 11) Qué sabe el docente de cada mesa, por el último correo o por lo
  // que respondió: { "<asignacion_id>": { "cuando": "2027-03-03 20:00-21:00",
  // "mesa": descripción, "docente": quién preside, "acompanantes": los demás } }.
  // Lo que ya no coincide es lo que falta informarle.
  `ALTER TABLE propuestas ADD COLUMN IF NOT EXISTS avisadas JSONB`,
  // En la versión 10 era solo el «cuando».
  `UPDATE propuestas p
      SET avisadas = (
            SELECT jsonb_object_agg(e.key, jsonb_build_object(
                     'cuando', e.value,
                     'mesa', (SELECT r.mesa FROM propuesta_respuestas r
                               WHERE r.propuesta_id = p.id AND r.asignacion_id = e.key::int ORDER BY r.id DESC LIMIT 1),
                     'docente', a.docente,
                     'acompanantes', a.acompanantes))
              FROM jsonb_each(p.avisadas) e LEFT JOIN asignaciones a ON a.id = e.key::int
          )
    WHERE EXISTS (SELECT 1 FROM jsonb_each(p.avisadas) e WHERE jsonb_typeof(e.value) = 'string')`,

  /* ---------- datos iniciales (solo si la tabla está vacía) ---------- */

  // Las aulas del edificio, tal como estaban en el prototipo de Create, más la
  // sala de situación. Capacidad 0 = sin dato todavía.
  `INSERT INTO aulas (nombre, capacidad, equipamiento, orden)
   SELECT v.nombre, v.capacidad, v.equipamiento, v.orden
     FROM (VALUES
       ('Auditorio', 250, 'Proyector, PC, consola de audio, micrófonos', 1),
       ('Aula 101', 70, 'Proyector, PC, consola de audio', 2),
       ('Aula 102', 70, 'Proyector, PC, parlantes pequeños', 3),
       ('Aula 103', 70, 'Proyector, PC, consola de audio', 4),
       ('Aula 104 (Híbrida)', 70, 'Proyector, PC, Smart TV, audio, micrófonos', 5),
       ('Aula 105', 70, 'Proyector, PC, consola de audio', 6),
       ('Aula 108 (Investigación)', 0, NULL, 7),
       ('Aula 109', 70, 'Proyector, PC, consola de audio', 8),
       ('Aula 201 (Banco de Semillas)', 70, 'Proyector, PC', 9),
       ('Aula 202', 70, 'Proyector, PC, audio', 10),
       ('Aula 203', 70, 'Proyector, PC, audio', 11),
       ('Aula 204', 70, 'Proyector, PC, parlantes pequeños', 12),
       ('Aula 205', 70, 'Proyector, PC, parlantes pequeños', 13),
       ('Aula 206', 70, 'Proyector, PC, parlantes pequeños', 14),
       ('Aula 207-208', 70, 'Proyector, PC, audio', 15),
       ('Aula 209 (Gabinete de computación)', 70, 'Proyector, 23 PC', 16),
       ('Aula 210-211', 70, 'Proyector, PC', 17),
       ('Aula 212 (Restaurante «Comechingonia»)', 70, 'Proyector', 18),
       ('Aula 215', 70, 'Proyector, PC, consola de audio', 19),
       ('Aula 216', 70, 'Proyector, PC, consola de audio', 20),
       ('Biblioteca', 70, '4 PC a disposición de estudiantes', 21),
       ('Sala de situación', 0, NULL, 22)
     ) AS v(nombre, capacidad, equipamiento, orden)
    WHERE NOT EXISTS (SELECT 1 FROM aulas)`,

  `INSERT INTO areas (nombre, tipo)
   SELECT v.nombre, v.tipo
     FROM (VALUES
       ('TU en Guardaparque', 'carrera'),
       ('TU en Hotelería', 'carrera'),
       ('TU en Guía de Turismo', 'carrera'),
       ('TU en Gestión de Viajes y Turismo', 'carrera'),
       ('TU en Gastronomía', 'carrera'),
       ('Licenciatura', 'carrera'),
       ('Decanato', 'secretaria'),
       ('Secretaría de Coordinación y Política Institucional', 'secretaria'),
       ('Secretaría de Gestión Académica e Innovación', 'secretaria'),
       ('Secretaría de Extensión y Vinculación Territorial', 'secretaria'),
       ('Secretaría de Investigación y Desarrollo', 'secretaria'),
       ('Secretaría de Asuntos Estudiantiles y Graduados', 'secretaria'),
       ('Coordinación de Posgrado', 'secretaria'),
       ('Área de Internacionalización', 'secretaria'),
       ('Oficialía', 'secretaria'),
       ('Bedelía', 'secretaria'),
       ('Biblioteca', 'secretaria'),
       ('Área de Recursos Humanos', 'secretaria'),
       ('Área de Legales', 'secretaria'),
       ('Área de Infraestructura', 'secretaria'),
       ('Área de Compras', 'secretaria'),
       ('Área de Comunicación Institucional', 'secretaria'),
       ('Informática Educativa', 'secretaria')
     ) AS v(nombre, tipo)
    WHERE NOT EXISTS (SELECT 1 FROM areas)`,

  // (versión 12) Cuánto dura un examen final de cada carrera si no se dice otra
  // cosa. En Guía de Turismo es media hora: las mesas ya cargadas que faltan
  // tomar y duran la hora que se proponía antes se ajustan, una sola vez. Va
  // después de cargar las carreras para que valga también en una base nueva.
  `DO $$
   DECLARE guia INTEGER; cuantos INTEGER;
   BEGIN
     IF NOT EXISTS (
       SELECT 1 FROM information_schema.columns
        WHERE table_schema = current_schema() AND table_name = 'areas' AND column_name = 'examen_minutos'
     ) THEN
       ALTER TABLE areas ADD COLUMN examen_minutos INTEGER NOT NULL DEFAULT 60 CHECK (examen_minutos BETWEEN 30 AND 240);
       UPDATE areas SET examen_minutos = 30 WHERE nombre = 'TU en Guía de Turismo' RETURNING id INTO guia;
       UPDATE ocurrencias o SET hora_fin = o.hora_inicio + INTERVAL '30 minutes', updated_at = NOW()
         FROM asignaciones a
        WHERE a.id = o.asignacion_id AND a.area_id = guia
          AND o.examen AND o.fecha >= CURRENT_DATE AND o.hora_fin - o.hora_inicio = INTERVAL '1 hour';
       GET DIAGNOSTICS cuantos = ROW_COUNT;
       UPDATE asignaciones SET hora_fin = hora_inicio + INTERVAL '30 minutes', updated_at = NOW()
        WHERE area_id = guia AND examen AND fecha_inicio >= CURRENT_DATE AND hora_fin - hora_inicio = INTERVAL '1 hour';
       IF cuantos > 0 THEN
         INSERT INTO registro (usuario, accion, objeto, area_id, detalle)
         VALUES ('PUERTA', 'modificar', 'examen', guia,
                 'Los exámenes de Guía de Turismo pasaron de una hora a media hora: se ajustaron ' || cuantos || ' ya cargados.');
       END IF;
     END IF;
   END $$`,

  // Cuántos vocales lleva cada mesa, además de quien preside. En Gastronomía son
  // dos, por cómo se toman sus exámenes. De acá sale a qué mesas les faltan
  // vocales (src/lib/vocalias.ts).
  `DO $$
   BEGIN
     IF NOT EXISTS (
       SELECT 1 FROM information_schema.columns
        WHERE table_schema = current_schema() AND table_name = 'areas' AND column_name = 'vocales'
     ) THEN
       ALTER TABLE areas ADD COLUMN vocales INTEGER NOT NULL DEFAULT 1 CHECK (vocales BETWEEN 1 AND 3);
       UPDATE areas SET vocales = 2 WHERE nombre = 'TU en Gastronomía';
     END IF;
   END $$`,

  // (versión 14) Los avisos de las mesas de examen que una carrera ya tuvo en
  // cuenta y decidió dejar así. `clave` dice de qué mesas es y cómo estaban: si
  // algo cambia, es otro aviso (src/lib/avisos.ts). Se van con la mesa.
  `CREATE TABLE IF NOT EXISTS avisos_vistos (
     clave         TEXT NOT NULL,
     area_id       INTEGER NOT NULL REFERENCES areas(id) ON DELETE CASCADE,
     asignacion_id INTEGER NOT NULL REFERENCES asignaciones(id) ON DELETE CASCADE,
     con_id        INTEGER REFERENCES asignaciones(id) ON DELETE CASCADE,
     usuario       TEXT NOT NULL,
     momento       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
     PRIMARY KEY (clave, area_id)
   )`,

  // Las pocas materias que alcanzó a tener el prototipo. Cada carrera completa
  // su lista desde Administración → Materias.
  `INSERT INTO materias (area_id, nombre)
   SELECT a.id, v.nombre
     FROM (VALUES
       ('TU en Guardaparque', 'Administración y planificación de áreas protegidas I'),
       ('TU en Guardaparque', 'Administración y planificación de áreas protegidas II'),
       ('TU en Guardaparque', 'Biodiversidad I'),
       ('TU en Guardaparque', 'Biodiversidad II'),
       ('TU en Hotelería', 'Alimentos y bebidas 1: gestión'),
       ('TU en Hotelería', 'Alimentos y bebidas 2: servicios'),
       ('TU en Hotelería', 'Bebidas'),
       ('TU en Gastronomía', 'Cocina internacional'),
       ('TU en Guía de Turismo', 'Espacio Turístico Cordobés')
     ) AS v(area, nombre)
     JOIN areas a ON a.nombre = v.area
    WHERE NOT EXISTS (SELECT 1 FROM materias)`,

  // Solo los feriados seguros: los inamovibles y los que dependen de la
  // Pascua. Los trasladables, los puentes y los recesos se cargan a mano
  // cuando salga el decreto o el calendario académico.
  `INSERT INTO feriados (fecha, nombre, tipo)
   SELECT v.fecha::date, v.nombre, 'nacional'
     FROM (VALUES
       ('2026-12-25', 'Navidad'),
       ('2027-01-01', 'Año Nuevo'),
       ('2027-02-08', 'Carnaval'),
       ('2027-02-09', 'Carnaval'),
       ('2027-03-24', 'Día Nacional de la Memoria por la Verdad y la Justicia'),
       ('2027-03-26', 'Viernes Santo'),
       ('2027-04-02', 'Día del Veterano y de los Caídos en la Guerra de Malvinas'),
       ('2027-05-01', 'Día del Trabajador'),
       ('2027-05-25', 'Día de la Revolución de Mayo'),
       ('2027-06-20', 'Paso a la Inmortalidad del Gral. Manuel Belgrano'),
       ('2027-07-09', 'Día de la Independencia'),
       ('2027-12-08', 'Inmaculada Concepción de María'),
       ('2027-12-25', 'Navidad')
     ) AS v(fecha, nombre)
    WHERE NOT EXISTS (SELECT 1 FROM feriados)`,
];
