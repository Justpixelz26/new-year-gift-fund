/** The background worker. Every step can run twice, stop halfway or start late without paying or drawing anything twice. */
import midnights from "../src/data/midnights.json" with { type: "json" };
import { MAX_PAYOUT, RENT_MINIMUM, RULES_VERSION, sol, tiersFor } from "../shared/config.js";
import { DRAND, canonicalList, commitmentOf, roundAt, selectIndex, timeOfRound, verifyBeacon, verifyDrawing } from "../shared/draw.js";
import type { Chain, LedgerTx } from "./chain.js";
import type { Db, Row } from "./db.js";
import { jsonSafe, loadSettings, type Settings } from "./settings.js";
import { winnerPicture, winnerPost, type PostToX, type XAccount } from "./x.js";

export type Feeds = {
  beacon(round: number): Promise<string>;
  solUsdMicros(): Promise<bigint>;
  /** A picture served by this site */
  picture(path: string): Promise<Uint8Array>;
};
export type Env = {
  db: Db; chain: Chain; feeds: Feeds; now: () => number;
  /** The master switch, set in the server's environment. Off means no drawing opens and no SOL moves out. */
  livePayouts: boolean;
  signerAddress: string | null;
  /** True when Solana is reached through the owner's Helius mainnet connection. */
  helius?: boolean;
  /** The project's X account. Missing until its app keys are set. */
  x?: Pick<XAccount, "poster" | "canSendPictures"> | null;
  /** The owner's own wallets. They never take part. */
  insiders?: string[];
  /** Whether Cloudflare Turnstile is configured */
  robotCheck: boolean;
};
const iso = (ms: number) => new Date(ms).toISOString();
const big = (v: unknown) => BigInt(String(v));
const FIRST = midnights.moments[0].at * 1000;
const LAST = midnights.moments[midnights.moments.length - 1].at * 1000;
/** The list must be public at least this long before the randomness exists. */
export const COMMIT_MARGIN_MS = 10_000;

export class Engine {
  constructor(readonly e: Env) {}
  private get db() { return this.e.db; }

  /** Everything that still stands between the site and a real gift. Empty means live. */
  async blockers(s: Settings): Promise<string[]> {
    const out: string[] = [];
    if (!s.mint) out.push("The token isn't set yet");
    if (!s.treasury) out.push("The treasury wallet isn't set yet");
    if (!this.e.signerAddress) out.push("The treasury signer isn't set up");
    else if (s.treasury && this.e.signerAddress !== s.treasury) out.push("The signer doesn't match the treasury wallet");
    if (!s.sponsorName || !s.sponsorContact) out.push("The official rules need a sponsor name and contact");
    if (!s.counselApproved) out.push(s.entryPolicy === "holders" ? "Holders-only entry needs a lawyer's approval" : "The official rules haven't been checked and approved yet");
    if (s.entryPolicy === "open" && !this.e.robotCheck) out.push("The robot check isn't set up, so one person could enter thousands of times");
    if (!this.e.livePayouts) out.push("Live payouts are switched off");
    if (s.paused) out.push("New gifts are paused");
    if (s.stopped) out.push("The coin fell below its minimum market cap");
    return out;
  }

  /** Runs once per key. A crashed run is picked up again after its lease ends. */
  async job(type: string, key: string, fn: () => Promise<unknown>, leaseSeconds = 90): Promise<boolean> {
    const now = this.e.now();
    const got = await this.db.q(
      `insert into nygf.jobs(idempotency_key, job_type, status, lease_until, started_at) values ($1,$2,'running',$3,$4)
       on conflict (idempotency_key) do update set status='running', lease_until=excluded.lease_until, retries=nygf.jobs.retries+1, error=null
       where nygf.jobs.status='failed' or (nygf.jobs.status='running' and nygf.jobs.lease_until < $4) returning idempotency_key`,
      [key, type, iso(now + leaseSeconds * 1000), iso(now)]);
    if (!got.length) return false;
    try {
      const r = await fn();
      await this.db.q("update nygf.jobs set status='done', finished_at=$2, checkpoint=$3::text::jsonb where idempotency_key=$1", [key, iso(this.e.now()), JSON.stringify(jsonSafe(r ?? null))]);
    } catch (err) {
      await this.db.q("update nygf.jobs set status='failed', finished_at=$2, error=$3 where idempotency_key=$1", [key, iso(this.e.now()), String((err as Error)?.message ?? err).slice(0, 500)]);
    }
    return true;
  }

