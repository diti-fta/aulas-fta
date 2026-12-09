import { sql, codigoError } from "@/lib/db";
import { SCHEMA_STATEMENTS, SCHEMA_VERSION } from "@/lib/schema-statements.mjs";

/**
 * La app se instala y se migra sola.
 *
 * Las variables que crea la integración de Neon en Vercel quedan marcadas como
 * sensibles y no se pueden volver a leer, así que no hay forma cómoda de
 * correr migraciones desde afuera. En lugar de eso, el primer pedido que llega
 * compara la versión guardada con la del código y aplica lo que falte.
 *
 * Cuesta una consulta por arranque en frío: leer la versión.
 */
let listo: Promise<void> | null = null;

async function versionGuardada(): Promise<number> {
  try {
    const filas = (await sql`
      SELECT value FROM app_config WHERE key = 'schema_version'
    `) as { value: string }[];
    return Number(filas[0]?.value ?? 0);
  } catch {
    // Todavía no existe app_config: la base está vacía.
    return 0;
  }
}

async function migrar(): Promise<void> {
  if ((await versionGuardada()) >= SCHEMA_VERSION) return;

  for (const statement of SCHEMA_STATEMENTS) {
    try {
      await sql(statement);
    } catch (error) {
      // Dos arranques en frío simultáneos pueden crear lo mismo a la vez.
      // Postgres tira 42P07/42710/23505 y el resultado ya es el buscado.
      const code = codigoError(error);
      if (code !== "42P07" && code !== "42710" && code !== "23505") throw error;
    }
  }

  await sql`
    INSERT INTO app_config (key, value)
    VALUES ('schema_version', ${String(SCHEMA_VERSION)})
    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()
  `;
}

export function ensureSchema(): Promise<void> {
  // Si falla, se descarta la promesa para que el siguiente pedido reintente.
  listo ??= migrar().catch((error) => {
    listo = null;
    throw error;
  });
  return listo;
}
