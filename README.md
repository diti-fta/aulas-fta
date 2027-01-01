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
- **Exámenes** (con contraseña, `/mesas`): las mesas de examen de cada carrera.
  Se cargan una por una o desde un Excel, se revisan y la coordinación las
  publica. El buscador filtra mientras se escribe, por fecha, hora, aula,
  docente, materia, comisión o año (`src/lib/buscar-mesas.ts`). Con «Todas las
  carreras» se miran juntas las que maneja la cuenta; publicar, cargar o borrar
  se hace en cada una.
- **Vocalías** (con contraseña, `/mesas/vocalias`): cuántas mesas preside y en
  cuántas es vocal cada docente, para repartirlas de manera equilibrada. Es solo para
  mirar.
- **Opciones para una mesa** (con contraseña, `/mesas/opciones`): si alguien está
  citado en dos aulas, falta un vocal o a un docente le tocan de más, a quién
  poner de vocal y a qué hora mover la mesa (`src/lib/opciones.ts`). Mira las
  mesas de todas las carreras y las clases. De vocal solo sugiere a docentes de
  la misma carrera. La coordinación elige y confirma: nada cambia solo.
- **Dejar así un aviso**: cualquier aviso de una mesa que ya se tuvo en cuenta
  sale de la lista con «Dejar así», y vuelve solo si cambia el día, la hora, el
  aula o los docentes (`src/lib/avisos.ts`). Queda anotado quién lo decidió y se
  puede volver a mostrar. Entre dos carreras, cada una decide por la suya.
- **Propuesta a los docentes** (`/mesas/propuesta`): cada docente recibe por
  correo sus mesas y las acepta o pide un cambio, sin tener cuenta en la app.
- **Exámenes finales** (pública, `/examenes`): lo que publicó cada carrera, por
  llamado, con versión para imprimir.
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

La única excepción son los exámenes finales (casilla «Examen final»): la misma
mesa suele tomar varias materias a la vez, así que dos exámenes pueden compartir
el aula. Una clase no puede pisarse con nada, tampoco con un examen.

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

## Exámenes finales

Una mesa de examen es una asignación común con la casilla «Examen final»: ocupa
su aula y se modifica en su ficha. `docente` es quien preside y `acompanantes`,
los vocales. Si no se dice otra cosa dura lo que indica su carrera en
Administración → Carreras y áreas (`areas.examen_minutos`: una hora; en Guía de
Turismo, media). El mínimo es media hora; para lo demás, una hora. El resto está
en `src/lib/mesas.ts` y `src/lib/turnos.ts`:

- Los **turnos** y sus **llamados** (Administración → Turnos de examen) son del
  calendario académico, iguales para todas las carreras. Cada mesa queda en su
  llamado por la fecha.
- Cada carrera **publica** sus mesas de un turno todas juntas. Hasta entonces, el
  aula está reservada pero los estudiantes no las ven en ningún lado. Las de un
  turno **especial** (mayo, septiembre) no se publican nunca.
- La vista de estudiantes **filtra por comisión** sin esconder materias: si una no
  tiene mesa para la comisión elegida (los idiomas de la A a la G, los grupos de
  cocina del 1 al 6), aparecen todas las suyas. Se ofrecen las comisiones de la
  división que usan más materias (`comisionesPrincipales` en `src/lib/clases.ts`).
- El **Excel** se revisa antes de cargar y nada se duplica: se puede corregir y
  subir entero otra vez. Lo que ya está cargado no se modifica desde el Excel.
  Se lee y se escribe con `src/lib/xlsx.ts`, sin dependencias.
- Los **avisos** se separan por gravedad (`TipoDeAviso` en `src/lib/mesas.ts`): un
  docente citado en dos aulas a la misma hora va en rojo; si una mesa empieza
  antes de que termine la otra, plegado; los datos que faltan, en amarillo; dos
  mesas que comparten el aula, plegadas, porque es lo habitual.
  Ninguno impide publicar.
- El reparto de **vocalías** (`src/lib/vocalias.ts`) no tiene una meta fija: a cada
  docente se lo compara con lo que le tocaría si las que hay se repartieran en
  proporción a lo que preside cada uno, sumando todas las carreras. Las mesas que
  toma juntas (misma hora y aula) cuentan como una. Un nombre que puede ser de más
  de un docente se cuenta aparte hasta que la coordinación lo aclare. Cuántos
  vocales lleva cada mesa está en `areas.vocales`: uno; en Gastronomía, dos.
