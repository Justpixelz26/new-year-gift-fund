import { SITE } from "../shared/config.js";
import { DRAND } from "../shared/draw.js";
import type { Feeds } from "./engine.js";

const json = async (url: string, headers: Record<string, string> = {}) => {
  const r = await fetch(url, { headers, signal: AbortSignal.timeout(6000) });
  if (!r.ok) throw new Error(`${new URL(url).host} answered ${r.status}`);
  return r.json() as Promise<any>;
};
/** "123.456789" to whole millionths, without floating point. */
export function micros(text: string): bigint {
  const m = /^(\d+)(?:\.(\d+))?$/.exec(text);
  if (!m) throw new Error("Unreadable price");
  return BigInt(m[1]) * 1_000_000n + BigInt((m[2] ?? "").slice(0, 6).padEnd(6, "0"));
}
export const feeds: Feeds = {
  async beacon(round) {
    let last: unknown;
    for (const host of DRAND.hosts) {
      try {
        const j = await json(`${host}/${DRAND.chain}/public/${round}`);
        if (Number(j.round) !== round || typeof j.signature !== "string") throw new Error(`${host} sent a different round`);
        return j.signature;
      } catch (e) { last = e; }
    }
    throw new Error(`Randomness isn't reachable yet: ${(last as Error)?.message}`);
  },
  async solUsdMicros() {
    const mint = "So11111111111111111111111111111111111111112";
    try {
      const j = await json(`https://api.jup.ag/price/v3?ids=${mint}`, process.env.JUPITER_API_KEY ? { "x-api-key": process.env.JUPITER_API_KEY } : {});
      return micros(Number(j[mint].usdPrice).toFixed(6));
    } catch {
      return micros(String((await json("https://api.coinbase.com/v2/prices/SOL-USD/spot")).data.amount));
    }
  },
  async picture(path) {
    const r = await fetch(`${SITE.url}${path}`, { signal: AbortSignal.timeout(15_000) });
    if (!r.ok || !/^image\//.test(r.headers.get("content-type") ?? "")) throw new Error(`The picture ${path} isn't on the site`);
    return new Uint8Array(await r.arrayBuffer());
  },
};
