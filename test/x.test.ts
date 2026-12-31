import { expect, it } from "vitest";
import { createHash } from "node:crypto";
import { createApp } from "../server/http.js";
import { XAccount, seal, unseal } from "../server/x.js";
import { world } from "./fake.js";

const app = { id: "client", secret: "shh" };
async function rig(username = "MidnightNY_2026") {
  const w = await world(), calls: { url: string; auth: string; body: string }[] = []; let n = 0; const s = { name: username, used: new Set<string>(), scope: "tweet.write" };
  const http = (async (url: string, o: any) => {
    const body = String(o.body ?? ""); calls.push({ url, auth: o.headers.authorization, body });
    const j = (status: number, v: unknown) => new Response(JSON.stringify(v), { status });
    if (url.endsWith("/oauth2/token")) {
      const p = new URLSearchParams(body), r = p.get("refresh_token");
      if (r && s.used.has(r)) return j(400, { error: "invalid_request" }); if (r) s.used.add(r);
      n++; return j(200, { access_token: `a${n}`, refresh_token: `r${n}`, expires_in: 7200, scope: s.scope });
    }
    if (url.endsWith("/users/me")) return j(200, { data: { username: s.name } });
    if (url.endsWith("/media/upload")) return j(200, { data: { id: "m1" } });
    return j(201, { data: { id: "99" } });
  }) as typeof fetch;
  const x = new XAccount(w.db, app, "MidnightNY_2026", () => w.clock.t, http); w.engine.e.x = x;
  const site = createApp({ engine: w.engine, x, origin: null, cronSecret: null, adminWallets: [], turnstileSecret: null, turnstileSiteKey: null });
  const get = (p: string) => site(new Request(`https://localhost/api/${p}`), p.split("?")[0]);
  const approve = async () => { const to = new URL((await get("x/connect")).headers.get("location")!); return { to, res: await get(`x/callback?code=c1&state=${to.searchParams.get("state")}`) }; };
  return { ...w, x, calls, s, get, approve };
}
it("connects the project's account, once per link, and stores the pass locked", async () => {
  const r = await rig(); const { to, res } = await r.approve(); const html = await res.text();
  expect(html).toContain("@MidnightNY_2026 is connected"); expect(to.origin + to.pathname).toBe("https://x.com/i/oauth2/authorize");
  expect(to.searchParams.get("redirect_uri")).toBe("https://midnight2027.com/api/x/callback"); expect(to.searchParams.get("scope")).toBe("tweet.read tweet.write users.read media offline.access");
  const p = new URLSearchParams(r.calls[0].body); expect(createHash("sha256").update(p.get("code_verifier")!).digest("base64url")).toBe(to.searchParams.get("code_challenge"));
  expect(r.calls[0].auth).toBe(`Basic ${Buffer.from("client:shh").toString("base64")}`);
  const [row] = await r.db.q("select value from nygf.config where key='x_tokens'"); expect(String(row.value)).not.toMatch(/"access"|"r1"/);
  expect(await (await r.get(`x/callback?code=c1&state=${to.searchParams.get("state")}`)).text()).toContain("expired");
  const state: any = await (await r.get("state")).json(); expect(state.checks.xPosts).toBe(true); expect(JSON.stringify(state)).not.toContain(String(row.value));
});
it("turns away any other account", async () => {
  const r = await rig("someone_else"); expect(await (await r.approve()).res.text()).toContain("different X account"); expect(await r.x.connected()).toBe(false); expect(await r.x.poster()).toBeNull();
});
it("renews the pass for hours on end, never reusing an old one", async () => {
  const r = await rig(); await r.approve();
  for (let i = 0; i < 6; i++) { r.clock.t += 2 * 3_600_000; expect(await (await r.x.poster())!("hi")).toBe("99"); }
  expect(r.calls.filter((c) => c.body.includes("grant_type=refresh_token"))).toHaveLength(6); expect(r.calls.at(-1)!.auth).toBe("Bearer a7");
});
it("can't be opened with the wrong key", () => {
  const t = { access: "a", refresh: "b", expires: 1 }; const x = seal(app, t); expect(unseal(app, x)).toEqual(t); expect(unseal({ ...app, secret: "no" }, x)).toBeNull(); expect(unseal(app, "junk")).toBeNull();
});
it("sends the owner's post with its picture once, after X allows pictures", async () => {
  const r = await rig(); await r.approve();
  await r.db.q("insert into nygf.outbox(body,image,post_at) values ('Hello','/post/a.jpg',$1)", [new Date(r.clock.t).toISOString()]);
  await r.engine.sendOutbox(); expect((await r.db.q("select status from nygf.outbox"))[0].status).toBe("waiting");
  r.s.scope = "tweet.write media"; await r.approve(); await r.engine.sendOutbox(); await r.engine.sendOutbox();
  expect((await r.db.q("select status, post_id from nygf.outbox"))[0]).toEqual({ status: "sent", post_id: "99" });
  const sent = r.calls.filter((c) => c.url.endsWith("/2/tweets")); expect(sent).toHaveLength(1); expect(JSON.parse(sent[0].body)).toEqual({ text: "Hello", media: { media_ids: ["m1"] } });
});
it("still announces a winner when X refuses the picture", async () => {
  const { winnerPost } = await import("../server/x.js"); const w = await world(); const sent: (number | undefined)[] = [];
  w.engine.e.x = { canSendPictures: async () => true, poster: async () => async (_t: string, i?: Uint8Array) => { if (i) throw new Error("X picture 400: no"); sent.push(1); return "5"; } };
  await w.db.q("insert into nygf.drawings(event_key,moment_id,gift_lamports,reserved_lamports,opens_at,closes_at,selects_at,drand_chain,drand_round,entry_policy,rules_version,status,entry_count,winner_wallet,paid_at) select 'x-pic',0,100000000,0,$1::timestamptz - interval '1 hour',$1::timestamptz - interval '5 minutes',$1::timestamptz - interval '1 minute','c',1,'open','v','paid',3,'7e8ndhMzZDM12rBt8y3sb5QXNDYP8gUFfN4AM5WckD2N',$1::timestamptz", [new Date(w.clock.t - 60_000).toISOString()]);
  await w.engine.announce(); await w.engine.announce(); expect(sent).toHaveLength(1); expect(winnerPost({ sol: "1", winner: "w", payout: null, entries: 1, place: null })).not.toContain("payment");
});
