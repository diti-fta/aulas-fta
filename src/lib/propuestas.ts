import { cookies } from "next/headers";
import { sql } from "@/lib/db";
import { ensureSchema } from "@/lib/schema";
import { abrirSello, sellar } from "@/lib/auth";
import { mesasDeTurno, type Ocurrencia } from "@/lib/datos";
import { claveDeNombre, listarDocentes, nombresEnMesas, type NombreEnMesas } from "@/lib/docentes";
import { nombreCorto } from "@/lib/clases";
import { capitalizar, fechaLarga, hoy } from "@/lib/fechas";
import { nombreDeMesa, personasDe } from "@/lib/mesas";
import { botonDeCorreo, enviarCorreo, escaparHtml, tarjetaDeCorreo } from "@/lib/correo";
import { ErrorGoogle, origen } from "@/lib/google";

/**
 * La propuesta de mesas a los docentes: la coordinación manda a cada uno un
 * correo con sus mesas y un enlace propio; el docente acepta o pide un cambio,
 * mesa por mesa, y queda la constancia.
 */

export type Propuesta = {
  id: number;
  turno_id: number;
  area_id: number;
  docente_id: number | null;
  nombre: string;
  email: string;
  prueba: boolean;
  responder_a: string | null;
  enviado_ms: number | null;
  recordado_ms: number | null;
  visto_ms: number | null;
  error: string | null;
  /** Lo que el docente sabe de cada mesa, por asignación. */
  avisadas: Record<string, Sabida> | null;
};

/** Cómo era una mesa la última vez que se le escribió al docente, o cuando respondió. */
export type Sabida = { cuando: string; mesa: string | null; docente: string | null; acompanantes: string | null };

export type Respuesta = {
  id: number;
  propuesta_id: number;
  asignacion_id: number | null;
  mesa: string;
  fecha: string;
  hora_inicio: string;
  hora_fin: string;
  acepta: boolean;
  motivo: string | null;
  identidad: string | null;
  momento_ms: number;
  resuelto_ms: number | null;
  resuelto_por: string | null;
  resolucion: string | null;
};

const COLUMNAS_PROPUESTA = `id, turno_id, area_id, docente_id, nombre, email, prueba, responder_a, error, avisadas,
  (EXTRACT(EPOCH FROM enviado_at) * 1000)::float8 AS enviado_ms,
  (EXTRACT(EPOCH FROM recordado_at) * 1000)::float8 AS recordado_ms,
  (EXTRACT(EPOCH FROM visto_at) * 1000)::float8 AS visto_ms`;

export async function propuestasDe(turnoId: number, areaId: number): Promise<Propuesta[]> {
  await ensureSchema();
  return (await sql(
    `SELECT ${COLUMNAS_PROPUESTA} FROM propuestas WHERE turno_id = $1 AND area_id = $2 ORDER BY nombre, id`,
    [turnoId, areaId]
  )) as Propuesta[];
}

export async function propuestaPorId(id: number): Promise<Propuesta | null> {
  await ensureSchema();
  const [fila] = (await sql(`SELECT ${COLUMNAS_PROPUESTA} FROM propuestas WHERE id = $1`, [id])) as Propuesta[];
  return fila ?? null;
}

/** Las respuestas de esas propuestas, de la primera a la última. */
export async function respuestasDe(propuestas: { id: number }[]): Promise<Respuesta[]> {
  if (propuestas.length === 0) return [];
  return (await sql(
    `SELECT id, propuesta_id, asignacion_id, mesa, acepta, motivo, identidad, resuelto_por, resolucion,
            to_char(fecha, 'YYYY-MM-DD') AS fecha, to_char(hora_inicio, 'HH24:MI') AS hora_inicio,
            to_char(hora_fin, 'HH24:MI') AS hora_fin,
            (EXTRACT(EPOCH FROM momento) * 1000)::float8 AS momento_ms,
            (EXTRACT(EPOCH FROM resuelto_at) * 1000)::float8 AS resuelto_ms
       FROM propuesta_respuestas WHERE propuesta_id = ANY($1::int[]) ORDER BY id`,
    [propuestas.map((p) => p.id)]
  )) as Respuesta[];
}

