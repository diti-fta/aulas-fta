import { aniosDeClase, comisionesDe } from "@/lib/clases";
import {
  listarAreas,
  listarAulas,
  feriadosEntre,
  mesasDeTurno,
  ocurrenciasDeAsignacion,
  ocurrenciasEntre,
  type Area,
  type Aula,
  type Ocurrencia,
} from "@/lib/datos";
import { candidatos, claveDeNombre, listarDocentes, nombresEnMesas, type Docente } from "@/lib/docentes";
import { aHora, ahora, diaSemana, hoy, minutos, sumarDias } from "@/lib/fechas";
import { mismaPersona, nombreDeMesa, personasDe } from "@/lib/mesas";
import { listarTurnos, type Llamado, type Turno } from "@/lib/turnos";
import { contarVocalias, identificar, type CuentaDeDocente, type Identidad, type Nombres } from "@/lib/vocalias";

/**
 * Cómo se puede resolver una mesa: a quién poner de vocal y a qué hora
 * moverla, con lo que ya está cargado (mesas de todas las carreras y clases).
 *
 * Son sugerencias. PUERTA no sabe quién domina cada materia ni qué horarios
 * tiene un docente en otro trabajo: elige la coordinación, y nada cambia solo.
 *
 * Nunca se mezclan docentes de carreras distintas en una mesa: de vocal solo se
 * sugiere a docentes de la carrera, y una mesa no se junta en un aula con las de
 * otra. Quien enseña en dos carreras es docente de las dos.
 *
 * Las mesas que se toman juntas (misma carrera, hora y aula, con alguien en
 * común) se mueven juntas, salvo que se pida cambiar una sola: si no, a esa
 * persona le quedaría el mismo problema con las otras.
 */

export type Persona = Identidad & { escrito: string };

type Uso = Ocurrencia & { desde: number; hasta: number; quienes: Persona[] };

/** Alguien de la mesa que a esa hora figura en otra aula. */
export type Cruce = { persona: Persona; con: Ocurrencia; mismaHora: boolean };

export type Horario = {
  hora: string;
  hasta: string;
  /** Las libres. La primera es la que más conviene. */
  aulas: { id: number; nombre: string }[];
  /** Otra mesa del mismo año y comisión a esa hora: hay estudiantes que rinden las dos. */
  coincide: string | null;
  /** Minutos que esperarían los docentes, entre todos, entre esta mesa y lo más cercano que tienen ese día. */
  espera: number;
};

export type Dia = {
  fecha: string;
  mismoDia: boolean;
  /** Los que ese día vendrían solo por esta mesa. */
  soloPorEsta: string[];
  horarios: Horario[];
  /** La hora que más conviene. */
  mejor: string;
};

export type VocalPosible = Pick<CuentaDeDocente, "clave" | "nombre" | "preside" | "vocal" | "tocarian" | "reparto"> & {
  /** Cómo se escribe en la mesa. */
  escrito: string;
  /** A qué hora tiene otra mesa o clase ese día. */
  yaViene: string[];
};

export type Contexto = {
  mesa: Ocurrencia;
  /** Cambiar solo esta mesa, y no las que se toman junto con ella. */
  solo: boolean;
  /** La clave del vocal que se quiere reemplazar; «nadie», para sumar uno. NULL: lo que más conviene. */
  sale: string | null;
  turno: Turno;
  llamado: Llamado;
  /** Todo lo que ocupa aulas en las fechas del llamado. */
  usos: Ocurrencia[];
  /** Las mesas de todo el turno. */
  mesas: Ocurrencia[];
  areas: Area[];
  aulas: Pick<Aula, "id" | "nombre">[];
  feriados: Map<string, string>;
  docentes: Docente[];
  nombres: Map<number, Nombres>;
  hoy: string;
  ahora: string;
};

