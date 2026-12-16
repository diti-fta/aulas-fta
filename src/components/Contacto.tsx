import { CONTACTO_CORREO, CONTACTO_NOMBRE } from "@/lib/contacto";

/** «la Dirección de Innovación y Tecnología (correo)», con el correo para tocar y escribir. */
export function Contacto() {
  return (
    <>
      {CONTACTO_NOMBRE} (
      <a
        href={`mailto:${CONTACTO_CORREO}`}
        className="font-medium text-emerald-700 hover:underline dark:text-emerald-400"
      >
        {CONTACTO_CORREO}
      </a>
      )
    </>
  );
}
