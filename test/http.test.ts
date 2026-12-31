import midnights from "../src/data/midnights.json";
import { expect, it } from "vitest";
import { Keypair } from "@solana/web3.js";
import nacl from "tweetnacl";
import bs58 from "bs58";
import { createApp, network } from "../server/http.js";
import { RULES_VERSION } from "../shared/config.js";
import { SOL, world } from "./fake.js";

async function site(policy = "open", at?: number) {
  const w = await world(); if (at) w.clock.t = at; await w.set("entryPolicy", policy); w.chain.bal = SOL; await w.run(1);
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
  expect((await s.call("POST", "enter", { ...accept }, { cookie: me.cookie })).status).toBe(403);
  s.chain.held.set(k.publicKey.toBase58(), 5n);
  expect((await s.call("POST", "enter", { rules: RULES_VERSION }, { cookie: me.cookie })).status).toBe(400);
  expect((await s.call("POST", "enter", { ...accept }, { cookie: me.cookie, "x-vercel-ip-country": "KP" })).status).toBe(403);
  expect((await s.call("POST", "enter", { ...accept }, { cookie: me.cookie })).body.already).toBe(false);
  expect((await s.call("POST", "enter", { ...accept }, { cookie: me.cookie })).body.already).toBe(true);
  expect(await s.db.q("select * from nygf.signups")).toHaveLength(1);
  expect((await s.call("GET", "me", undefined, { cookie: me.cookie })).body.signedUp).toBe(true);
  expect(JSON.stringify((await s.call("GET", "drawing?id=1")).body)).not.toMatch(/consent|country/);
});
it("lets anyone in free, but only a few times per connection", async () => {
  const s = await site(); const go = async (net: string) => { const me = await s.signIn(Keypair.generate()); return (await s.call("POST", "enter", { ...accept }, { cookie: me.cookie, "x-real-ip": net })).status; };
  const got: number[] = []; for (let i = 0; i < 11; i++) { s.clock.t += 61_000; got.push(await go(`2001:db8:1:2::${(i + 1).toString(16)}`)); }
  expect(got).toEqual([...Array(10).fill(200), 429]); expect(await go("203.0.113.9")).toBe(200);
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
it("ends sessions, limits tries, and keeps sign-up open between gifts", async () => {
  const s = await site(); const k = Keypair.generate(); s.chain.held.set(k.publicKey.toBase58(), 1n); const me = await s.signIn(k);
  s.clock.t += 61 * 60_000; expect((await s.call("POST", "enter", { ...accept }, { cookie: me.cookie })).status).toBe(200);
  s.clock.t += 12 * 3600_000; expect((await s.call("POST", "enter", { ...accept }, { cookie: me.cookie })).status).toBe(401);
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
it("one sign-up covers every later gift, holders are added by themselves, and anyone can leave", async () => {
  const s = await site(); const k = Keypair.generate(), me = await s.signIn(k), a = k.publicKey.toBase58(); const [whale, dust, pool, gone] = s.wallets;
  await s.call("POST", "enter", { ...accept }, { cookie: me.cookie }); const FULL = 100_000_000_000n;
  s.chain.held.set(whale, FULL).set(dust, FULL - 1n).set(pool, FULL * 9n).set(gone, FULL).set(s.boss.publicKey.toBase58(), FULL); s.chain.pools.add(pool);
  s.engine.e.insiders = [s.boss.publicKey.toBase58()];
  await s.db.q("insert into nygf.signups(wallet,registered_at,left_at) values ($1,now(),now())", [gone]);
  await s.run(75); s.chain.bal = 2n * SOL; await s.run(150);
  const done = (await s.drawings()).filter((d) => d.status === "paid"); expect(done.length).toBeGreaterThanOrEqual(2);
  for (const d of done) expect([...d.entry_list].sort()).toEqual([a, whale].sort());
  expect((await s.call("GET", "state")).body).toMatchObject({ signups: 1, signup: true });
  s.chain.held.set(whale, 0n); expect((await s.call("POST", "leave", {}, { cookie: me.cookie })).status).toBe(200);
  expect((await s.call("GET", "me", undefined, { cookie: me.cookie })).body.left).not.toBe(undefined);
  await s.run(130); expect((await s.drawings()).some((d) => d.status === "void" && /Nobody/.test(d.void_reason))).toBe(true);
});
it("uses the saved holder list when Solana's index is down, and never draws without one", async () => {
  const s = await site(); s.chain.held.set(s.wallets[0], 100_000_000_000n); await s.run(60); s.chain.holdersDown = true; await s.run(12);
  expect((await s.drawings())[0].entry_list).toEqual([s.wallets[0]]);
  await s.run(80); const d = (await s.drawings())[1]; expect(d.status).toBe("void"); expect(d.void_reason).toMatch(/in time/);
});
it("takes sign-ups before the coin exists, but not from the owner", async () => {
  const s = await site(); await s.db.q("delete from nygf.config where key='mint'"); const me = await s.signIn(Keypair.generate()), boss = await s.signIn(s.boss);
  expect((await s.call("POST", "enter", { ...accept }, { cookie: me.cookie })).status).toBe(200); expect((await s.call("POST", "enter", { ...accept }, { cookie: boss.cookie })).status).toBe(403);
});
it("opens the first midnight gift as soon as the coin is live, one at a time, with everyone who signed up in it", async () => {
  const s = await site("open", midnights.moments[0].at * 1000 - 100 * 60_000), k = Keypair.generate(), me = await s.signIn(k);
  let d = await s.drawings(); expect(d.map((x) => [Number(x.moment_id), x.status])).toEqual([[0, "open"]]);
  await s.call("POST", "enter", { ...accept }, { cookie: me.cookie });
  await s.run(30); expect(await s.drawings()).toHaveLength(1);
  await s.run(72); d = await s.drawings(); expect(d[0].entry_list).toEqual([k.publicKey.toBase58()]); expect(d[0].status).toBe("paid"); expect(d.some((x) => Number(x.moment_id) === 1)).toBe(true);
});
