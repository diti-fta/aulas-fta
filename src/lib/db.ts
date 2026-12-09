import { neon } from "@neondatabase/serverless";

export type Row = Record<string, unknown>;

/**
 * Las dos formas de llamarlo que ofrece el cliente de Neon: como plantilla
 * etiquetada, sql`SELECT ...`, o como función común, sql(texto, parametros),
 * para las consultas que se arman en tiempo de ejecución.
 *
 * Ojo: este cliente de Neon (0.10) no tiene `.query()`.
 */
export type SqlClient = {
  (strings: TemplateStringsArray, ...values: unknown[]): Promise<Row[]>;
  (text: string, params?: unknown[]): Promise<Row[]>;
};

/** Una consulta suelta, para mandar varias juntas en una transacción. */
export type Consulta = { text: string; params?: unknown[] };

const connectionString =
  process.env.DATABASE_URL ??
  process.env.POSTGRES_URL ??
  process.env.NEON_DATABASE_URL;

if (!connectionString) {
  throw new Error(
    "Falta DATABASE_URL. Copiá .env.example a .env.local y completá la cadena de Neon."
  );
}

/**
 * Desarrollo local sin Neon.
 *
 * Con DATABASE_URL=pglite://.pgdata la app levanta un Postgres embebido dentro
 * del propio proceso, guardado en esa carpeta. Sirve para probar todo sin
 * internet ni cuenta; en Vercel siempre corre contra Neon.
 */
type LocalDb = {
  query: (t: string, p?: unknown[]) => Promise<{ rows: unknown[] }>;
  transaction: <T>(fn: (tx: LocalDb) => Promise<T>) => Promise<T>;
};

function createLocal(directory: string) {
  // El hot reload de Next recarga el módulo y abriría una segunda instancia
  // sobre la misma carpeta, así que la conexión vive en globalThis.
  const cache = globalThis as typeof globalThis & {
    __pglite?: Promise<LocalDb>;
    __pgliteQueue?: Promise<unknown>;
  };

  const getDb = () => {
    cache.__pglite ??= Promise.all([
      import("@electric-sql/pglite"),
      // La regla «dos usos del mismo aula no se pisan» necesita btree_gist.
      // Neon la trae instalada; PGlite hay que cargarla a mano.
      import("@electric-sql/pglite/contrib/btree_gist"),
    ]).then(
      ([{ PGlite }, { btree_gist }]) =>
        new PGlite(directory, { extensions: { btree_gist } }) as unknown as LocalDb
    );
    return cache.__pglite;
  };

  // PGlite es un Postgres en WebAssembly de un solo hilo: dos consultas a la
  // vez lo trincan. Se encadenan de a una. Neon no necesita nada de esto.
  const enCola = <T>(fn: (db: LocalDb) => Promise<T>): Promise<T> => {
    const next = Promise.resolve(cache.__pgliteQueue)
      .catch(() => undefined)
      .then(async () => fn(await getDb()));
    cache.__pgliteQueue = next;
    return next;
  };

  const sql = function sql(
    first: TemplateStringsArray | string,
    ...rest: unknown[]
  ): Promise<Row[]> {
    let text: string;
    let params: unknown[];
    if (typeof first === "string") {
      text = first;
      params = (rest[0] as unknown[]) ?? [];
    } else {
      text = first.reduce(
        (acc, part, i) => acc + part + (i < rest.length ? `$${i + 1}` : ""),
        ""
      );
      params = rest;
    }
    return enCola(async (db) => (await db.query(text, params)).rows as Row[]);
  } as SqlClient;

  const transaccion = (consultas: Consulta[]): Promise<Row[][]> =>
    enCola((db) =>
      db.transaction(async (tx) => {
        const salida: Row[][] = [];
        for (const c of consultas) {
          salida.push((await tx.query(c.text, c.params ?? [])).rows as Row[]);
        }
        return salida;
      })
    );

  return { sql, transaccion };
}

function createNeon(url: string) {
  const cliente = neon(url);
  const sql = cliente as unknown as SqlClient;
  const transaccion = async (consultas: Consulta[]): Promise<Row[][]> => {
    const resultado = await cliente.transaction(
      consultas.map((c) => cliente(c.text, c.params ?? []))
    );
    return resultado as unknown as Row[][];
  };
  return { sql, transaccion };
}

const cliente = connectionString.startsWith("pglite:")
  ? createLocal(connectionString.replace(/^pglite:(\/\/)?/, "") || ".pgdata")
  : createNeon(connectionString);

export const sql: SqlClient = cliente.sql;

/** Todo o nada: si una consulta falla, no queda aplicada ninguna. */
export const transaccion: (consultas: Consulta[]) => Promise<Row[][]> =
  cliente.transaccion;

/** El código de error de Postgres, si lo hay. */
export function codigoError(error: unknown): string | undefined {
  const e = error as { code?: string; cause?: { code?: string } };
  return e?.code ?? e?.cause?.code;
}

/** 23P01: la base rechazó dos usos del mismo aula que se pisan. */
export function esSuperposicion(error: unknown): boolean {
  return codigoError(error) === "23P01";
}
