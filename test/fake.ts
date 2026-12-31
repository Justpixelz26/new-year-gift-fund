import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { bls12_381 } from "@noble/curves/bls12-381.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import { Keypair } from "@solana/web3.js";
import type { Chain, FeeRoute, LedgerTx, TxStatus } from "../server/chain.js";
import type { Db } from "../server/db.js";
import { plain } from "../server/db.js";
import { Engine } from "../server/engine.js";
import { DRAND } from "../shared/draw.js";
import midnights from "../src/data/midnights.json";

/** A throwaway drand network whose key we hold, so tests can make genuine signatures for any round. */
const secret = bls12_381.utils.randomSecretKey();
DRAND.publicKey = bytesToHex(bls12_381.shortSignatures.getPublicKey(secret).toBytes());
export const beaconFor = (round: number) => {
  const m = new Uint8Array(8);
  new DataView(m.buffer).setBigUint64(0, BigInt(round));
  const s = bls12_381.shortSignatures;
  return bytesToHex(s.sign(s.hash(sha256(m), "BLS_SIG_BLS12381G1_XMD:SHA-256_SSWU_RO_NUL_"), secret).toBytes());
};
export const TREASURY = Keypair.generate().publicKey.toBase58();
export const MINT = Keypair.generate().publicKey.toBase58();
export const SOL = 1_000_000_000n;

type Tx = { to?: string; lamports: bigint; memo: string; status: TxStatus["state"]; slot: number; sends: number; raw: string };
export class FakeChain implements Chain {
  bal = 0n; slot = 1000; height = 5000; pending = 0n; held = new Map<string, bigint>(); txs = new Map<string, Tx>(); n = 0;
  route: FeeRoute = { ok: true, treasuryBps: 10_000, locked: true, creator: "x", graduated: false };
  /** What happens to the next broadcasts: land, vanish, fail on-chain, or the RPC call itself throws */
  mode: "land" | "drop" | "fail" | "throw" = "land";
  rpcDown = false;
  private up() { if (this.rpcDown) throw new Error("RPC down"); }
  async balance() { this.up(); return { lamports: this.bal, slot: this.slot }; }
  async feeRoute() { this.up(); return this.route; }
  async pendingFees() { this.up(); return this.pending; }
  launched = true;
  async exists() { return this.launched; }
  async holdings(_: string, w: string[]) { this.up(); return new Map(w.map((x) => [x, this.held.get(x) ?? 0n])); }
  holdersDown = false;
  cap: bigint | null = 1_000_000_000_000n;
  async marketCap() { return this.cap; }
  async holders() { if (this.holdersDown) return null; return new Map([...this.held].filter(([, n]) => n > 0n)); }
  pools = new Set<string>();
  isWallet(a: string) { return !this.pools.has(a); }
  private make(to: string | undefined, lamports: bigint, memo: string) {
    const signature = `sig${++this.n}`;
    this.txs.set(signature, { to, lamports, memo, status: "unknown", slot: 0, sends: 0, raw: signature });
    return { signature, raw: signature, lastValidBlockHeight: this.height + 150 };
  }
  async signPayout(p: { to: string; lamports: bigint; memo: string }) { this.up(); return this.make(p.to, p.lamports, p.memo); }
  async signMemo(memo: string) { return this.make(undefined, 0n, memo); }
  async signCollect() { return this.make(undefined, -this.pending, "collect"); }
  async send(raw: string) {
    const t = this.txs.get(raw)!;
    t.sends++;
    if (this.mode === "throw") throw new Error("send failed");
    if (this.mode === "drop" || t.status !== "unknown") return;
    t.slot = ++this.slot;
    if (this.mode === "fail") { t.status = "failed"; return; }
    t.status = "finalized";
    if (t.memo === "collect") this.pending = 0n;
    this.bal -= t.lamports + 5000n;
  }
  async status(s: string): Promise<TxStatus> { this.up(); const t = this.txs.get(s); return t ? { state: t.status, slot: t.slot } : { state: "unknown" }; }
  async finalizedBlockHeight() { return this.height; }
  async transfer(s: string, _f: string, to: string) { const t = this.txs.get(s); return t?.status === "finalized" && t.to === to ? { lamports: t.lamports, slot: t.slot } : null; }
  async recentSignatures(_: string, until?: string) {
    const l = [...this.txs].filter(([, t]) => t.slot > 0).sort((a, b) => b[1].slot - a[1].slot).map(([signature, t]) => ({ signature, memo: `[9] ${t.memo}` }));
    const i = l.findIndex((x) => x.signature === until);
    return i < 0 ? l : l.slice(0, i);
  }
  async ledger(s: string): Promise<LedgerTx | null> {
    const t = this.txs.get(s)!;
    const failed = t.status === "failed";
    return { signature: s, slot: t.slot, blockTime: 1, failed, delta: failed ? -5000n : -t.lamports - 5000n, fee: 5000n, paidFee: true, programs: [], steps: t.memo === "collect" ? ["DistributeCreatorFeesV2"] : [], memo: t.memo, counterparty: t.to ?? null };
  }
  paidTo = (to: string) => [...this.txs.values()].filter((t) => t.to === to && t.status === "finalized").reduce((n, t) => n + t.lamports, 0n);
}

export async function world(start = (midnights.moments.at(-1)!.at + 3600) * 1000) {
  const pg = new PGlite({ parsers: { 20: (x: string) => BigInt(x) } });
  await pg.exec(`begin; ${readFileSync("db/001_init.sql", "utf8")} commit;`);
  await pg.exec("create role nygf_app; " + readFileSync("db/004_messages.sql", "utf8") + readFileSync("db/005_signups.sql", "utf8") + readFileSync("db/006_outbox.sql", "utf8"));
  const db: Db = { q: async (t, p = []) => (await pg.query(t, p.map(plain))).rows as never };
  const chain = new FakeChain();
  const clock = { t: start };
  const feed = { down: false, forged: false };
  const engine = new Engine({
    db, chain, now: () => clock.t, livePayouts: true, signerAddress: TREASURY, robotCheck: true,
    feeds: { beacon: async (r) => { if (feed.down) throw new Error("drand down"); return beaconFor(feed.forged ? r + 1 : r); }, solUsdMicros: async () => 150_000_000n, picture: async () => new Uint8Array([1, 2, 3]) },
  });
  const set = (k: string, v: unknown) => db.q("insert into nygf.config values ($1,$2::text::jsonb) on conflict (key) do update set value=excluded.value", [k, JSON.stringify(v)]);
  await set("mint", MINT); await set("treasury", TREASURY); await set("sponsorName", "Test"); await set("sponsorContact", "t@example.com"); await set("counselApproved", true);
  const wallets = Array.from({ length: 5 }, () => Keypair.generate().publicKey.toBase58());
  const enter = async (id: number, w: string, held = 1n) => { chain.held.set(w, held); await db.q("insert into nygf.entries(drawing_id,public_id,wallet,authenticated_at,registered_at,consent) values ($1,$2,$2,now(),$3,'{}')", [id, w, new Date(clock.t).toISOString()]); };
  const drawings = () => db.q("select * from nygf.drawings order by id");
  const run = async (minutes: number) => { for (let i = 0; i < minutes; i++) { clock.t += 60_000; chain.height += 150; chain.slot += 150; await engine.tick(); } };
  const jobErrors = () => db.q("select job_type, error from nygf.jobs where status='failed'");
  return { pg, db, chain, clock, feed, engine, set, wallets, enter, drawings, run, jobErrors };
}
