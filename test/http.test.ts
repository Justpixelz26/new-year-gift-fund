import { expect, it } from "vitest";
import { Keypair } from "@solana/web3.js";
import nacl from "tweetnacl";
import bs58 from "bs58";
import { createApp, network } from "../server/http.js";
import { RULES_VERSION } from "../shared/config.js";
import { SOL, world } from "./fake.js";

async function site(policy = "open") {
  const w = await world(); await w.set("entryPolicy", policy); w.chain.bal = SOL; await w.run(1);
  const boss = Keypair.generate();
  const app = createApp({ engine: w.engine, origin: "https://gift.test", cronSecret: "s3cret", adminWallets: [boss.publicKey.toBase58()], turnstileSecret: null, turnstileSiteKey: null });
  const call = async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => {
    const r = await app(new Request(`https://gift.test/api/${path}`, { method, body: body ? JSON.stringify(body) : undefined, headers: { "content-type": "application/json", ...headers } }), path.split("?")[0]);
    return { status: r.status, body: (await r.json()) as any, cookie: r.headers.get("set-cookie")?.split(";")[0] ?? "" };
  };
  const signIn = async (k: Keypair) => {
    const wallet = k.publicKey.toBase58(); const n = (await call("GET", `nonce?wallet=${wallet}`)).body;
    const req = { wallet, nonce: n.nonce, signature: bs58.encode(nacl.sign.detached(new TextEncoder().encode(n.message), k.secretKey)) };
    return { req, ...(await call("POST", "session", req)) };
  };
  return { ...w, boss, call, signIn };
}
const accept = { adult: true, rules: RULES_VERSION };

it("signs in, enters once, and refuses replays and duplicates", async () => {
  const s = await site("holders"); const k = Keypair.generate(); const me = await s.signIn(k); expect(me.status).toBe(200);
  expect((await s.call("POST", "session", me.req)).status).toBe(401);
  expect((await s.call("POST", "enter", { drawing: 1, ...accept }, { cookie: me.cookie })).status).toBe(403);
  s.chain.held.set(k.publicKey.toBase58(), 5n);
  expect((await s.call("POST", "enter", { drawing: 1, rules: RULES_VERSION }, { cookie: me.cookie })).status).toBe(400);
  expect((await s.call("POST", "enter", { drawing: 1, ...accept }, { cookie: me.cookie, "x-vercel-ip-country": "KP" })).status).toBe(403);
  expect((await s.call("POST", "enter", { drawing: 1, ...accept }, { cookie: me.cookie })).body.already).toBe(false);
  expect((await s.call("POST", "enter", { drawing: 1, ...accept }, { cookie: me.cookie })).body.already).toBe(true);
  expect(await s.db.q("select * from nygf.entries")).toHaveLength(1);
  expect((await s.call("GET", "me", undefined, { cookie: me.cookie })).body.entries[0].counted).toBe(true);
  expect(JSON.stringify((await s.call("GET", "drawing?id=1")).body)).not.toMatch(/consent|country/);
});
it("lets anyone in free, but only a few times per connection", async () => {
  const s = await site(); const go = async (net: string) => { const me = await s.signIn(Keypair.generate()); return (await s.call("POST", "enter", { drawing: 1, ...accept }, { cookie: me.cookie, "x-real-ip": net })).status; };
  const got: number[] = []; for (let i = 0; i < 6; i++) got.push(await go(`2001:db8:1:2::${i + 1}`));
  expect(got).toEqual([200, 200, 200, 200, 200, 429]); expect(await go("203.0.113.9")).toBe(200);
  expect(network("2001:db8:1:2::9")).toBe(network("2001:0db8:0001:0002:ffff:1:2:3")); expect(network("2001:db8:1:3::9")).not.toBe(network("2001:db8:1:2::9"));
});
it("rejects expired requests, wrong signers and other sites", async () => {
  const s = await site(); const a = Keypair.generate(), b = Keypair.generate(); const wallet = a.publicKey.toBase58();
  const n = (await s.call("GET", `nonce?wallet=${wallet}`)).body; const bad = bs58.encode(nacl.sign.detached(new TextEncoder().encode(n.message), b.secretKey));
  expect((await s.call("POST", "session", { wallet, nonce: n.nonce, signature: bad })).status).toBe(401);
  const n2 = (await s.call("GET", `nonce?wallet=${wallet}`)).body; s.clock.t += 6 * 60_000;
  expect((await s.call("POST", "session", { wallet, nonce: n2.nonce, signature: bs58.encode(nacl.sign.detached(new TextEncoder().encode(n2.message), a.secretKey)) })).status).toBe(401);
  expect((await s.call("POST", "session", {}, { origin: "https://evil.test" })).status).toBe(403);
});
it("ends sessions, limits tries, and closes entry on time", async () => {
  const s = await site(); const k = Keypair.generate(); s.chain.held.set(k.publicKey.toBase58(), 1n); const me = await s.signIn(k);
  s.clock.t += 61 * 60_000; expect((await s.call("POST", "enter", { drawing: 1, ...accept }, { cookie: me.cookie })).status).toBe(409);
  s.clock.t += 12 * 3600_000; expect((await s.call("POST", "enter", { drawing: 1, ...accept }, { cookie: me.cookie })).status).toBe(401);
  let last = 0; for (let i = 0; i < 25; i++) last = (await s.call("GET", `nonce?wallet=${k.publicKey.toBase58()}`)).status; expect(last).toBe(429);
});
it("keeps the admin area and the job trigger private, and logs changes", async () => {
  const s = await site(); const guest = await s.signIn(Keypair.generate()); const boss = await s.signIn(s.boss);
  expect((await s.call("GET", "admin")).status).toBe(403); expect((await s.call("GET", "admin", undefined, { cookie: guest.cookie })).status).toBe(403);
  expect((await s.call("GET", "cron")).status).toBe(401); expect((await s.call("GET", "cron", undefined, { authorization: "Bearer s3cret" })).status).toBe(200);
  const set = (key: string, value: unknown) => s.call("POST", "admin/set", { key, value }, { cookie: boss.cookie });
  expect((await set("paused", true)).status).toBe(200); expect((await set("treasury", s.wallets[0])).status).toBe(400); expect((await set("tiers", [{ from: "1000", gift: "2000" }])).status).toBe(400); expect((await set("winner", "x")).status).toBe(400);
  expect((await s.call("GET", "admin", undefined, { cookie: boss.cookie })).body.log[0].action).toBe("set");
  expect((await s.call("GET", "state")).body.paused).toBe(true);
});
