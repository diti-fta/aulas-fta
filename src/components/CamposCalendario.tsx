"use client";

import { useState } from "react";
import { CalendarPlus } from "lucide-react";
import { etiqueta } from "@/components/ui";
import { CampoInvitados, separarCorreos, type Persona } from "@/components/CampoInvitados";

/**
 * «Crear evento en el calendario de la facultad» + «Invitados», para las
 * reservas de una sola fecha. Viaja con la marca «calendario_enviado» para que
 * el servidor distinga «la desmarcaron» de «este formulario no la tenía».
 */
export function CamposCalendario({
  calendario,
  marcada = false,
  invitados = "",
  idBase = "cal",
  personas = [],
}: {
  /** Nombre del calendario elegido en Administración. */
  calendario: string;
  marcada?: boolean;
  invitados?: string;
  idBase?: string;
  /** Las cuentas de la app, para sugerirlas como invitados. */
  personas?: Persona[];
}) {
  const [crear, setCrear] = useState(marcada);
  const [lista, setLista] = useState(() => separarCorreos(invitados));
  return (
    <div className="space-y-3 rounded-lg border border-zinc-200 p-3 dark:border-zinc-800">
      <input type="hidden" name="calendario_enviado" value="1" />
      <label className="flex items-start gap-2 text-sm">
        <input
          type="checkbox"
          name="en_calendario"
          value="1"
          checked={crear}
          onChange={(e) => setCrear(e.target.checked)}
          className="mt-0.5 h-4 w-4 shrink-0 accent-emerald-600"
        />
        <span>
          <span className="inline-flex items-center gap-1.5">
            <CalendarPlus className="h-4 w-4" />
            Crear evento en el calendario de la facultad
          </span>
          <span className="block text-xs text-zinc-500 dark:text-zinc-400">
            Va a «{calendario}» con invitación por correo. Si después movés, cambiás o cancelás la reserva acá, el evento
            se actualiza solo. No lo cambies en Calendar.
          </span>
        </span>
      </label>
      {crear ? (
        <div>
          <label htmlFor={`${idBase}-invitados`} className={etiqueta}>
            Invitados (opcional)
          </label>
          <CampoInvitados id={`${idBase}-invitados`} valor={lista} alCambiar={setLista} personas={personas} />
          <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">Escribí un nombre para buscar entre las cuentas de la app, o cualquier correo.</p>
        </div>
      ) : (
        // Sin la casilla, los invitados escritos no se pierden.
        <input type="hidden" name="invitados" value={lista.join(", ")} />
      )}
    </div>
  );
}