export async function plazoDe(turnoId: number, areaId: number): Promise<string | null> {
  await ensureSchema();
  const [fila] = (await sql`
    SELECT to_char(plazo_docentes, 'YYYY-MM-DD') AS plazo FROM turno_areas WHERE turno_id = ${turnoId} AND area_id = ${areaId}
  `) as { plazo: string | null }[];
  return fila?.plazo ?? null;
}

/* ====================================================================== */
/* Cómo está cada mesa para un docente                                     */
/* ====================================================================== */

/**
 * - «pendiente»: no respondió, o la coordinación le contestó y tiene que volver a responder;
 * - «aceptada»;
 * - «cambio»: pidió un cambio y la coordinación todavía no lo resolvió;
 * - «distinta»: había respondido, pero después la mesa cambió de día u hora.
 */
export type EstadoDeMesa = "pendiente" | "aceptada" | "cambio" | "distinta";

export type MesaDeDocente = {
  mesa: Ocurrencia;
  preside: boolean;
  estado: EstadoDeMesa;
  respuesta: Respuesta | null;
  /** Lo que pasó después de su último correo y falta informarle. */
  novedad: {
    /** Se sumó a la mesa. */
    nueva: boolean;
    /** El día y la hora que conoce (`versionDe`), si cambiaron. */
    cuando: string | null;
    /** Quiénes la tomaban, si cambiaron. No hace falta que responda de nuevo. */
    integrantes: string | null;
  } | null;
};

/** Una mesa que el docente cree que toma, y ya no: lo sacaron, se suspendió o se eliminó. */
export type Salida = { asignacion_id: number; mesa: string };

/** Lo que se compromete: el día y el horario. El aula puede cambiar. */
export const versionDe = (m: { fecha: string; hora_inicio: string; hora_fin: string }) =>
  `${m.fecha} ${m.hora_inicio}-${m.hora_fin}`;

/** «el miércoles 3 de marzo, de 20:00 a 21:00», de una `versionDe`. */
export function cuandoEra(version: string): string {
  const [fecha, horas] = version.split(" ");
  return `el ${fechaLarga(fecha)}, de ${horas.replace("-", " a ")}`;
}

type Nombres = Map<string, NombreEnMesas>;

/** Si son las mismas personas, aunque estén escritas distinto o en otro orden. */
function mismas(a: string | null, b: string | null, nombres: Nombres): boolean {
  const quienes = (campo: string | null) =>
    new Set(personasDe(campo).map((p) => nombres.get(claveDeNombre(p))?.docente?.id ?? claveDeNombre(p)));
  const [x, y] = [quienes(a), quienes(b)];
  return x.size === y.size && [...x].every((q) => y.has(q));
}

function novedadDe(p: Propuesta | null, mesa: Ocurrencia, ultima: Respuesta | undefined, nombres: Nombres): MesaDeDocente["novedad"] {
  if (!p?.enviado_ms) return null;
  // Sin el dato (una copia de seguridad vieja), se compara solo con lo que respondió.
  const sabia = p.avisadas?.[mesa.asignacion_id];
  if (!sabia && p.avisadas) return { nueva: true, cuando: null, integrantes: null };
  const antes = sabia?.cuando ?? (ultima ? versionDe(ultima) : null);
  const cuando = antes !== null && antes !== versionDe(mesa) ? antes : null;
  const integrantes =
    sabia && !(mismas(sabia.docente, mesa.docente, nombres) && mismas(sabia.acompanantes, mesa.acompanantes, nombres))
      ? [...personasDe(sabia.docente).map((x) => `${x} (preside)`), ...personasDe(sabia.acompanantes)].join("; ") || "nadie"
      : null;
  return cuando || integrantes ? { nueva: false, cuando, integrantes } : null;
}

/** Las mesas que le comunicaron y ya no toma. Las que ya pasaron no importan. */
function salidasDe(docenteId: number | null, p: Propuesta | null, mesas: Ocurrencia[], nombres: Nombres): Salida[] {
  if (docenteId === null || !p?.enviado_ms || !p.avisadas) return [];
  // Si hay un nombre sin aclarar que puede ser el suyo, no se sabe si salió.
  const quizasSea = (campo: string | null) =>
    personasDe(campo).some((x) => {
      const n = nombres.get(claveDeNombre(x));
      return n?.docente?.id === docenteId || n?.candidatos.some((d) => d.id === docenteId);
    });
  return Object.entries(p.avisadas)
    .filter(([id, s]) => {
      const mesa = mesas.find((m) => m.asignacion_id === Number(id) && m.estado === "activa");
      return s.cuando.slice(0, 10) >= hoy() && !(mesa && (quizasSea(mesa.docente) || quizasSea(mesa.acompanantes)));
    })
    .map(([id, s]) => ({ asignacion_id: Number(id), mesa: s.mesa ?? `La mesa que era ${cuandoEra(s.cuando)}` }));
}

