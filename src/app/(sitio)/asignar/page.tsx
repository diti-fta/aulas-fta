import type { Metadata } from "next";
import { estadoPrimerIngreso, usuarioActual } from "@/lib/auth";
import { areasPermitidas, puedeArea, puedeCargarClases } from "@/lib/permisos";
import { listarAreas, listarAulas, listarMaterias } from "@/lib/datos";
import { esFecha, esHora, hoy } from "@/lib/fechas";
import { EnlaceClases } from "@/components/EnlaceClases";
import { FormAsignar, type ValoresIniciales } from "@/components/FormAsignar";
import { FormIngreso } from "@/components/FormIngreso";
import { calendarioListo } from "@/lib/google";
import { personasParaInvitar } from "@/lib/usuarios";
import { tarjeta } from "@/components/ui";
import { Contacto } from "@/components/Contacto";

export const metadata: Metadata = { title: "Asignar aula" };
export const dynamic = "force-dynamic";

type Params = Record<string, string | undefined>;

/** Lo que llega desde Disponibilidad («Asignar acá») viene en la dirección. */
function valoresIniciales(p: Params): ValoresIniciales {
  const dia = Number(p.dia);
  return {
    tipo: p.modo === "dia" ? "recurrente" : p.modo === "fecha" ? "especifica" : undefined,
    aula: p.aula && /^\d+$/.test(p.aula) ? p.aula : undefined,
    fecha: esFecha(p.fecha) ? p.fecha : undefined,
    desde: esFecha(p.desde) ? p.desde : undefined,
    hasta: esFecha(p.hasta) ? p.hasta : undefined,
    dias: dia >= 1 && dia <= 6 ? [dia] : undefined,
    hi: esHora(p.hi) ? p.hi : undefined,
    hf: esHora(p.hf) ? p.hf : undefined,
    area: p.area && /^\d+$/.test(p.area) ? p.area : undefined,
    examen: p.examen === "1",
  };
}

export default async function Asignar({ searchParams }: { searchParams: Promise<Params> }) {
  const params = await searchParams;

  const usuario = await usuarioActual();
  if (!usuario) {
    const primerIngreso = (await estadoPrimerIngreso()) === "pendiente";
    return (
      <div className="mx-auto max-w-sm py-6">
        <div className={`${tarjeta} p-6`}>
          <h1 className="font-semibold">Asignar un aula</h1>
          <p className="mb-5 mt-1 text-sm text-zinc-500 dark:text-zinc-400">
            Las asignaciones las cargan coordinación de carreras y gestión. Ingresá con tu correo y tu contraseña.
          </p>
          <FormIngreso siguiente="/asignar" primerIngreso={primerIngreso} />
          <EnlaceClases className="mt-5" />
        </div>
      </div>
    );
  }

  if (!puedeCargarClases(usuario)) {
    return (
      <div className={`${tarjeta} mx-auto max-w-md p-6 text-sm`}>
        <h1 className="font-semibold">Asignar un aula</h1>
        <p className="mt-2 text-zinc-600 dark:text-zinc-300">
          Tu cuenta todavía no tiene ninguna carrera ni área a cargo, así que no puede cargar clases. Para que te la
          asignen, escribile a <Contacto />.
        </p>
      </div>
    );
  }

  const [todasLasAreas, todasLasMaterias, aulas, calendario] = await Promise.all([
    listarAreas(true),
    listarMaterias(true),
    listarAulas(true),
    calendarioListo(),
  ]);
  const personas = calendario ? await personasParaInvitar() : [];
  // Solo las carreras o áreas que la cuenta puede tocar.
  const areas = areasPermitidas(usuario, todasLasAreas);
  const materias = todasLasMaterias.filter((m) => puedeArea(usuario, m.area_id));

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-xl font-semibold">Asignar aula</h1>
        <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
          Una fecha suelta o una serie semanal para todo el cuatrimestre. Si el aula ya está ocupada en alguno de
          esos horarios, no se carga nada y te avisa con qué choca.
        </p>
      </div>
      <FormAsignar
        areas={areas.map(({ id, nombre, tipo, examen_minutos }) => ({ id, nombre, tipo, examen_minutos }))}
        materias={materias.map(({ id, area_id, nombre, anio }) => ({ id, area_id, nombre, anio }))}
        aulas={aulas.map(({ id, nombre, capacidad, equipamiento }) => ({ id, nombre, capacidad, equipamiento }))}
        hoy={hoy()}
        inicial={valoresIniciales(params)}
        calendario={calendario?.nombre ?? null}
        personas={personas}
      />
    </div>
  );
}