  /** The settings in force. A coin address can be saved before launch: it stays private and unused until the coin exists on Solana. */
  async current(): Promise<Settings> {
    const s = await loadSettings(this.db);
    if (s.mint && (await this.get<string>("mint_seen")) !== s.mint) s.mint = null;
    return s;
  }

  async tick() {
    const min = Math.floor(this.e.now() / 60_000), saved = await loadSettings(this.db);
    if (saved.mint && (await this.get<string>("mint_seen")) !== saved.mint)
      await this.job("launch", `launch:${min}`, async () => { if (!(await this.e.chain.exists(saved.mint!))) return "waiting for launch"; await this.put("mint_seen", saved.mint); return "live"; });
    const s = await this.current();
    const five = Math.floor(min / 5);
    await this.job("drawings", `drawings:${min}`, () => this.advance(s));
    await this.announce().catch((e) => console.warn("announce", (e as Error).message));
    await this.sendOutbox().catch((e) => console.warn("outbox", (e as Error).message));
    await this.job("archive", `archive:${min}`, () => this.archive());
    await this.job("price", `price:${five}`, () => this.updatePrice());
    if (s.treasury) {
      if (s.mint) await this.job("collect", `collect:${five}`, () => this.collect(s));
      await this.job("reconcile", `reconcile:${five}`, () => this.reconcile(s));
      await this.job("treasury", `treasury:${five}`, () => this.snapshot(s));
      if (s.mint && s.stopBelowUsd && !s.stopped) await this.job("cap", `cap:${min}`, () => this.watchCap(s));
      await this.job("open", `open:${min}`, () => this.open(s));
    }
    if (s.mint) await this.job("holders", `holders:${five}`, () => this.updateHolders(s));
    if (min % 60 === 0) await this.job("cleanup", `cleanup:${min}`, () => this.cleanup());
  }

  /** Three minutes after each midnight, writes down that it happened. The record is never rewritten. */
  async archive() {
    const now = this.e.now(), due = midnights.moments.filter((m) => m.at * 1000 + 3 * 60_000 <= now && m.at * 1000 > now - 36 * 3_600_000);
    if (!due.length) return 0;
    const done = new Set((await this.db.q("select moment_id from nygf.celebrations")).map((r) => Number(r.moment_id)));
    let n = 0;
    for (const m of due.filter((x) => !done.has(x.id))) {
      await this.db.q("insert into nygf.celebrations(moment_id,at,message_ids) values ($1,$2,'{}') on conflict (moment_id) do nothing", [m.id, iso(m.at * 1000)]);
      n++;
    }
    return n;
  }

  // --- treasury -----------------------------------------------------------------------------------------------------
  async updatePrice() {
    const p = await this.e.feeds.solUsdMicros();
    await this.put("price", { micros: p.toString(), at: iso(this.e.now()) });
    return p;
  }
  async updateHolders(s: Settings) {
    const all = await this.e.chain.holders(s.mint!);
    if (!all) return null;
    const list = this.qualifying(all, s), at = iso(this.e.now());
    await this.put("holder_list", { wallets: list, at });
    await this.put("holders", { count: all.size, entered: list.length, at });
    return { count: all.size, entered: list.length };
  }
  /** Holders who are in without signing up. Pools, curves and other program accounts aren't people, so they're left out. */
  private qualifying = (all: Map<string, bigint>, s: Settings) => [...all].filter(([w, n]) => n >= s.holderMinimum && this.e.chain.isWallet(w)).map(([w]) => w);
  /** Reads who holds the coin right now. If that fails, the list saved minutes ago stands in. With neither, the caller tries again. */
  private async holdersNow(s: Settings): Promise<string[]> {
    try { const all = await this.e.chain.holders(s.mint!); if (all) return this.qualifying(all, s); } catch (err) { console.warn("holders", (err as Error).message); }
    const saved = await this.get<{ wallets: string[]; at: string }>("holder_list");
    if (saved && this.e.now() - +new Date(saved.at) < 20 * 60_000) return saved.wallets;
    throw new Error("The holder list can't be read");
  }
  private put = (key: string, value: unknown) =>
    this.db.q("insert into nygf.config(key,value) values ($1,$2::text::jsonb) on conflict (key) do update set value=excluded.value, updated_at=now()", [key, JSON.stringify(value)]);
  async get<T>(key: string): Promise<T | null> {
    return ((await this.db.q("select value from nygf.config where key=$1", [key]))[0]?.value as T) ?? null;
  }
  async reserved() { return big((await this.db.q("select nygf.reserved_total() as r"))[0].r); }