/** Para sumar a `avisadas` lo que el docente acaba de recibir o de responder. */
export const loQueSabe = (mesas: Ocurrencia[]) =>
  JSON.stringify(
    Object.fromEntries(
      mesas.map((m): [number, Sabida] => [
        m.asignacion_id,
        { cuando: versionDe(m), mesa: descripcionDeMesa(m), docente: m.docente, acompanantes: m.acompanantes },
      ])
    )
  );

function estadoDe(mesa: Ocurrencia, ultima: Respuesta | undefined): EstadoDeMesa {
  if (!ultima) return "pendiente";
  if (versionDe(ultima) !== versionDe(mesa)) return "distinta";
  if (ultima.acepta) return "aceptada";
  return ultima.resuelto_ms === null ? "cambio" : "pendiente";
}

/** Las mesas de un docente en una carrera, con lo que respondió en esa propuesta. */
export function mesasDelDocente(
  docenteId: number | null,
  mesas: Ocurrencia[],
  nombres: Nombres,
  respuestas: Respuesta[],
  propuesta: Propuesta | null
): MesaDeDocente[] {
  if (docenteId === null) return [];
  const esEl = (campo: string | null) =>
    personasDe(campo).some((p) => nombres.get(claveDeNombre(p))?.docente?.id === docenteId);
  return mesas
    .filter((m) => m.estado === "activa" && (esEl(m.docente) || esEl(m.acompanantes)))
    .map((mesa) => {
      const respuesta = respuestas.findLast((r) => r.asignacion_id === mesa.asignacion_id);
      return {
        mesa,
        preside: esEl(mesa.docente),
        estado: estadoDe(mesa, respuesta),
        respuesta: respuesta ?? null,
        novedad: novedadDe(propuesta, mesa, respuesta, nombres),
      };
    });
}

export const faltaResponder = (m: MesaDeDocente) => m.estado === "pendiente" || m.estado === "distinta";

/** Hay algo para informarle que, además, tiene que aceptar: otro día u horario, o una mesa nueva. */
export const cambioParaResponder = (m: MesaDeDocente) =>
  faltaResponder(m) && m.novedad !== null && (m.novedad.nueva || m.novedad.cuando !== null);

/** «Bebidas (com. A), lunes 15 de febrero, 14:00 a 15:00», para la constancia. */
export const descripcionDeMesa = (m: Ocurrencia) =>
  `${nombreDeMesa(m)}, ${fechaLarga(m.fecha, true)}, ${m.hora_inicio} a ${m.hora_fin}`;

/* ====================================================================== */
/* El enlace y quién lo abre                                               */
/* ====================================================================== */

export const tokenDe = (p: { id: number }) => sellar("propuesta", String(p.id));

export async function propuestaDelToken(token: string): Promise<Propuesta | null> {
  const id = await abrirSello("propuesta", token);
  return id && /^\d{1,9}$/.test(id) ? propuestaPorId(Number(id)) : null;
}

export const DOMINIO = "@upc.edu.ar";
/** Con una cuenta de la universidad se confirma quién es con Google. Con otra, alcanza el enlace. */
export const pideGoogle = (p: { email: string }) => p.email.endsWith(DOMINIO);

/** Mientras va y vuelve de Google: el «state» y el enlace al que tiene que volver. */
export const COOKIE_ESTADO_DOCENTE = "puerta_docente_estado";
const COOKIE_DOCENTE = "puerta_docente";
const HORAS_DOCENTE = 12;

/** Recuerda por unas horas con qué cuenta de Google entró. */
export async function recordarDocente(email: string, segura: boolean): Promise<void> {
  const vence = Date.now() + HORAS_DOCENTE * 3_600_000;
  (await cookies()).set(COOKIE_DOCENTE, await sellar("docente", `${email}|${vence}`), {
    httpOnly: true,
    sameSite: "lax",
    secure: segura,
    path: "/propuesta",
    maxAge: HORAS_DOCENTE * 3600,
  });
}

