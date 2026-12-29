"use client";

import { useRef, useState } from "react";
import { esHora, finDeExamen } from "@/lib/fechas";

/**
 * «Examen final». Marca la reserva como mesa de examen: se nombra sola, dura
 * hora y media si no se dice otra cosa y puede compartir el aula con otros
 * exámenes. Solo para reservas de una fecha.
 *
 * Como «Visible para estudiantes», viaja con una marca oculta para distinguir
 * «la desmarcaron» de «este formulario no la tenía».
 */
export function CasillaExamen({
  marcada,
  alCambiar,
  inicial,
}: {
  marcada?: boolean;
  alCambiar?: (valor: boolean) => void;
  inicial?: boolean;
}) {
  return (
    <div>
      <input type="hidden" name="examen_enviado" value="1" />
      <label className="flex items-start gap-2 text-sm">
        <input
          type="checkbox"
          name="examen"
          value="1"
          {...(marcada !== undefined
            ? { checked: marcada, onChange: (e: React.ChangeEvent<HTMLInputElement>) => alCambiar?.(e.target.checked) }
            : { defaultChecked: inicial ?? false })}
          className="mt-0.5 h-4 w-4 shrink-0 accent-emerald-600"
        />
        <span>
          Examen final
          <span className="block text-xs text-zinc-500 dark:text-zinc-400">
            Puede compartir el aula con otros exámenes, si los toma la misma mesa.
          </span>
        </span>
      </label>
    </div>
  );
}

/**
 * El horario de un formulario con la casilla de examen: al marcarla, el fin se
 * pone a hora y media del inicio y lo sigue mientras nadie lo toque a mano. Al
 * desmarcarla vuelve el que estaba.
 */
export function useHorario(inicioInicial: string, finInicial: string, examenInicial = false) {
  const [hi, setHi] = useState(inicioInicial);
  const [hf, setHf] = useState(finInicial);
  const [examen, setExamen] = useState(examenInicial);
  const [automatico, setAutomatico] = useState(examenInicial);
  const previo = useRef(finInicial);

  return {
    hi,
    hf,
    examen,
    cambiarInicio(valor: string) {
      setHi(valor);
      if (examen && automatico && esHora(valor)) setHf(finDeExamen(valor));
    },
    cambiarFin(valor: string) {
      setHf(valor);
      setAutomatico(false);
    },
    cambiarExamen(valor: boolean) {
      setExamen(valor);
      if (valor) {
        previo.current = hf;
        if (esHora(hi)) setHf(finDeExamen(hi));
      } else if (automatico && previo.current > hi) {
        setHf(previo.current);
      }
      setAutomatico(valor);
    },
  };
}