/** Ante la duda («López», sin nombre), son la misma: es preferible no sugerir a alguien que quizás está ocupado. */
const coinciden = (a: Persona, b: Persona) => a.clave === b.clave || mismaPersona(a.escrito, b.escrito);

const unicas = (lista: Persona[]) => [...new Map(lista.map((p) => [p.clave, p])).values()];

function porClave<T, K>(lista: T[], clave: (x: T) => K): Map<K, T[]> {
  const grupos = new Map<K, T[]>();
  for (const x of lista) grupos.set(clave(x), [...(grupos.get(clave(x)) ?? []), x]);
  return grupos;
}

const pisa = (o: Uso, desde: number, hasta: number) => o.desde < hasta && desde < o.hasta;

export function calcularOpciones(ctx: Contexto) {
  const { mesa } = ctx;
  const personas = (areaId: number, ...campos: (string | null)[]) =>
    unicas(
      personasDe(...campos)
        .filter(claveDeNombre)
        .map((escrito) => ({ ...identificar(escrito, areaId, ctx.nombres.get(areaId)), escrito }))
    );
  const vocalesDe = (m: Ocurrencia) => {
    const presiden = new Set(personas(m.area_id, m.docente).map((p) => p.clave));
    return personas(m.area_id, m.acompanantes).filter((p) => !presiden.has(p.clave));
  };
  const comoUso = (o: Ocurrencia): Uso => ({
    ...o,
    desde: minutos(o.hora_inicio),
    hasta: minutos(o.hora_fin),
    quienes: personas(o.area_id, o.docente, o.acompanantes),
  });

  /* ---------- la mesa y las que van con ella ---------- */
  const propia = comoUso(mesa);
  const usos = ctx.usos.filter((o) => o.id !== mesa.id && o.estado === "activa").map(comoUso);
  const juntas = usos.filter(
    (o) =>
      o.examen && o.tipo === "especifica" && o.llamado_id === mesa.llamado_id && o.area_id === mesa.area_id &&
      o.fecha === mesa.fecha && o.hora_inicio === mesa.hora_inicio && o.aula_id === mesa.aula_id &&
      o.quienes.some((q) => propia.quienes.some((p) => coinciden(p, q)))
  );
  const tanda = ctx.solo ? [propia] : [propia, ...juntas];
  const otros = usos.filter((o) => !tanda.includes(o));
  const porFecha = porClave(otros, (o) => o.fecha);
  const delDia = (fecha: string) => porFecha.get(fecha) ?? [];
  const duracion = Math.max(...tanda.map((m) => m.hasta)) - propia.desde;

  const integrantes = unicas(tanda.flatMap((m) => m.quienes));
  const presiden = new Set(tanda.flatMap((m) => personas(m.area_id, m.docente)).map((p) => p.clave));
  const presidenEsta = new Set(personas(mesa.area_id, mesa.docente).map((p) => p.clave));
  const de = (p: Persona, fecha: string) => delDia(fecha).filter((o) => o.quienes.some((q) => coinciden(p, q)));

  const cruces: Cruce[] = integrantes.flatMap((persona) =>
    de(persona, mesa.fecha)
      .filter((o) => o.aula_id !== mesa.aula_id && pisa(o, propia.desde, propia.desde + duracion))
      .map((con) => ({ persona, con, mismaHora: con.hora_inicio === mesa.hora_inicio }))
  );
  /** Mesas de otra gente en la misma aula. Es habitual; si molesta, se cambia el aula. */
  const ajenas = delDia(mesa.fecha).filter(
    (o) =>
      o.aula_id === mesa.aula_id && pisa(o, propia.desde, propia.desde + duracion) && o.quienes.length > 0 &&
      !o.quienes.some((q) => integrantes.some((p) => coinciden(p, q)))
  );

  /* ---------- las aulas ---------- */
  const deLaCarrera = ctx.mesas.filter((m) => m.area_id === mesa.area_id && m.estado === "activa");
  const usadas = new Map<number, number>();
  for (const m of ctx.mesas) usadas.set(m.aula_id, usadas.get(m.aula_id) ?? 0);
  for (const m of deLaCarrera) usadas.set(m.aula_id, usadas.get(m.aula_id)! + 1);
  // Solo donde ya se toman exámenes: nadie espera rendir en la biblioteca.
  const aulas = ctx.aulas.filter((a) => usadas.has(a.id));

  const libres = (fecha: string, desde: number) => {
    const ocupadas = new Set(delDia(fecha).filter((o) => pisa(o, desde, desde + duracion)).map((o) => o.aula_id));
    const cerca = new Set(integrantes.flatMap((p) => de(p, fecha)).map((o) => o.aula_id));
    const orden = (id: number) => (id === mesa.aula_id ? 2 : cerca.has(id) ? 1 : 0);
    return aulas
      .filter((a) => !ocupadas.has(a.id))
      .sort((a, b) => orden(b.id) - orden(a.id) || usadas.get(b.id)! - usadas.get(a.id)!)
      .map(({ id, nombre }) => ({ id, nombre }));
  };

  /* ---------- a qué hora ---------- */
  const abre = Math.min(propia.desde, ...deLaCarrera.map((m) => minutos(m.hora_inicio)));
  const cierra = Math.max(propia.desde + duracion, ...deLaCarrera.map((m) => minutos(m.hora_fin)));
  const sabados = [mesa, ...deLaCarrera].some((m) => diaSemana(m.fecha) === 6);
  /** En punto, a la misma altura de la hora que ahora y, si dura media hora, también y media. */
  const minutosPosibles = new Set([0, propia.desde % 60, ...(duracion < 60 ? [30] : [])]);

  const anios = new Set(tanda.flatMap((m) => aniosDeClase(m)));
  const comisiones = tanda.map((m) => comisionesDe(m.comision));
  const mismosEstudiantes = (o: Uso) => {
    if (!o.examen || o.area_id !== mesa.area_id || !aniosDeClase(o).some((a) => anios.has(a))) return false;
    const suyas = comisionesDe(o.comision);
    return comisiones.some((c) => c.length === 0 || suyas.length === 0 || c.some((x) => suyas.includes(x)));
  };

  const dias: Dia[] = [];
  for (let fecha = ctx.llamado.mesas_desde; fecha <= ctx.llamado.mesas_hasta; fecha = sumarDias(fecha, 1)) {
    const dia = diaSemana(fecha);
    if (fecha < ctx.hoy || dia === 7 || (dia === 6 && !sabados) || ctx.feriados.has(fecha)) continue;
    const compromisos = integrantes.map((p) => ({ nombre: p.nombre, usos: de(p, fecha) }));
    const horarios: Horario[] = [];
    for (let desde = Math.ceil(abre / 5) * 5; desde + duracion <= cierra; desde += 5) {
      if (!minutosPosibles.has(desde % 60)) continue;
      if (fecha === ctx.hoy && aHora(desde) <= ctx.ahora) continue;
      const ahoraMismo = fecha === mesa.fecha && desde === propia.desde;
      if (ahoraMismo && ajenas.length === 0) continue;
      if (compromisos.some((c) => c.usos.some((o) => pisa(o, desde, desde + duracion)))) continue;
      const disponibles = libres(fecha, desde).filter((a) => !ahoraMismo || a.id !== mesa.aula_id);
      if (disponibles.length === 0) continue;
      const coincide = delDia(fecha).find((o) => pisa(o, desde, desde + duracion) && mismosEstudiantes(o));
      horarios.push({
        hora: aHora(desde),
        hasta: aHora(desde + duracion),
        aulas: disponibles,
        coincide: coincide ? nombreDeMesa(coincide) : null,
        espera: compromisos.reduce(
          (total, c) =>
            total + (c.usos.length ? Math.min(...c.usos.map((o) => Math.max(o.desde - desde - duracion, desde - o.hasta))) : 0),
          0
        ),
      });
    }
    if (horarios.length === 0) continue;
    const lejos = (h: Horario) => Math.abs(minutos(h.hora) - propia.desde);
    dias.push({
      fecha,
      mismoDia: fecha === mesa.fecha,
      soloPorEsta: compromisos.filter((c) => c.usos.length === 0).map((c) => c.nombre),
      horarios,
      mejor: [...horarios].sort(
        (a, b) => Number(a.coincide !== null) - Number(b.coincide !== null) || a.espera - b.espera || lejos(a) - lejos(b)
      )[0].hora,
    });
  }
  const distancia = (d: Dia) => Math.abs(Date.parse(d.fecha) - Date.parse(mesa.fecha));
  dias.sort(
    (a, b) =>
      Number(b.mismoDia) - Number(a.mismoDia) || a.soloPorEsta.length - b.soloPorEsta.length || distancia(a) - distancia(b)
  );

  /** A la misma hora, en el aula de la otra mesa de la carrera con la que se cruza: las toma juntas. */
  const juntar = [
    ...new Map(
      cruces
        .filter(({ con, mismaHora }) => {
          if (!mismaHora || !con.examen || con.area_id !== mesa.area_id) return false;
          const alli = delDia(mesa.fecha).filter((o) => pisa(o, propia.desde, propia.desde + duracion));
          return (
            alli.every((o) => o.aula_id !== con.aula_id || (o.examen && o.area_id === mesa.area_id)) &&
            cruces.every((c) => c.con.aula_id === con.aula_id)
          );
        })
        .map(({ con }) => [con.aula_id, { aula: { id: con.aula_id, nombre: con.aula }, con }])
    ).values(),
  ];

  /* ---------- a quién poner de vocal ---------- */
  const lleva = ctx.areas.find((a) => a.id === mesa.area_id)?.vocales ?? 1;
  const vocales = unicas(tanda.flatMap(vocalesDe));
  const incompletas = tanda.filter((m) => vocalesDe(m).length < lleva);
  const cruzado = vocales.find((v) => !presiden.has(v.clave) && cruces.some((c) => c.mismaHora && c.persona.clave === v.clave));
  const pedido = vocales.find((v) => v.clave === ctx.sale);
  const seSuma = incompletas.length > 0 && (ctx.sale === "nadie" || !cruzado);
  const sale = pedido ?? (seSuma ? null : (cruzado ?? vocales[0] ?? null));
  /** Las mesas en las que se hace el cambio. */
  const afectadas = sale ? tanda.filter((m) => vocalesDe(m).some((v) => v.clave === sale.clave)) : incompletas;
  /** Los acompañantes de una de esas mesas con el cambio hecho. */
  const conElCambio = (m: Ocurrencia, entra: string) => {
    const nombres = personasDe(m.acompanantes);
    if (!sale) return [...nombres, entra].join("; ");
    return nombres.map((n) => (personas(m.area_id, n).some((p) => p.clave === sale.clave) ? entra : n)).join("; ");
  };

  const cuentas = contarVocalias(ctx.mesas, ctx.areas, ctx.nombres, ctx.turno.llamados.length).docentes;
  /** Cómo figura cada uno en las mesas de cada carrera, de lo más usado a lo menos. */
  const escritos = new Map<string, { escrito: string; areaId: number }[]>();
  for (const m of ctx.mesas) {
    for (const p of personas(m.area_id, m.docente, m.acompanantes)) {
      escritos.set(p.clave, [...(escritos.get(p.clave) ?? []), { escrito: p.escrito, areaId: m.area_id }]);
    }
  }
  /**
   * Los docentes de la carrera: los que presiden alguna de sus mesas. Quien
   * solo es vocal acá también cuenta, salvo que presida en otra: ese viene de ahí.
   */
  const presideEn = new Map<string, Set<number>>();
  for (const m of ctx.mesas) {
    for (const p of personas(m.area_id, m.docente)) presideEn.set(p.clave, (presideEn.get(p.clave) ?? new Set()).add(m.area_id));
  }
  const esDeLaCarrera = (d: CuentaDeDocente) =>
    d.carreras.some((c) => c.id === mesa.area_id) && (presideEn.get(d.clave)?.has(mesa.area_id) ?? true);

  /** Escrito de una forma que en esta carrera se reconozca. */
  const comoEscribir = (d: CuentaDeDocente) => {
    const suyos = escritos.get(d.clave) ?? [];
    const formas = [...suyos.filter((e) => e.areaId === mesa.area_id), ...suyos].map((e) => e.escrito);
    return (
      formas.find((escrito) => {
        const conocido = ctx.nombres.get(mesa.area_id)?.get(claveDeNombre(escrito));
        const id = conocido ? conocido.docente?.id : candidatos(escrito, ctx.docentes).map((c) => c.id).join();
        return `d${id}` === d.clave;
      }) ??
      (d.clave.startsWith("d") ? d.nombre : formas[0])
    );
  };

  const desdeVocal = propia.desde;
  const hastaVocal = Math.max(propia.desde, ...afectadas.map((m) => m.hasta));
  const deEseDia = delDia(mesa.fecha);
  const posibles: VocalPosible[] =
    afectadas.length === 0
      ? []
      : cuentas
          .filter((d) => !d.aparte && esDeLaCarrera(d))
          .flatMap((d) => {
            const persona: Persona = { clave: d.clave, nombre: d.nombre, aparte: null, escrito: comoEscribir(d) };
            const formas = [...new Set([persona.escrito, ...(escritos.get(d.clave) ?? []).map((e) => e.escrito)])];
            const esta = (o: Uso) => o.quienes.some((q) => q.clave === d.clave || formas.some((f) => mismaPersona(f, q.escrito)));
            if (afectadas.some(esta)) return [];
            const suyos = deEseDia.filter(esta);
            // Con otra mesa de la carrera en la misma aula no se cruza: las toma juntas.
            const aparte = (o: Uso) => o.aula_id !== mesa.aula_id || o.area_id !== mesa.area_id;
            if (suyos.some((o) => aparte(o) && pisa(o, desdeVocal, hastaVocal))) return [];
            return [
              {
                clave: d.clave,
                nombre: d.nombre,
                preside: d.preside,
                vocal: d.vocal,
                tocarian: d.tocarian,
                reparto: d.reparto,
                escrito: persona.escrito,
                yaViene: [...new Set([...suyos, ...tanda.filter(esta)].map((o) => o.hora_inicio))].sort(),
              },
            ];
          })
          .sort(
            (a, b) =>
              a.vocal - a.tocarian - (b.vocal - b.tocarian) ||
              Number(b.yaViene.length > 0) - Number(a.yaViene.length > 0) ||
              b.preside - a.preside ||
              a.nombre.localeCompare(b.nombre, "es")
          );

  return {
    mesa,
    turno: ctx.turno,
    llamado: ctx.llamado,
    tanda: tanda as Ocurrencia[],
    juntas: juntas as Ocurrencia[],
    solo: ctx.solo,
    integrantes: integrantes.map((p) => ({
      ...p,
      /** «otra»: preside una de las que se toman junto con esta. */
      preside: presidenEsta.has(p.clave) ? ("esta" as const) : presiden.has(p.clave) ? ("otra" as const) : null,
    })),
    cruces,
    ajenas: ajenas as Ocurrencia[],
    dias,
    juntar,
    vocales,
    /** A cuántas de las mesas les falta un vocal. */
    incompletas: incompletas.length,
    faltanVocales: incompletas.map((m) => ({ asignacion_id: m.asignacion_id, area_id: m.area_id, tiene: vocalesDe(m).length, lleva })),
    /** Las del turno, de todas las carreras. */
    mesas: ctx.mesas,
    sale,
    afectadas: afectadas as Ocurrencia[],
    conElCambio,
    posibles,
  };
}