/** La cuenta con la que entró, si entró. Sirve en las páginas de /propuesta. */
export async function docenteQueEntro(): Promise<string | null> {
  const [email, vence] = ((await abrirSello("docente", (await cookies()).get(COOKIE_DOCENTE)?.value)) ?? "").split("|");
  return email && Number(vence) > Date.now() ? email : null;
}

/* ====================================================================== */
/* Los correos                                                             */
/* ====================================================================== */

const celda = "padding:12px 0;border-top:1px solid #e4e4e7;vertical-align:top";

function filaDeMesa({ mesa, preside, estado, respuesta, novedad }: MesaDeDocente): { html: string; texto: string } {
  const otros = personasDe(mesa.docente, mesa.acompanantes).join("; ");
  const cuando = `${capitalizar(fechaLarga(mesa.fecha))}, de ${mesa.hora_inicio} a ${mesa.hora_fin}`;
  const era = novedad?.cuando ?? (estado === "distinta" && respuesta ? versionDe(respuesta) : null);
  const antes =
    [
      novedad?.nueva && "Es una mesa nueva.",
      era && `Cambió: antes era ${cuandoEra(era)}.`,
      novedad?.integrantes && `Cambiaron los integrantes. Antes: ${novedad.integrantes}.`,
      novedad && estado === "aceptada" && "Ya la aceptaste: no tenés que responder de nuevo.",
      novedad && estado === "cambio" && "Tu pedido de cambio sigue en pie.",
    ]
      .filter(Boolean)
      .join(" ") || null;
  return {
    html: `<tr><td style="${celda}"><strong>${escaparHtml(cuando)}</strong><br>${escaparHtml(nombreDeMesa(mesa))}<br><span style="color:#52525b;font-size:13px">${escaparHtml(mesa.aula)} · ${preside ? "Presidís la mesa" : "Integrás la mesa"} · ${escaparHtml(otros)}</span>${antes ? `<br><span style="color:#b45309;font-size:13px">${escaparHtml(antes)}</span>` : ""}</td></tr>`,
    texto: `- ${cuando}: ${nombreDeMesa(mesa)}. ${mesa.aula}. ${preside ? "Presidís la mesa" : "Integrás la mesa"}. Integrantes: ${otros}.${antes ? ` ${antes}` : ""}`,
  };
}

const filaDeSalida = ({ mesa }: Salida) => ({
  html: `<tr><td style="${celda}"><strong style="color:#b45309">Ya no tenés que presentarte en esta mesa</strong><br><span style="color:#52525b">${escaparHtml(mesa)}</span></td></tr>`,
  texto: `- Ya no tenés que presentarte en esta mesa: ${mesa}.`,
});

const tablaDeMesas = (filas: { html: string }[]) =>
  `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:16px;font-size:15px;line-height:1.45">${filas.map((f) => f.html).join("")}</table>`;

const parrafo = (t: string) => `<p style="margin:0 0 12px">${escaparHtml(t)}</p>`;

export type MotivoDeCorreo = "propuesta" | "recordatorio" | "resolucion" | "cambio";

type Contexto = { carrera: string; turno: string; plazo: string | null };

/**
 * Manda a un docente sus mesas y anota cuándo salió, o por qué no. Devuelve si
 * salió. No tira errores: el de uno no frena a los demás.
 */
