/**
 * «Visible para estudiantes». La casilla viaja con una marca oculta porque,
 * sin marcar, una casilla no se envía: así el servidor distingue «la
 * desmarcaron» de «este formulario no la tenía».
 *
 * Sirve controlada (con `marcada` y `alCambiar`, en los formularios que
 * arrancan según el área elegida) o suelta (con `inicial`, en la edición).
 */
export function CasillaPublica({
  marcada,
  alCambiar,
  inicial,
}: {
  marcada?: boolean;
  alCambiar?: (valor: boolean) => void;
  inicial?: boolean;
}) {
  const controlada = marcada !== undefined;
  return (
    <div>
      <input type="hidden" name="publica_enviada" value="1" />
      <label className="flex items-start gap-2 text-sm">
        <input
          type="checkbox"
          name="publica"
          value="1"
          {...(controlada
            ? { checked: marcada, onChange: (e: React.ChangeEvent<HTMLInputElement>) => alCambiar?.(e.target.checked) }
            : { defaultChecked: inicial ?? true })}
          className="mt-0.5 h-4 w-4 shrink-0 accent-emerald-600"
        />
        <span>
          Visible para estudiantes
          <span className="block text-xs text-zinc-500 dark:text-zinc-400">
            Aparece en la consulta de clases y en la pantalla del hall. Si no, quien no ingresó ve el aula solo como
            «Reservado».
          </span>
        </span>
      </label>
    </div>
  );
}