  async snapshot(s: Settings) {
    const { lamports, slot } = await this.e.chain.balance(s.treasury!);
    let pending: bigint | null = null;
    if (s.mint) {
      try {
        const route = await this.e.chain.feeRoute(s.mint, s.treasury!);
        await this.put("fee_route", { ...route, at: iso(this.e.now()) });
        pending = route.treasuryBps ? ((await this.e.chain.pendingFees(s.mint)) * BigInt(route.treasuryBps)) / 10_000n : 0n;
      } catch { pending = null; } // Unknown is shown as unknown, never as zero.
    }
    const reserved = await this.reserved();
    const raw = lamports - s.feeReserve - RENT_MINIMUM - reserved;
    const spendable = raw > 0n ? raw : 0n;
    const price = await this.get<{ micros: string; at: string }>("price");
    const holders = await this.get<{ count: number; at: string }>("holders");
    await this.db.q(
      `insert into nygf.snapshots(slot,confirmed_lamports,pending_lamports,reserved_lamports,spendable_lamports,sol_usd_micros,price_at,holders,holders_at,taken_at) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
      [slot, lamports, pending, reserved, spendable, price?.micros ?? null, price?.at ?? null, holders?.count ?? null, holders?.at ?? null, iso(this.e.now())]);
    return { spendable };
  }

  async collect(s: Settings) {
    if (!this.e.signerAddress || this.e.signerAddress !== s.treasury) return "signer off";
    const route = await this.e.chain.feeRoute(s.mint!, s.treasury!);
    if (!route.ok) throw new Error(route.reason ?? "Fee route not verified");
    if ((await this.e.chain.pendingFees(s.mint!)) < s.collectThreshold) return "below threshold";
    if ((await this.e.chain.balance(s.treasury!)).lamports < RENT_MINIMUM + 100_000n) return "not enough SOL for the network fee";
    const tx = await this.e.chain.signCollect(s.mint!);
    if (!tx) return "nothing to collect";
    // Collecting twice is harmless: the second one finds an empty vault.
    await this.e.chain.send(tx.raw);
    return { signature: tx.signature };
  }

  async reconcile(s: Settings, limit = 60) {
    const cp = await this.get<{ signature: string; treasury: string }>("ledger_checkpoint");
    const until = cp?.treasury === s.treasury ? cp?.signature : undefined;
    const todo = (await this.e.chain.recentSignatures(s.treasury!, until)).reverse().slice(0, limit);
    for (const { signature } of todo) {
      const t = await this.e.chain.ledger(signature, s.treasury!);
      if (!t) break; // Not readable yet. Stop here and continue from this point next time.
      await this.record(t);
      await this.put("ledger_checkpoint", { signature, treasury: s.treasury });
    }
    return { processed: todo.length };
  }
  private async record(t: LedgerTx) {
    const fee = t.paidFee ? t.fee : 0n;
    const gross = t.delta + fee;
    const gift = (await this.db.q("select drawing_id from nygf.payouts where signature=$1", [t.signature]))[0];
    const isFeeClaim = t.steps.some((x) => /^(DistributeCreatorFees|CollectCreatorFee|CollectCoinCreatorFee|TransferCreatorFees)/.test(x));
    const type = t.failed || gross === 0n ? "network" : gift ? "gift" : gross > 0n ? (isFeeClaim ? "creator_fee" : "deposit") : "other";
    const moved = t.failed ? 0n : gross < 0n ? -gross : gross;
    await this.db.q(
      `insert into nygf.treasury_tx(signature,direction,lamports,fee_lamports,counterparty,type,slot,block_time,status,drawing_id) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) on conflict (signature) do nothing`,
      [t.signature, moved === 0n ? "none" : gross > 0n ? "in" : "out", moved, fee, t.counterparty, type, t.slot, t.blockTime ? iso(t.blockTime * 1000) : null, t.failed ? "failed" : "finalized", gift?.drawing_id ?? null]);
  }

  /** Stops new gifts for good once the coin is under the owner's minimum on two checks in a row, so one bad reading can't do it. Announced gifts still get paid. */
  async watchCap(s: Settings) {
    const cap = await this.e.chain.marketCap(s.mint!), price = await this.get<{ micros: string }>("price");
    if (cap === null || !price) return "no reading";
    const usd = Number((cap * BigInt(price.micros)) / 1_000_000_000n / 1_000_000n), low = usd < s.stopBelowUsd!, before = await this.get<{ low: boolean; at: string }>("market_cap");
    await this.put("market_cap", { usd, low, at: iso(this.e.now()) });
    if (low && before?.low && this.e.now() - +new Date(before.at) < 5 * 60_000) { await this.put("stopped", true); s.stopped = true; console.warn("gifts stopped at market cap", usd); }
    return { usd };
  }

  /** Gifts announced so far, leaving out cancelled ones. */
  given = async () => Number((await this.db.q("select count(*)::int as n from nygf.drawings where status <> 'void'"))[0].n);

  // --- drawings -----------------------------------------------------------------------------------------------------
  async open(s: Settings) {
    if ((await this.blockers(s)).length) return "not live";
    const now = this.e.now();
    const events: { key: string; moment: number | null; closes: number; selects: number }[] = [];
    if (now <= LAST) {
      // The next midnight opens as soon as nothing else is open. The ones after it keep to the usual lead time, since a gift's size is fixed when it opens.
      const [{ busy }] = await this.db.q("select count(*)::int as busy from nygf.drawings where status='open'");
      const next = busy ? null : midnights.moments.find((m) => now <= m.at * 1000 - s.midnightLatestOpenMinutes * 60_000)?.id ?? null;
      for (const m of midnights.moments) {
        const at = m.at * 1000;
        if ((m.id === next || now >= at - s.midnightOpenMinutes * 60_000) && now <= at - s.midnightLatestOpenMinutes * 60_000)
          events.push({ key: `midnight:${m.id}`, moment: m.id, closes: at - s.midnightCloseMinutes * 60_000, selects: at });
      }
    } else {
      const [{ n, busy }] = await this.db.q("select count(*)::int as n, count(*) filter (where status in ('open','committed','drawn','paying'))::int as busy from nygf.drawings where event_key like 'fund:%'");
      if (busy) return "a drawing is running";
      const closes = now + s.windowMinutes * 60_000;
      events.push({ key: `fund:${n + 1}`, moment: null, closes, selects: closes + s.selectDelayMinutes * 60_000 });
    }
    if (!events.length) return "nothing due";
    const route = await this.e.chain.feeRoute(s.mint!, s.treasury!);
    if (!route.ok) throw new Error(route.reason ?? "Fee route not verified");
    const opened: number[] = [];
    for (const ev of events) {
      const { lamports, slot } = await this.e.chain.balance(s.treasury!);
      const round = roundAt(Math.ceil(ev.selects / 1000)), sizes = tiersFor(await this.given(), s.plan, s.tiers);
      const [{ id }] = await this.db.q(
        "select nygf.open_drawing($1,$2::int,$3::bigint,$4::bigint,$5::bigint,$6::text::jsonb,$7,$8,$9,$10,$11::bigint,$12,$13) as id",
        [ev.key, ev.moment, lamports, slot, s.feeReserve + RENT_MINIMUM, JSON.stringify(jsonSafe(sizes)), iso(now), iso(ev.closes), iso(ev.selects), DRAND.chain, round, s.entryPolicy, RULES_VERSION]);
      if (id) opened.push(Number(id));
    }
    if (opened.length) await this.snapshot(s);
    return { opened };
  }

  async advance(s: Settings) {
    const rows = await this.db.q("select * from nygf.drawings where status in ('open','committed','drawn','paying') order by selects_at");
    const errors: string[] = [];
    for (let d of rows) {
      // One stuck drawing must not hold up the others.
      try {
        if (d.status === "open" && this.e.now() >= +new Date(d.closes_at)) d = await this.commit(d, s);
        if (d.status === "committed" && this.e.now() >= timeOfRound(Number(d.drand_round)) * 1000) d = await this.draw(d);
        if (d.status === "drawn" || d.status === "paying") await this.pay(d, s);
      } catch (err) {
        errors.push(`#${d.id}: ${(err as Error).message}`);
      }
    }
    if (errors.length) throw new Error(errors.join(" | "));
    return { checked: rows.length };
  }
  /** One post per paid gift, only once Solana has confirmed the payment, and only while it's still news. */
  async announce() {
    if (!this.e.x) return;
    const due = await this.db.q("select * from nygf.drawings where status='paid' and paid_at > $1::timestamptz - interval '1 hour' order by id", [iso(this.e.now())]);
    if (!due.length) return;
    let post: PostToX | null = null;
    for (const d of due) {
      await this.job("xpost", `xpost:${d.id}`, async () => {
        post ??= await this.e.x!.poster();
        if (!post) return { skipped: "X isn't connected" };
        const m = d.moment_id === null ? null : midnights.moments.find((x) => x.id === Number(d.moment_id)) ?? null;
        const text = winnerPost({ sol: sol(d.gift_lamports), winner: d.winner_wallet, payout: d.payout_signature, entries: Number(d.entry_count), place: m?.lead ?? null });
        // The news matters more than the picture, so a picture problem never holds the post back.
        const image = (await this.e.x!.canSendPictures()) ? await this.e.feeds.picture(winnerPicture(m?.id ?? null)).catch(() => undefined) : undefined;
        const send = async () => { try { return await post!(text, image); } catch (err) { if (image && /^X picture/.test((err as Error).message)) return await post!(text); throw err; } };
        try { return { post: await send() }; }
        catch (err) { if (/^X said/.test((err as Error).message)) throw err; return { unsure: (err as Error).message }; } // No answer may still mean it was posted, so it isn't tried again.
      });
    }
  }
  /** Posts the owner wrote, each sent once. A picture post waits until X has allowed pictures. */
  async sendOutbox() {
    if (!this.e.x) return;
    const due = await this.db.q("select id, body, image from nygf.outbox where status='waiting' and post_at <= $1 order by post_at, id limit 3", [iso(this.e.now())]);
    for (const p of due) {
      if (p.image && !(await this.e.x.canSendPictures())) continue;
      const post = await this.e.x.poster();
      if (!post) return;
      const image = p.image ? await this.e.feeds.picture(String(p.image)) : undefined;
      // Marked before sending: a crash halfway leaves it unsent rather than posted twice.
      if (!(await this.db.q("update nygf.outbox set status='sending' where id=$1 and status='waiting' returning id", [p.id])).length) continue;
      try { await this.db.q("update nygf.outbox set status='sent', post_id=$2 where id=$1", [p.id, await post(String(p.body), image)]); }
      catch (err) { await this.db.q("update nygf.outbox set status='failed', error=$2 where id=$1", [p.id, String((err as Error).message).slice(0, 300)]); }
    }
  }
  private reload = async (id: unknown) => (await this.db.q("select * from nygf.drawings where id=$1", [id]))[0];
  private async void_(id: unknown, reason: string) {
    await this.db.q("update nygf.drawings set status='void', void_reason=$2, reserved_lamports=0 where id=$1 and status in ('open','committed')", [id, reason]);
    return this.reload(id);
  }

  /** Closes entry, checks who still qualifies, and publishes the frozen list before the randomness exists. */
  async commit(d: Row, s: Settings): Promise<Row> {
    const deadline = timeOfRound(Number(d.drand_round)) * 1000 - COMMIT_MARGIN_MS;
    if (this.e.now() >= deadline) return this.void_(d.id, "The entry list could not be published in time");
    const entries = await this.db.q("select wallet from nygf.entries where drawing_id=$1 and eligible and registered_at < $2", [d.id, d.closes_at]);
    const signed = await this.db.q("select wallet, left_at is not null as out from nygf.signups where registered_at < $1 or left_at is not null", [d.closes_at]);
    const holders = d.entry_policy === "open" ? await this.holdersNow(s) : [];
    const out = new Set([s.treasury, ...(this.e.insiders ?? []), ...signed.filter((x) => x.out).map((x) => x.wallet)]);
    let wallets = canonicalList([...entries, ...signed].map((x) => x.wallet as string).concat(holders).filter((w) => !out.has(w)));
    if (d.entry_policy === "holders" && wallets.length) {
      const held = await this.e.chain.holdings(s.mint!, wallets);
      wallets = wallets.filter((w) => (held.get(w) ?? 0n) > 0n);
    }
    if (!wallets.length) return this.void_(d.id, "Nobody eligible entered");
    if (this.e.now() >= deadline) return this.void_(d.id, "The entry list could not be published in time");
    const commitment = commitmentOf(String(d.id), wallets);
    await this.db.q("update nygf.drawings set status='committed', entry_list=string_to_array($2, ','), entry_count=$3, commitment=$4, committed_at=$5 where id=$1 and status='open'",
      [d.id, wallets.join(","), wallets.length, commitment, iso(this.e.now())]);
    // A copy on Solana, as a public timestamp. Nice to have: the drawing is valid without it.
    if (this.e.livePayouts) {
      try {
        const memo = await this.e.chain.signMemo(`nygf commit drawing:${d.id} round:${d.drand_round} sha256:${commitment}`);
        await this.e.chain.send(memo.raw);
        await this.db.q("update nygf.drawings set memo_signature=$2 where id=$1 and status='committed'", [d.id, memo.signature]);
      } catch (err) { console.warn("memo skipped", (err as Error).message); }
    }
    return this.reload(d.id);
  }

  async draw(d: Row): Promise<Row> {
    const round = Number(d.drand_round);
    const signature = await this.e.feeds.beacon(round);
    const randomness = verifyBeacon(round, signature); // throws on a forged value, and the job retries
    const list = d.entry_list as string[];
    const i = selectIndex(String(d.id), d.commitment, randomness, list.length);
    await this.db.q("update nygf.drawings set status='drawn', drand_signature=$2, randomness=$3, winner_index=$4, winner_wallet=$5, drawn_at=$6 where id=$1 and status='committed'",
      [d.id, signature, randomness, i, list[i], iso(this.e.now())]);
    return this.reload(d.id);
  }

  // --- payouts ------------------------------------------------------------------------------------------------------
  /** The only path that sends SOL out. It takes a drawing, never an address or an amount, and re-derives both. */
  async pay(d: Row, s: Settings): Promise<void> {
    const live = (await this.db.q("select * from nygf.payouts where drawing_id=$1 and status in ('signed','finalized')", [d.id]))[0];
    if (live) return this.settle(live, d, s);
    if (s.paused || !this.e.livePayouts) return;
    if (this.e.signerAddress !== s.treasury) throw new Error("The signer doesn't match the treasury wallet");
    const amount = big(d.gift_lamports);
    if (amount > MAX_PAYOUT) throw new Error("Gift is above the payout limit");
    const checks = verifyDrawing({ id: Number(d.id), drandRound: Number(d.drand_round), entries: d.entry_list, commitment: d.commitment, drandSignature: d.drand_signature, winnerIndex: d.winner_index, winner: d.winner_wallet });
    if (checks.length !== 3 || !checks.every((c) => c.ok)) throw new Error("The drawing doesn't verify, so it won't be paid");
    if (!this.e.chain.isWallet(d.winner_wallet)) throw new Error("The recipient isn't a normal wallet");
    const { lamports } = await this.e.chain.balance(s.treasury!);
    if (lamports < amount + RENT_MINIMUM + 50_000n) throw new Error("The treasury can't cover this gift and its network fee right now");
    const attempt = (await this.db.q("select coalesce(max(attempt),0)::int as n from nygf.payouts where drawing_id=$1", [d.id]))[0].n + 1;
    const base = `nygf-gift-${d.id}`;
    // Before a second attempt, look on the chain itself for a payment our records might have missed.
    if (attempt > 1) {
      const hit = await this.findPaid(base, s, d);
      if (hit) return this.markPaid(d, hit.signature, hit.slot, s);
    }
    const tx = await this.e.chain.signPayout({ to: d.winner_wallet, lamports: amount, memo: `${base}-${attempt}` });
    // Saved before it is sent. If anything dies after this line, we still know exactly what to look for.
    await this.db.q("insert into nygf.payouts(id,drawing_id,attempt,recipient,lamports,signature,raw_tx,last_valid_block_height,status) values ($1,$2,$3,$4,$5,$6,$7,$8,'signed')",
      [`gift-${d.id}-${attempt}`, d.id, attempt, d.winner_wallet, amount, tx.signature, tx.raw, tx.lastValidBlockHeight]);
    await this.db.q("update nygf.drawings set status='paying' where id=$1 and status='drawn'", [d.id]);
    await this.e.chain.send(tx.raw);
  }
  private async findPaid(base: string, s: Settings, d: Row) {
    for (const x of await this.e.chain.recentSignatures(s.treasury!)) {
      if (!new RegExp(`${base}-\\d+(\\D|$)`).test(x.memo ?? "")) continue;
      const t = await this.e.chain.transfer(x.signature, s.treasury!, d.winner_wallet);
      if (t && t.lamports === big(d.gift_lamports)) return { signature: x.signature, slot: t.slot };
    }
    return null;
  }
  /** Finds out what happened to a sent payment. It never makes a new one while the old one could still land. */
  private async settle(p: Row, d: Row, s: Settings): Promise<void> {
    const st = await this.e.chain.status(p.signature);
    const set = (status: string, error?: string) => this.db.q("update nygf.payouts set status=$2, error=$3, updated_at=$4 where id=$1", [p.id, status, error ?? null, iso(this.e.now())]);
    if (st.state === "finalized") {
      const t = await this.e.chain.transfer(p.signature, s.treasury!, d.winner_wallet);
      if (!t) return; // Finalized but not readable yet. Check again next minute.
      if (t.lamports !== big(d.gift_lamports)) throw new Error("The payment on-chain doesn't match the gift. Needs a person to look at it");
      await set("finalized");
      return this.markPaid(d, p.signature, t.slot, s);
    }
    if (st.state === "failed") return void (await set("failed", st.error)); // It landed and moved nothing, so a new attempt is safe.
    if (st.state === "pending") return;
    if ((await this.e.chain.finalizedBlockHeight()) > Number(p.last_valid_block_height) + 150) {
      // Its blockhash is dead and finalized history has no trace of it. Look once more before giving up on it.
      if ((await this.e.chain.status(p.signature)).state === "unknown") return void (await set("expired"));
      return;
    }
    if (!s.paused) await this.e.chain.send(p.raw_tx); // Same signed payment again, which can only land once.
  }
  private async markPaid(d: Row, signature: string, slot: number, s: Settings) {
    await this.db.q("update nygf.drawings set status='paid', reserved_lamports=0, payout_signature=$2, payout_slot=$3, paid_at=$4 where id=$1 and status in ('drawn','paying')", [d.id, signature, slot, iso(this.e.now())]);
    await this.snapshot(s).catch(() => {});
  }

  async cleanup() {
    const now = iso(this.e.now());
    await this.db.q("delete from nygf.nonces where expires_at < $1::timestamptz - interval '1 day'", [now]);
    await this.db.q("delete from nygf.sessions where expires_at < $1", [now]);
    await this.db.q("delete from nygf.rate_limits where resets_at < $1", [now]);
    await this.db.q("delete from nygf.jobs where status='done' and started_at < $1::timestamptz - interval '3 days'", [now]);
    await this.db.q("delete from nygf.snapshots where taken_at < $1::timestamptz - interval '30 days'", [now]);
  }
}
export { FIRST, LAST };