export async function mandarPropuesta(
  p: Propuesta,
  mesas: MesaDeDocente[],
  ctx: Contexto,
  motivo: MotivoDeCorreo,
  salidas: Salida[] = []
): Promise<boolean> {
  const url = `${await origen()}/propuesta/${await tokenDe(p)}`;
  const limite = ctx.plazo ? ` antes de que termine el ${fechaLarga(ctx.plazo)}` : "";
  const cuantas = mesas.length + salidas.length;
  const nuevas = salidas.length === 0 && mesas.every((m) => m.novedad?.nueva);
  // Con el plazo vencido solo salen avisos que no piden una respuesta.
  const responde = mesas.some(faltaResponder) && !(ctx.plazo && ctx.plazo < hoy());
  const filas = [...mesas.map(filaDeMesa), ...salidas.map(filaDeSalida)];
  const intro = {
    propuesta: [
      `La coordinación de ${ctx.carrera} propone estas fechas para tus mesas de examen de ${ctx.turno.toLowerCase()}.`,
      `Revisalas y respondé${limite}: podés aceptar cada una o pedir un cambio.`,
    ],
    recordatorio: [
      `Todavía faltan tus respuestas sobre estas mesas de examen de ${ctx.turno.toLowerCase()}, de ${ctx.carrera}.`,
      `Respondé${limite}, por favor: podés aceptar cada una o pedir un cambio.`,
    ],
    resolucion: [
      `La coordinación de ${ctx.carrera} contestó tu pedido de cambio. La mesa sigue en la fecha propuesta.`,
      ...mesas.flatMap((m) => (m.respuesta?.resolucion ? [`Te escribió: «${m.respuesta.resolucion}»`] : [])),
      `Entrá para decir si la aceptás${limite}.`,
    ],
    cambio: [
      nuevas
        ? `La coordinación de ${ctx.carrera} te propone ${mesas.length === 1 ? "una mesa de examen más" : `${mesas.length} mesas de examen más`}, de ${ctx.turno.toLowerCase()}.`
        : `La coordinación de ${ctx.carrera} cambió ${cuantas === 1 ? "una de tus mesas" : `${cuantas} de tus mesas`} de examen de ${ctx.turno.toLowerCase()}.`,
      responde ? `Respondé${limite}, por favor: podés aceptar o pedir otro cambio.` : "No hace falta que respondas.",
    ],
  }[motivo];
  const cuenta = pideGoogle(p)
    ? `Vas a entrar con tu cuenta de la universidad${responde ? ", así queda registrado que respondiste vos" : ""}.`
    : "El enlace es personal: no lo reenvíes.";
  const saludo = `Hola, ${p.nombre}:`;
  const pie = `Este correo salió a pedido de la coordinación de ${ctx.carrera}. Si lo respondés, le llega a ella.${p.prueba ? " ES UNA PRUEBA: no se le escribió a ningún docente." : ""}`;
  const titulo = {
    propuesta: "Tus mesas de examen",
    recordatorio: "Falta tu respuesta",
    resolucion: "Respuesta a tu pedido de cambio",
    cambio: nuevas
      ? cuantas === 1 ? "Se sumó una mesa de examen" : "Se sumaron mesas de examen"
      : cuantas === 1 ? "Cambió una de tus mesas" : "Cambiaron tus mesas",
  }[motivo];

  let error: string | null = null;
  try {
    await enviarCorreo({
      para: p.email,
      responderA: p.responder_a,
      asunto: `${p.prueba ? "[Prueba] " : ""}${titulo}: ${ctx.carrera}, ${ctx.turno.toLowerCase()}`,
      html: tarjetaDeCorreo(
        titulo,
        `${ctx.carrera} · ${ctx.turno}`,
        [saludo, ...intro].map(parrafo).join("") +
          tablaDeMesas(filas) +
          botonDeCorreo(responde ? "Ver y responder" : "Ver mis mesas", url) +
          `<p style="margin:0;font-size:13px;color:#52525b">${escaparHtml(cuenta)}</p>`,
        pie
      ),
      texto: [saludo, "", ...intro, "", ...filas.map((f) => f.texto), "", `${responde ? "Para responder" : "Para ver tus mesas"}: ${url}`, cuenta, "", pie].join("\n"),
    });
  } catch (e) {
    if (!(e instanceof ErrorGoogle)) console.error("Propuesta a docentes", e);
    error = e instanceof ErrorGoogle ? e.message : "No se pudo mandar el correo.";
  }
  if (error) await sql`UPDATE propuestas SET error = ${error} WHERE id = ${p.id}`;
  else {
    await sql`
      UPDATE propuestas
         SET error = NULL, enviado_at = COALESCE(enviado_at, NOW()),
             recordado_at = CASE WHEN enviado_at IS NULL THEN NULL ELSE NOW() END,
             avisadas = (COALESCE(avisadas, '{}'::jsonb) || ${loQueSabe(mesas.map((m) => m.mesa))}::jsonb)
                        - ${salidas.map((s) => String(s.asignacion_id))}::text[]
       WHERE id = ${p.id}
    `;
  }
  return error === null;
}

