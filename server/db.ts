export type Row = Record<string, any>;
export interface Db { q<T extends Row = Row>(sql: string, params?: unknown[]): Promise<T[]> }

export async function connect(url: string): Promise<Db> {
  const { default: postgres } = await import("postgres");
  const sql = postgres(url, {
    prepare: false, max: 3, idle_timeout: 20, connect_timeout: 10, ssl: "require",
    types: { bigint: { to: 20, from: [20], serialize: (x: bigint) => x.toString(), parse: (x: string) => BigInt(x) } },
  });
  return { q: async (text, params = []) => (await sql.unsafe(text, params.map(plain) as never[])) as never };
}
/** Money leaves the app as text so nothing ever passes through a floating-point number. */
export const plain = (p: unknown) => (typeof p === "bigint" ? p.toString() : p);
