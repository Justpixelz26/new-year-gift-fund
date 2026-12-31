import { randomBytes, createHash, timingSafeEqual } from "node:crypto";
import nacl from "tweetnacl";
import bs58 from "bs58";
import { BLOCKED_COUNTRIES, BLOCKED_REGIONS, DEFAULTS, RENT_MINIMUM, RULES_VERSION, SITE, giftFor, tiersFor } from "../shared/config.js";
import { ALGORITHM, DRAND } from "../shared/draw.js";
import midnights from "../src/data/midnights.json" with { type: "json" };
import type { Engine } from "./engine.js";
import type { Row } from "./db.js";
import type { XAccount } from "./x.js";
import { jsonSafe, loadSettings, saveSetting, type Settings } from "./settings.js";

export type HttpEnv = { engine: Engine; x?: XAccount | null; origin: string | null; cronSecret: string | null; adminWallets: string[]; turnstileSecret: string | null; turnstileSiteKey: string | null };
class Stop extends Error { constructor(readonly status: number, message: string) { super(message); } }
const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const same = (a: string, b: string) => timingSafeEqual(Buffer.from(sha(a)), Buffer.from(sha(b)));
const reply = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(jsonSafe(body)), { status, headers: { "content-type": "application/json", "cache-control": "no-store", ...headers } });
const SESSION_HOURS = 12;
const isAddress = (w: unknown): w is string => typeof w === "string" && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(w) && bs58.decode(w).length === 32;

/** The first 64 bits of an IPv6 address. */
export function network(a: string) {
  const [head, tail] = a.split("::"), l = head ? head.split(":") : [], r = tail ? tail.split(":") : [];
  const full = a.includes("::") ? [...l, ...Array(Math.max(0, 8 - l.length - r.length)).fill("0"), ...r] : l;
  return full.slice(0, 4).map((x) => parseInt(x || "0", 16).toString(16)).join(":");
}

