import { bloquesDeNotas, type Trozo } from "@/lib/notas";

function Linea({ trozos }: { trozos: Trozo[] }) {
  return trozos.map((t, i) =>
    t.href ? (
      <a
        key={i}
        href={t.href}
        target={t.href.startsWith("mailto:") ? undefined : "_blank"}
        rel="noopener noreferrer"
        className="break-words font-medium text-emerald-700 underline underline-offset-2 dark:text-emerald-300"
      >
        {t.texto}
      </a>
    ) : (
      <span key={i}>{t.texto}</span>
    )
  );
}

/** La información que agrega cada carrera a sus mesas de examen. */
export function Notas({ texto }: { texto: string }) {
  return (
    <div className="space-y-2 text-sm leading-relaxed text-zinc-700 dark:text-zinc-300">
      {bloquesDeNotas(texto).map((b, i) =>
        b.tipo === "lista" ? (
          <ul key={i} className="list-disc space-y-1 pl-5">
            {b.items.map((item, j) => (
              <li key={j}>
                <Linea trozos={item} />
              </li>
            ))}
          </ul>
        ) : b.tipo === "titulo" ? (
          <h3 key={i} className="pt-2 font-semibold text-zinc-900 dark:text-zinc-100">
            <Linea trozos={b.trozos} />
          </h3>
        ) : (
          <p key={i}>
            <Linea trozos={b.trozos} />
          </p>
        )
      )}
    </div>
  );
}
