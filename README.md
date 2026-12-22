# PUERTA

Plataforma Unificada de Espacios, Reservas, Trazabilidad y Aulas de la Facultad de Turismo y Ambiente (UPC). Hecho en DITI.

Asignación y consulta de aulas de la Facultad de Turismo y Ambiente (Universidad
Provincial de Córdoba). Reemplaza al prototipo hecho en Create Anything (agosto
de 2025), cuyo export crudo quedó en `../anything/` como respaldo.

## Qué hace

- **Asignar aula** (con contraseña): una fecha suelta o una serie semanal
  («todos los martes y viernes del 1/3 al 10/7, de 8 a 10»). Los feriados se
  saltean solos. Si el aula está ocupada en alguna de las fechas, no se carga
  nada y dice con qué choca.
- **Disponibilidad** (pública): qué aulas están libres en una fecha, o todas las
  semanas de un período, con capacidad mínima.
- **Agenda** (pública): el edificio en un día (una fila por aula), la semana de
  un aula tipo calendario, y la lista de asignaciones con filtros.
- **Detalle de una asignación**: mover una sola fecha a otra aula u horario,
  suspenderla, reactivarla, editar la serie desde una fecha en adelante, o
  eliminarla.
- **Pantalla** (`/pantalla`): para el televisor de la entrada. Lo que queda del
  día, letra grande. Se refresca sola cada minuto y pasa de página cada 15 s sin
  usar JavaScript.
- **Administración**: aulas, carreras y áreas (con su coordinador o
  responsable), materias (se pegan de a muchas, una por renglón), feriados y
  recesos, y la contraseña.

## La regla de oro

Dos usos del mismo aula no se pueden pisar. Lo revisa la app para dar un
mensaje claro, y además lo garantiza la base con una restricción `EXCLUDE`
sobre `ocurrencias` (ver `src/lib/schema-statements.mjs`), así que vale aunque
dos personas carguen al mismo tiempo. Una clase de 8 a 10 y otra de 10 a 12 no
chocan.

## Cómo está armada

- Next.js 15 (App Router) + Tailwind + Neon (Postgres). Mismo esquema que
  Gestión de Exámenes.
- Cada asignación guarda su aula y horario habituales; cada fecha concreta es
  una fila de `ocurrencias`. Por eso se puede mover o suspender una sola fecha.
- Fechas y horas viajan siempre como texto (`AAAA-MM-DD`, `HH:MM`) y «hoy» se
  calcula en hora de Córdoba (`src/lib/fechas.ts`): Vercel corre en UTC.
- **La base se crea y se migra sola** en el primer pedido (`src/lib/schema.ts`).
  Al cambiar `SCHEMA_STATEMENTS` hay que subir `SCHEMA_VERSION`.
- **La contraseña vive en la base.** `ADMIN_PASSWORD` solo siembra la primera;
  después se cambia desde Administración → Contraseña. Si se olvida:
  `DELETE FROM app_config WHERE key = 'admin_password_hash';` en el editor SQL de
  Neon, y vuelve a sembrarse desde `ADMIN_PASSWORD`.
- Las acciones de servidor exigen la sesión de administración por su cuenta
  (`exigirAdmin()`): esconder botones no alcanza.
- Casi todo funciona sin JavaScript (filtros y avisos viajan en la dirección).
  El formulario de asignación sí lo necesita.

## Trabajar en la computadora

```powershell
copy .env.example .env.local
npm install
npm run dev
```

Con `DATABASE_URL=pglite://.pgdata` levanta un Postgres embebido (PGlite) en la
carpeta `.pgdata`, sin Neon ni internet. Para empezar de cero, borrar `.pgdata`.
No correr `next build` con el servidor de desarrollo andando.

## Publicar en Vercel

1. Subir el repo a GitHub y crear el proyecto en Vercel.
2. En el proyecto: Storage → Neon (crea la base y carga `DATABASE_URL`).
3. Variables de entorno: `ADMIN_PASSWORD` (Production), la clave inicial.
4. Desplegar y entrar una vez: la primera visita crea las tablas y carga aulas,
   carreras, materias y feriados.

## Pendiente de cargar a mano

- Las materias de cada carrera (vienen solo las 9 del prototipo).
- Coordinadores de cada carrera (Administración → Carreras y áreas).
- Capacidad del Aula 108 y de la Sala de situación (están en 0 = sin dato).
- Feriados trasladables, puentes y recesos de 2027: vienen cargados solo los
  inamovibles y los que dependen de la Pascua.