export function createApp(h: HttpEnv) {
  const { engine } = h;
  const { db, chain } = engine.e;
  const now = () => engine.e.now();
  const iso = (ms: number) => new Date(ms).toISOString();

  async function limit(bucket: string, max: number, seconds: number) {
    const [r] = await db.q(
      `insert into nygf.rate_limits(bucket,hits,resets_at) values ($1,1,$2) on conflict (bucket) do update set
       hits = case when nygf.rate_limits.resets_at < $3 then 1 else nygf.rate_limits.hits + 1 end,
       resets_at = case when nygf.rate_limits.resets_at < $3 then excluded.resets_at else nygf.rate_limits.resets_at end returning hits`,
      [bucket, iso(now() + seconds * 1000), iso(now())]);
    if (r.hits > max) throw new Stop(429, "Too many tries. Wait a minute and try again.");
  }
  const ip = (req: Request) => {
    const a = (req.headers.get("x-real-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0] ?? "local").trim();
    // One home has billions of IPv6 addresses, so count its whole network as one connection.
    return sha((a.includes(":") ? network(a) : a) + (h.cronSecret ?? "")).slice(0, 24);
  };
  const robot = async (token: unknown) => {
    if (!h.turnstileSecret) return;
    const r = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ secret: h.turnstileSecret, response: String(token ?? "") }) });
    if (!((await r.json()) as { success?: boolean }).success) throw new Stop(403, "The robot check didn't pass. Reload and try again.");
  };
  const session = async (req: Request) => {
    const token = /(?:^|; )nygf=([a-f0-9]{64})/.exec(req.headers.get("cookie") ?? "")?.[1];
    if (!token) return null;
    return (await db.q("select wallet, authenticated_at, expires_at from nygf.sessions where token_hash=$1 and expires_at > $2", [sha(token), iso(now())]))[0] ?? null;
  };
  const admin = async (req: Request) => {
    const s = await session(req);
    if (!s || !h.adminWallets.includes(s.wallet)) throw new Stop(403, "This wallet isn't an administrator.");
    return s.wallet as string;
  };
  const body = async (req: Request) => {
    if (h.origin && req.headers.get("origin") && req.headers.get("origin") !== h.origin && req.headers.get("origin") !== new URL(req.url).origin) throw new Stop(403, "Wrong site.");
    if (!(req.headers.get("content-type") ?? "").includes("application/json")) throw new Stop(415, "Send JSON.");
    const t = await req.text();
    if (t.length > 8000) throw new Stop(413, "Too large.");
    try { return JSON.parse(t) as Record<string, any>; } catch { throw new Stop(400, "Unreadable request."); }
  };

  const publicDrawing = (d: Row) => ({
    id: Number(d.id), status: d.status, voidReason: d.void_reason, moment: d.moment_id, gift: String(d.gift_lamports), policy: d.entry_policy, rules: d.rules_version,
    opensAt: d.opens_at, closesAt: d.closes_at, selectsAt: d.selects_at, round: Number(d.drand_round), entries: d.entry_count ?? null,
    commitment: d.commitment, committedAt: d.committed_at, memo: d.memo_signature, winner: d.winner_wallet, winnerIndex: d.winner_index, drawnAt: d.drawn_at,
    payout: d.payout_signature, paidAt: d.paid_at,
  });
  const LIST = "select d.* from nygf.drawings d";

  /** People can sign up before the coin launches. It only needs the rules, a sponsor and the robot check. */
  const signupOpen = (s: Settings) => Boolean(s.counselApproved && s.sponsorName && s.sponsorContact && !s.paused && !s.stopped && (engine.e.robotCheck || s.entryPolicy === "holders"));

  const xReturn = `${h.origin ?? SITE.url}/api/x/callback`;
  const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const page = (title: string, text: string) => new Response(`<!doctype html><meta name="viewport" content="width=device-width"><title>${esc(title)}</title><style>body{background:#000;color:#f4f6fb;font:18px/1.5 system-ui;margin:0;padding:18vh 24px;max-width:560px}h1{font-size:32px;line-height:1.15}</style><h1>${esc(title)}</h1><p>${esc(text)}</p>`, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "referrer-policy": "no-referrer" } });

  async function state() {
    const s = await engine.current();
    const [blockers, snap, totals, txs, live, done, route] = await Promise.all([
      engine.blockers(s),
      db.q("select * from nygf.snapshots order by id desc limit 1"),
      db.q(`select coalesce(sum(lamports) filter (where type='creator_fee'),0)::text as fees, coalesce(sum(lamports) filter (where type='gift'),0)::text as gifts,
            coalesce(sum(fee_lamports),0)::text as network, coalesce(sum(lamports) filter (where type='deposit'),0)::text as deposits from nygf.treasury_tx`),
      db.q("select signature,direction,lamports::text,fee_lamports::text,type,block_time,drawing_id from nygf.treasury_tx order by slot desc limit 12"),
      db.q(`${LIST} where d.status in ('open','committed','drawn','paying') order by d.selects_at`),
      db.q(`${LIST} where d.status in ('paid','void') order by d.id desc limit 12`),
      engine.get<any>("fee_route"),
    ]);
    const paid = (await db.q("select count(*)::int as n, coalesce(sum(gift_lamports),0)::text as total from nygf.drawings where status='paid'"))[0];
    const t = snap[0], given = await engine.given(), signups = (await db.q("select count(*)::int as n from nygf.signups where left_at is null"))[0].n, held = await engine.get<{ entered?: number }>("holders");
    const reserved = await engine.reserved();
    const free = t ? BigInt(String(t.confirmed_lamports)) - s.feeReserve - RENT_MINIMUM - reserved : 0n;
    const spendable = free > 0n ? free : 0n;
    return {
      now: now(), live: blockers.length === 0, stage: !s.mint || !s.treasury ? "token" : s.paused ? "paused" : s.stopped ? "ended" : blockers.length ? "setup" : "live", mint: s.mint, treasury: s.treasury, paused: s.paused, policy: s.entryPolicy, rulesVersion: RULES_VERSION,
      sponsor: s.sponsorName ? { name: s.sponsorName, contact: s.sponsorContact } : null, turnstileSiteKey: h.turnstileSiteKey,
      // Yes or no only, so the setup can be checked from outside without showing anything private.
      checks: { signerMatches: Boolean(s.treasury && engine.e.signerAddress === s.treasury), robotCheck: engine.e.robotCheck, helius: Boolean(engine.e.helius), xKeys: Boolean(h.x), xPosts: h.x ? await h.x.connected() : false, livePayouts: engine.e.livePayouts },
      ca: s.mint ?? (await loadSettings(db)).mint, signup: signupOpen(s), signups, holdersEntered: s.mint ? held?.entered ?? null : null, holderMinimum: s.holderMinimum,
      stopBelowUsd: s.stopBelowUsd, marketCap: s.mint ? await engine.get("market_cap") : null,
      plan: s.plan.slice(given), given, tiers: s.tiers, feeReserve: s.feeReserve, windowMinutes: s.windowMinutes, midnightOpenMinutes: s.midnightOpenMinutes, midnightCloseMinutes: s.midnightCloseMinutes, selectDelayMinutes: s.selectDelayMinutes,
      feeRoute: route ? { ok: route.ok, locked: route.locked, reason: route.reason ?? null } : null,
      treasuryState: t ? {
        confirmed: t.confirmed_lamports, pending: t.pending_lamports, reserved, spendable, nextGift: giftFor(spendable, tiersFor(given, s.plan, s.tiers)),
        usdMicros: t.sol_usd_micros, priceAt: t.price_at, holders: t.holders, holdersAt: t.holders_at, takenAt: t.taken_at, stale: now() - +new Date(t.taken_at) > 15 * 60_000,
      } : null,
      totals: { fees: totals[0].fees, gifts: totals[0].gifts, network: totals[0].network, deposits: totals[0].deposits, completed: paid.n, distributed: paid.total },
      transactions: txs, drawings: live.map(publicDrawing), history: done.map(publicDrawing),
    };
  }

  const routes: Record<string, (req: Request, url: URL) => Promise<Response>> = {
    "GET state": async () => reply(await state(), 200, { "cache-control": "public, s-maxage=10, stale-while-revalidate=30" }),
    "GET history": async (_, url) => {
      const before = Number(url.searchParams.get("before") ?? 2 ** 31);
      return reply((await db.q(`${LIST} where d.status in ('paid','void') and d.id < $1 order by d.id desc limit 30`, [Number.isSafeInteger(before) ? before : 2 ** 31])).map(publicDrawing));
    },
    // Asks Cloudflare whether our secret key is real, using an answer that can't pass. Shows only yes or no.
    "GET robot": async () => {
      if (!h.turnstileSecret) return reply({ secret: false, codes: ["missing"] });
      const j: any = await (await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ secret: h.turnstileSecret, response: "setup-check" }) })).json();
      const codes: string[] = j["error-codes"] ?? []; return reply({ secret: !codes.some((c) => c.includes("secret")), codes }, 200, { "cache-control": "public, s-maxage=600" });
    },
    "GET archive": async () => reply((await db.q(
      `select c.moment_id as moment, c.at, c.recorded_at,
        (select json_build_object('id', d.id, 'gift', d.gift_lamports::text, 'winner', d.winner_wallet, 'payout', d.payout_signature) from nygf.drawings d where d.moment_id = c.moment_id and d.winner_wallet is not null) as gift
       from nygf.celebrations c order by c.at`)), 200, { "cache-control": "public, s-maxage=20, stale-while-revalidate=60" }),
    "GET drawing": async (_, url) => {
      const id = Number(url.searchParams.get("id"));
      if (!Number.isSafeInteger(id) || id < 1) throw new Stop(400, "Which drawing?");
      const d = (await db.q(`${LIST} where d.id=$1`, [id]))[0];
      if (!d) throw new Stop(404, "There is no drawing with that number.");
      return reply({ ...publicDrawing(d), algorithm: ALGORITHM, drand: { name: DRAND.name, chain: DRAND.chain, signature: d.drand_signature, randomness: d.randomness }, entryList: d.entry_list });
    },
    "GET nonce": async (req, url) => {
      const wallet = url.searchParams.get("wallet");
      if (!isAddress(wallet)) throw new Stop(400, "That isn't a Solana wallet address.");
      await limit(`nonce:${ip(req)}`, 20, 60);
      const nonce = randomBytes(16).toString("hex");
      const expires = iso(now() + 5 * 60_000);
      const host = h.origin ? new URL(h.origin).host : url.host;
      const message = `${host} wants you to sign in with your Solana account:\n${wallet}\n\nThis only proves the wallet is yours. It is free and can't move any funds.\n\nNonce: ${nonce}\nIssued At: ${iso(now())}\nExpiration Time: ${expires}`;
      await db.q("insert into nygf.nonces(nonce,wallet,message,expires_at) values ($1,$2,$3,$4)", [nonce, wallet, message, expires]);
      return reply({ nonce, message });
    },
    "POST session": async (req) => {
      const b = await body(req);
      await limit(`session:${ip(req)}`, 15, 60);
      if (!isAddress(b.wallet) || typeof b.nonce !== "string" || typeof b.signature !== "string") throw new Stop(400, "The sign-in is incomplete.");
      // Marking it used and reading it is one step, so the same signature never works twice.
      const n = (await db.q("update nygf.nonces set used_at=$3 where nonce=$1 and wallet=$2 and used_at is null and expires_at > $3 returning message", [b.nonce, b.wallet, iso(now())]))[0];
      if (!n) throw new Stop(401, "This sign-in request has expired. Try again.");
      let ok = false;
      try { ok = nacl.sign.detached.verify(new TextEncoder().encode(n.message), bs58.decode(b.signature), bs58.decode(b.wallet)); } catch { ok = false; }
      if (!ok) throw new Stop(401, "The signature doesn't match this wallet.");
      const token = randomBytes(32).toString("hex");
      await db.q("insert into nygf.sessions(token_hash,wallet,authenticated_at,expires_at) values ($1,$2,$3,$4)", [sha(token), b.wallet, iso(now()), iso(now() + SESSION_HOURS * 3_600_000)]);
      return reply({ wallet: b.wallet, admin: h.adminWallets.includes(b.wallet) }, 200, { "set-cookie": `nygf=${token}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${SESSION_HOURS * 3600}` });
    },
    "POST logout": async (req) => {
      const token = /(?:^|; )nygf=([a-f0-9]{64})/.exec(req.headers.get("cookie") ?? "")?.[1];
      if (token) await db.q("delete from nygf.sessions where token_hash=$1", [sha(token)]);
      return reply({}, 200, { "set-cookie": "nygf=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0" });
    },
    "GET me": async (req) => {
      const s = await session(req);
      if (!s) return reply({ wallet: null });
      const [row, wins, st] = await Promise.all([
        db.q("select registered_at, left_at from nygf.signups where wallet=$1", [s.wallet]),
        db.q("select id::int as drawing, gift_lamports::text as gift, status from nygf.drawings where winner_wallet=$1 order by id desc limit 40", [s.wallet]),
        engine.current(),
      ]);
      let holds = false;
      if (st.mint) try { holds = ((await chain.holdings(st.mint, [s.wallet])).get(s.wallet) ?? 0n) >= st.holderMinimum; } catch { /* Shown as not holding until Solana answers. */ }
      return reply({ wallet: s.wallet, admin: h.adminWallets.includes(s.wallet), signedUp: Boolean(row[0] && !row[0].left_at), left: Boolean(row[0]?.left_at), holds, wins });
    },
    "POST enter": async (req) => {
      const s = await session(req);
      if (!s) throw new Stop(401, "Connect your wallet first.");
      const b = await body(req);
      await limit(`enter:${ip(req)}`, 10, 60);
      const place = req.headers.get("x-vercel-ip-country");
      if (place && (BLOCKED_COUNTRIES.includes(place) || BLOCKED_REGIONS.includes(`${place}-${req.headers.get("x-vercel-ip-country-region")}`))) throw new Stop(403, "Entry isn't available in your location.");
      if (b.adult !== true || b.rules !== RULES_VERSION) throw new Stop(400, "Accept the official rules to enter.");
      await robot(b.turnstile);
      const st = await engine.current();
      if (!signupOpen(st)) throw new Stop(409, "Sign-up isn't open right now.");
      if (h.adminWallets.includes(s.wallet) || s.wallet === st.treasury) throw new Stop(403, "The project's own wallets can't take part.");
      if (st.entryPolicy === "holders" && (!st.mint || ((await chain.holdings(st.mint, [s.wallet])).get(s.wallet) ?? 0n) <= 0n)) throw new Stop(403, "This wallet doesn't hold the coin right now, so it can't enter.");
      const before = (await db.q("select left_at from nygf.signups where wallet=$1", [s.wallet]))[0];
      if (before && !before.left_at) return reply({ already: true });
      try { await limit(`signup:${ip(req)}`, DEFAULTS.signupsPerConnection, 14 * 86400); } catch { throw new Stop(429, "This connection has reached its sign-up limit."); }
      await db.q("insert into nygf.signups(wallet,registered_at,consent) values ($1,$2,$3::text::jsonb) on conflict (wallet) do update set registered_at=excluded.registered_at, consent=excluded.consent, left_at=null",
        [s.wallet, iso(now()), JSON.stringify({ rules: RULES_VERSION, adult: true, country: place, signed: s.authenticated_at })]);
      return reply({ already: false });
    },
    // Takes a wallet out of every gift that hasn't locked its list yet, including one that was in only because it holds the coin.
    "POST leave": async (req) => {
      const s = await session(req);
      if (!s) throw new Stop(401, "Connect your wallet first.");
      await body(req);
      await limit(`enter:${ip(req)}`, 10, 60);
      await db.q("insert into nygf.signups(wallet,registered_at,left_at) values ($1,$2,$2) on conflict (wallet) do update set left_at=excluded.left_at", [s.wallet, iso(now())]);
      return reply({ ok: true });
    },
    // The owner opens this once and approves on X. Anyone may start it, but only the project's own X account is accepted at the end.
    "GET x/connect": async (req) => {
      if (!h.x) return page("X isn't set up yet", "Add X_CLIENT_ID and X_CLIENT_SECRET in Vercel first, then redeploy.");
      await limit(`x:${ip(req)}`, 10, 600);
      const state = randomBytes(24).toString("base64url"), verifier = randomBytes(48).toString("base64url");
      await db.q("insert into nygf.nonces(nonce,wallet,message,expires_at) values ($1,'x-connect',$2,$3)", [state, verifier, iso(now() + 10 * 60_000)]);
      return new Response(null, { status: 302, headers: { location: h.x.authorizeUrl(state, verifier, xReturn), "cache-control": "no-store" } });
    },
    "GET x/callback": async (req, url) => {
      if (!h.x) return page("X isn't set up yet", "Add X_CLIENT_ID and X_CLIENT_SECRET in Vercel first, then redeploy.");
      await limit(`x:${ip(req)}`, 10, 600);
      const code = url.searchParams.get("code"), state = url.searchParams.get("state");
      const again = "Open midnight2027.com/api/x/connect to try again.";
      if (!code || !state) return page("X wasn't connected", `The request was cancelled on X. ${again}`);
      const n = (await db.q("update nygf.nonces set used_at=$2 where nonce=$1 and wallet='x-connect' and used_at is null and expires_at > $2 returning message", [state, iso(now())]))[0];
      if (!n) return page("That link has expired", again);
      try {
        const r = await h.x.connect(code, n.message, xReturn);
        return r.ok ? page(`@${r.name} is connected`, "Winners will be posted there automatically. You can close this page.") : page("That's a different X account", `You approved it as @${r.name}. Switch to @${SITE.x} on X first. ${again}`);
      } catch (err) { console.error("x connect", (err as Error).message); return page("X didn't accept it", `${(err as Error).message}. ${again}`); }
    },
    // The stream page reports whether its browser let the music start, so a silent stream can be explained.
    "GET sound": async (req, url) => {
      await limit(`sound:${ip(req)}`, 6, 600);
      console.log("stream sound", url.searchParams.get("is") === "on" ? "on" : "blocked", /Linux x86/.test(req.headers.get("user-agent") ?? "") ? "server browser" : "visitor");
      return reply({ ok: true });
    },
    "GET cron": async (req) => {
      if (!h.cronSecret || !same(req.headers.get("authorization") ?? "", `Bearer ${h.cronSecret}`)) throw new Stop(401, "No.");
      await engine.tick();
      return reply({ ok: true });
    },
    "GET admin": async (req) => {
      const wallet = await admin(req);
      const s = await loadSettings(db);
      const [jobs, log, payouts] = await Promise.all([
        db.q("select idempotency_key,job_type,status,retries,error,started_at,finished_at from nygf.jobs where status<>'done' or started_at > now() - interval '15 minutes' order by started_at desc limit 60"),
        db.q("select * from nygf.admin_log order by id desc limit 30"),
        db.q("select id,drawing_id,recipient,lamports::text,signature,status,error,created_at from nygf.payouts order by created_at desc limit 30"),
      ]);
      return reply({ wallet, settings: s, blockers: await engine.blockers(s), signer: engine.e.signerAddress, livePayouts: engine.e.livePayouts, feeRoute: await engine.get("fee_route"), jobs, log, payouts });
    },
    "POST admin/set": async (req) => {
      const wallet = await admin(req);
      const b = await body(req);
      try { await saveSetting(db, wallet, String(b.key), b.value); } catch (e) { throw new Stop(400, (e as Error).message); }
      return reply({ ok: true });
    },
    "POST admin/run": async (req) => {
      // A retry is just another tick: it picks up failed work from its last confirmed state.
      const wallet = await admin(req);
      await body(req);
      await db.q("insert into nygf.admin_log(wallet,action) values ($1,'run jobs')", [wallet]);
      await engine.tick();
      return reply({ ok: true });
    },
  };

  return async (req: Request, path: string): Promise<Response> => {
    const route = routes[`${req.method} ${path.replace(/^\/+|\/+$/g, "")}`];
    if (!route) return reply({ error: "Not found." }, 404);
    try {
      return await route(req, new URL(req.url));
    } catch (e) {
      if (e instanceof Stop) return reply({ error: e.message }, e.status);
      console.error(path, (e as Error).message);
      return reply({ error: "Something went wrong on our side. Try again in a minute." }, 500);
    }
  };
}
