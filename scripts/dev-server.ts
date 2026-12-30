/** Local API with a made-up treasury, for building the interface. It is never deployed: api/index.ts is the only production entry. */
import { createServer } from "node:http";
import { createApp } from "../server/http.js";
import { SOL, world } from "../test/fake.js";
const scene = process.argv[2] ?? "empty";
const w = await world(Date.now());
if (scene === "full") {
  // Build some history in fast-forward, then hand the clock back to real time.
  const { MOMENTS } = { MOMENTS: (await import("../src/data/midnights.json", { with: { type: "json" } })).default.moments };
  w.clock.t = (MOMENTS.at(-1)!.at + 3600) * 1000; w.chain.pending = 4n * SOL; w.chain.bal = SOL / 5n;
  for (let r = 0; r < 4; r++) { await w.run(8); for (const d of await w.drawings()) if (d.status === "open") for (const x of w.wallets) await w.enter(Number(d.id), x).catch(() => {}); await w.run(66); w.chain.pending = SOL; }
  await w.run(12);
} else if (scene === "empty") { await w.db.q("delete from nygf.config"); w.clock.t = Date.now(); }
if (scene !== "empty") await w.engine.archive();
const app = createApp({ engine: w.engine, origin: null, cronSecret: null, adminWallets: [], turnstileSecret: null, turnstileSiteKey: null });
createServer(async (q, s) => {
  const url = `http://localhost:8788${q.url}`; let b = ""; for await (const c of q) b += c;
  const r = await app(new Request(url, { method: q.method, headers: q.headers as never, body: b || undefined }), new URL(url).pathname.replace(/^\/api\//, ""));
  s.writeHead(r.status, Object.fromEntries(r.headers)); s.end(await r.text());
}).listen(8788, () => console.log(`dev api: ${scene}`));