/** De a pocos a la vez: Gmail frena los envíos muy seguidos. */
export async function mandarVarias(
  lista: { propuesta: Propuesta; mesas: MesaDeDocente[]; salidas?: Salida[] }[],
  ctx: Contexto,
  motivo: MotivoDeCorreo
): Promise<{ salieron: number; fallaron: number }> {
  let salieron = 0;
  const cola = [...lista];
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      for (let x = cola.shift(); x; x = cola.shift()) if (await mandarPropuesta(x.propuesta, x.mesas, ctx, motivo, x.salidas)) salieron += 1;
    })
  );
  return { salieron, fallaron: lista.length - salieron };
}

export type Respondida = { mesa: Ocurrencia; acepta: boolean; motivo: string | null };

/**
 * Lo que respondió recién: una copia para el docente y, si pidió cambios, el
 * aviso a la coordinación. Devuelve si la copia del docente salió.
 */
export async function mandarConstancia(p: Propuesta, respondidas: Respondida[], ctx: Contexto): Promise<boolean> {
  const url = `${await origen()}/propuesta/${await tokenDe(p)}`;
  const renglon = (r: Respondida) => ({
    html: `<tr><td style="${celda}"><strong style="color:${r.acepta ? "#047857" : "#b45309"}">${r.acepta ? "Aceptada" : "Pedido de cambio"}</strong><br>${escaparHtml(capitalizar(descripcionDeMesa(r.mesa)))}${r.motivo ? `<br><span style="color:#52525b">Motivo: ${escaparHtml(r.motivo)}</span>` : ""}</td></tr>`,
    texto: `- ${r.acepta ? "Aceptada" : "Pedido de cambio"}: ${descripcionDeMesa(r.mesa)}.${r.motivo ? ` Motivo: ${r.motivo}` : ""}`,
  });
  const armar = (para: string, responderA: string | null, titulo: string, intro: string, lista: Respondida[], boton: [string, string]) =>
    enviarCorreo({
      para,
      responderA,
      asunto: `${p.prueba ? "[Prueba] " : ""}${titulo}: ${ctx.carrera}, ${ctx.turno.toLowerCase()}`,
      html: tarjetaDeCorreo(
        titulo,
        `${ctx.carrera} · ${ctx.turno}`,
        parrafo(intro) +
          `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:15px;line-height:1.45">${lista.map((r) => renglon(r).html).join("")}</table>` +
          botonDeCorreo(...boton),
        "Guardá este correo: es la constancia de lo que se respondió."
      ),
      texto: [intro, "", ...lista.map((r) => renglon(r).texto), "", `${boton[0]}: ${boton[1]}`].join("\n"),
    });

  const cambios = respondidas.filter((r) => !r.acepta);
  const coordinacion = p.prueba ? p.email : p.responder_a;
  const envios = [
    armar(p.email, p.responder_a, "Recibimos tu respuesta", `Hola, ${p.nombre}: esto es lo que quedó registrado.`, respondidas, ["Ver mis mesas", url]),
    ...(cambios.length > 0 && coordinacion
      ? [
          armar(coordinacion, p.email, `${p.nombre} pidió un cambio`, `${p.nombre} pidió cambiar ${cambios.length === 1 ? "una mesa" : `${cambios.length} mesas`}.`, cambios, [
            "Resolver en PUERTA",
            `${await origen()}/mesas/propuesta?turno=${p.turno_id}&carrera=${p.area_id}`,
          ]),
        ]
      : []),
  ];
  const resultados = await Promise.allSettled(envios);
  for (const r of resultados) {
    // La respuesta ya quedó guardada: que falle el aviso no la deshace.
    if (r.status === "rejected") console.error("Constancia de la propuesta", r.reason);
  }
  return resultados[0].status === "fulfilled";
}

/* ====================================================================== */
/* Todo junto                                                              */
/* ====================================================================== */

