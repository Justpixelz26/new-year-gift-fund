import pg from "pg";
export type Row = Record<string, any>;
export interface Db { q<T extends Row = Row>(sql: string, params?: unknown[]): Promise<T[]> }

/** Money leaves the app as text so nothing ever passes through a floating-point number. */
export const plain = (p: unknown) => (typeof p === "bigint" ? p.toString() : p);

export function connect(url: string, ssl = true): Db {
  const types = { getTypeParser: ((oid: number, format: any) => (oid === 20 ? (v: string) => BigInt(v) : pg.types.getTypeParser(oid, format))) as typeof pg.types.getTypeParser };
  // One query at a time per connection. Supabase's transaction pooler stalls when a driver sends several without waiting.
  const pool = new pg.Pool({
    connectionString: url, max: 3, idleTimeoutMillis: 10_000, connectionTimeoutMillis: 10_000, query_timeout: 25_000,
    ssl: ssl ? { rejectUnauthorized: false } : false, types,
  });
  pool.on("error", (e) => console.warn("database connection dropped", e.message));
  return { q: async (text, params = []) => (await pool.query(text, params.map(plain))).rows as never };
}