export type Opciones = ReturnType<typeof calcularOpciones>;

/** Un horario de los que se ofrecen, si sigue libre. */
export function horarioOfrecido(o: Opciones, fecha: string, hora: string, aulaId: number | null) {
  const junta = o.juntar.find((j) => j.aula.id === aulaId);
  if (junta && fecha === o.mesa.fecha && hora === o.mesa.hora_inicio) {
    return { fecha, hora, aulas: [junta.aula], aula: junta.aula, junto: junta.con, dia: null, coincide: null };
  }
  const dia = o.dias.find((d) => d.fecha === fecha);
  const horario = dia?.horarios.find((h) => h.hora === hora);
  const aula = horario && (aulaId === null ? horario.aulas[0] : horario.aulas.find((a) => a.id === aulaId));
  return dia && horario && aula ? { fecha, hora, aulas: horario.aulas, aula, junto: null, dia, coincide: horario.coincide } : null;
}

/**
 * Las opciones de una mesa, o por qué no se le pueden buscar. No controla
 * permisos: eso lo hace quien la llama.
 */
export async function opcionesDeMesa(
  mesa: Ocurrencia,
  pedido: { solo: boolean; sale: string | null }
): Promise<Opciones | { problema: string }> {
  const hoyStr = hoy();
  if (!mesa.examen || mesa.llamado_id === null || mesa.tipo !== "especifica") return { problema: "Solo se buscan opciones para las mesas de un turno de examen." };
  if (mesa.estado !== "activa") return { problema: "Esta mesa está suspendida." };
  if (mesa.fecha < hoyStr) return { problema: "Esta mesa ya se tomó." };

  const turnos = await listarTurnos();
  const turno = turnos.find((t) => t.llamados.some((l) => l.id === mesa.llamado_id));
  const llamado = turno?.llamados.find((l) => l.id === mesa.llamado_id);
  if (!turno || !llamado) return { problema: "El turno de esta mesa ya no existe." };

  const desde = [llamado.mesas_desde, mesa.fecha].sort()[0];
  const hasta = [llamado.mesas_hasta, mesa.fecha].sort()[1];
  const [usos, mesas, areas, aulas, feriados, docentes] = await Promise.all([
    ocurrenciasEntre({ desde, hasta, soloActivas: true }),
    mesasDeTurno(turno.id),
    listarAreas(),
    listarAulas(true),
    feriadosEntre(desde, hasta),
    listarDocentes(),
  ]);
  const todas = [...new Map([...mesas, ...usos].map((m) => [m.id, m])).values()];
  const nombres = new Map(
    await Promise.all(
      [...porClave(todas, (m) => m.area_id)].map(async ([id, suyas]) => [id, await nombresEnMesas(id, suyas, docentes)] as const)
    )
  );
  return calcularOpciones({
    mesa, ...pedido, turno, llamado, usos, mesas, areas, aulas, feriados, docentes, nombres, hoy: hoyStr, ahora: ahora(),
  });
}

/** La mesa de esa asignación. NULL si no existe o no es una mesa de examen. */
export async function mesaPorAsignacion(id: number | null): Promise<Ocurrencia | null> {
  const [mesa] = id === null ? [] : await ocurrenciasDeAsignacion(id);
  return mesa?.examen ? mesa : null;
}

/** Cómo estaban las mesas cuando se eligió, para no pisar el cambio de otra persona. */
export const estadoDe = (tanda: Ocurrencia[]) =>
  tanda
    .map((m) => [m.asignacion_id, m.fecha, m.hora_inicio, m.hora_fin, m.aula_id, m.docente, m.acompanantes].join("|"))
    .join(" ~ ")
    .replace(/\s+/g, " ");