/** Todo lo de una carrera en un turno, para la coordinación. */
export async function verConvocatoria(turnoId: number, areaId: number) {
  const [mesas, docentes, propuestas, plazo] = await Promise.all([
    mesasDeTurno(turnoId, areaId),
    listarDocentes(),
    propuestasDe(turnoId, areaId),
    plazoDe(turnoId, areaId),
  ]);
  const [nombres, anteriores, respuestas] = await Promise.all([
    nombresEnMesas(areaId, mesas, docentes),
    // También los que figuraban en lo que ya se les mandó, para comparar.
    nombresEnMesas(areaId, propuestas.flatMap((p) => Object.values(p.avisadas ?? {})), docentes),
    respuestasDe(propuestas),
  ]);
  const todos = new Map([...anteriores, ...nombres]);
  const suyas = (docenteId: number | null, p: Propuesta | null) => ({
    mesas: mesasDelDocente(docenteId, mesas, todos, p ? respuestas.filter((r) => r.propuesta_id === p.id) : [], p),
    salidas: salidasDe(docenteId, p, mesas, todos),
  });

  const citados = new Map([
    ...[...nombres.values()].flatMap((n) => (n.docente ? [[n.docente.id, n.docente] as const] : [])),
    // Quien recibió la propuesta y ya no está en ninguna mesa: falta decírselo.
    ...docentes.filter((d) => propuestas.some((p) => !p.prueba && p.docente_id === d.id)).map((d) => [d.id, d] as const),
  ]);
  return {
    mesas,
    docentes,
    propuestas,
    respuestas,
    nombres,
    plazo,
    /** Los docentes reconocidos en las mesas, con su propuesta si ya se creó, y los que salieron y no lo saben. */
    citados: [...citados.values()]
      .map((docente) => {
        const propuesta = propuestas.find((p) => !p.prueba && p.docente_id === docente.id) ?? null;
        return { docente, propuesta, ...suyas(docente.id, propuesta) };
      })
      .filter((c) => c.mesas.length + c.salidas.length > 0)
      .sort((a, b) => a.docente.nombre.localeCompare(b.docente.nombre, "es")),
    pruebas: propuestas.filter((p) => p.prueba).map((p) => ({ propuesta: p, ...suyas(p.docente_id, p) })),
  };
}

export type Convocatoria = Awaited<ReturnType<typeof verConvocatoria>>;

/** Los docentes que no saben de un cambio en esa mesa, para ofrecer avisarles desde su ficha. */
export async function sinAvisarDe(
  mesa: { id: number; area_id: number; llamado_id: number | null },
  /** Con los envíos habilitados, los docentes; si no, las pruebas. */
  ver: "docentes" | "pruebas"
): Promise<{ turnoId: number; nombres: string[] } | null> {
  if (mesa.llamado_id === null) return null;
  const [turno] = (await sql`
    SELECT l.turno_id FROM llamados l
     WHERE l.id = ${mesa.llamado_id}
       AND EXISTS (SELECT 1 FROM propuestas p WHERE p.turno_id = l.turno_id AND p.area_id = ${mesa.area_id} AND p.enviado_at IS NOT NULL)
  `) as { turno_id: number }[];
  if (!turno) return null;
  const c = await verConvocatoria(turno.turno_id, mesa.area_id);
  const lista =
    ver === "docentes"
      ? c.citados.map((x) => ({ ...x, nombre: x.docente.nombre }))
      : c.pruebas.map((x) => ({ ...x, nombre: `${x.propuesta.nombre} (prueba)` }));
  const nombres = lista
    .filter(
      (x) => x.mesas.some((m) => m.novedad && m.mesa.asignacion_id === mesa.id) || x.salidas.some((s) => s.asignacion_id === mesa.id)
    )
    .map((x) => x.nombre);
  return nombres.length > 0 ? { turnoId: turno.turno_id, nombres } : null;
}

/** La propuesta de un enlace con todo lo que hace falta para mostrarla y responderla. */
export async function verPropuesta(p: Propuesta) {
  const [mesas, docentes, respuestas, plazo, [datos]] = await Promise.all([
    mesasDeTurno(p.turno_id, p.area_id),
    listarDocentes(),
    respuestasDe([p]),
    plazoDe(p.turno_id, p.area_id),
    sql`SELECT t.nombre AS turno, a.nombre AS carrera FROM turnos t, areas a WHERE t.id = ${p.turno_id} AND a.id = ${p.area_id}` as Promise<
      { turno: string; carrera: string }[]
    >,
  ]);
  const nombres = await nombresEnMesas(p.area_id, mesas, docentes);
  return {
    turno: datos.turno,
    carrera: nombreCorto(datos.carrera),
    plazo,
    cerrada: plazo !== null && plazo < hoy(),
    mesas: mesasDelDocente(p.docente_id, mesas, nombres, respuestas, p),
    respuestas,
  };
}