- Las listas de mesas tienen nombres de docentes: no van al repositorio.

## Propuesta a los docentes

La coordinación manda a cada docente un correo con sus mesas y un enlace propio
(`/propuesta/<número>.<firma>`). El docente entra con su cuenta de Google de la
universidad (solo se lee el correo), acepta o pide un cambio, y cada respuesta
queda en `propuesta_respuestas` con el día, la hora y la cuenta. Nunca se pisa
una respuesta: si pasa algo después, se agrega otra.

- Una respuesta vale para el día y el horario que tenía la mesa. Si cambian, hay
  que pedir otra; si cambia solo el aula, no.
- Los cambios no se informan solos, por si la coordinación todavía está
  acomodando mesas: `propuestas.avisadas` guarda qué sabe cada docente de cada
  mesa y, si ya no coincide, la ficha de la mesa y la propuesta ofrecen
  informárselo. Tiene que responder de nuevo si cambió el día o la hora, o si lo
  sumaron. Si cambiaron los demás integrantes, o él ya no la toma, solo se entera.
- Quién es cada nombre de las mesas sale del listado de Administración →
  Docentes (`src/lib/docentes.ts`). Lo dudoso lo aclara la coordinación, y a
  quien es de afuera de la facultad no se le escribe.
- Con un correo que no es @upc.edu.ar no se puede confirmar la cuenta: alcanza
  el enlace, y queda anotado así.
- Los correos salen con la API de Gmail desde la cuenta conectada en
  Administración → Google Calendar. Hace falta la API habilitada en el proyecto
  de Google Cloud y volver a conectar para dar el permiso.
- **Arranca en modo de prueba**: hasta que la administración total lo habilite
  en Administración → Docentes, todo correo que no vaya a la dirección de prueba
  se rechaza (`enviarCorreo`, en `src/lib/correo.ts`).

El listado de docentes no va al repo, que es público.

## Copias de seguridad

El plan gratuito de Neon solo permite volver unas horas atrás. Una tarea de
Vercel (`vercel.json`, 3 de la mañana de Córdoba) llama a `/api/respaldo`, que
guarda todas las tablas en un `.json.gz` en el Drive de la cuenta de Google
conectada, carpeta «PUERTA - Copias de seguridad» (permiso `drive.file`; la
Drive API tiene que estar habilitada en el proyecto de Google Cloud). Se ve el
estado en Administración → Google Calendar.

Para recuperar, bajar la copia, generar el SQL y pegarlo en el editor de la
base. No guardar la copia ni el SQL en el repositorio.

```powershell
node scripts/restaurar.mjs copia.json.gz --asignaciones=12,15 > restaurar.sql
```

Sin `--asignaciones` vuelve todo lo que falte (también lo borrado adrede); con
`--completa` vacía la base y la deja como estaba en la copia.

Después de recuperar hay que guardar cualquier cosa desde la app: los estudiantes
y la pantalla siguen viendo lo guardado en caché hasta que algo cambie.

## Cuota gratuita y caché

Neon se apaga sola a los 5 minutos sin uso y el plan gratuito da 100 horas de
cómputo por mes. Para que las visitas no la tengan siempre prendida, `/clases`,
`/examenes` y `/pantalla` leen de la caché de Next (`src/lib/consulta.ts`), que
se vacía con cada cambio guardado desde la app (`src/lib/cache.ts`). Una acción
nueva que escriba en la base tiene que pasar por `ejecutar` o llamar a
`avisarCambio`. Vercel cuenta lo que se lee de la caché de a 8 KB, un millón de
lecturas por mes entre todos los proyectos de la cuenta.

## Dentro del aula de E-ducativa

La app se puede usar adentro del aula, en un iframe. En el aula, agregar un
«Objeto 2.0» y pegar:

```html
<iframe src="https://aulas-fta.vercel.app/agenda" title="PUERTA" style="width:100%;height:85vh;min-height:600px;border:0" allow="clipboard-write; web-share"></iframe>
```

Solo puede embeberla el aula de la FTA: la lista está en `next.config.mjs`
(`PUEDEN_EMBEBER`). Si el aula cambia de dirección, hay que cambiarla ahí.

La sesión que se abre en el aula es aparte (cookie «Partitioned», en
`src/lib/auth.ts`) y vale solo ahí. Si el navegador no deja guardarla, el
ingreso ofrece abrir la app en una pestaña completa.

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
