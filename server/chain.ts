/** Every read and write on Solana goes through this interface, so tests can swap in a fake chain. */
import { createRequire } from "node:module";
import {
  ComputeBudgetProgram, Connection, Keypair, PublicKey, SystemProgram, TransactionInstruction, TransactionMessage, VersionedTransaction,
  type ParsedTransactionWithMeta,
} from "@solana/web3.js";
import { ASSOCIATED_TOKEN_PROGRAM_ID, AccountLayout, NATIVE_MINT, TOKEN_PROGRAM_ID, getAssociatedTokenAddressSync } from "@solana/spl-token";
const require = createRequire(import.meta.url);
// The SDK's ESM build fails in plain Node, so load the CommonJS one.
const pump = require("@pump-fun/pump-sdk") as typeof import("@pump-fun/pump-sdk");
const swap = require("@pump-fun/pump-sdk/swap") as typeof import("@pump-fun/pump-sdk/swap");

export const MEMO_PROGRAM = new PublicKey("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr");
export const PUMP_PROGRAMS = [pump.PUMP_PROGRAM_ID, pump.PUMP_AMM_PROGRAM_ID, pump.PUMP_FEE_PROGRAM_ID].map(String);

export type SignedTx = { signature: string; raw: string; lastValidBlockHeight: number };
export type TxStatus = { state: "finalized" | "pending" | "failed" | "unknown"; slot?: number; error?: string };
export type FeeRoute = { ok: boolean; treasuryBps: number; locked: boolean; creator: string; graduated: boolean; reason?: string };
export type LedgerTx = {
  signature: string; slot: number; blockTime: number | null; failed: boolean; delta: bigint; fee: bigint; paidFee: boolean;
  programs: string[]; steps: string[]; memo: string; counterparty: string | null;
};

export interface Chain {
  exists(mint: string): Promise<boolean>;
  balance(address: string): Promise<{ lamports: bigint; slot: number }>;
  feeRoute(mint: string, treasury: string): Promise<FeeRoute>;
  pendingFees(mint: string): Promise<bigint>;
  /** What the whole supply is worth at the current price, in lamports. Null when it can't be read. */
  marketCap(mint: string): Promise<bigint | null>;
  holdings(mint: string, wallets: string[]): Promise<Map<string, bigint>>;
  holders(mint: string): Promise<Map<string, bigint> | null>;
  isWallet(address: string): boolean;
  signPayout(p: { to: string; lamports: bigint; memo: string }): Promise<SignedTx>;
  signMemo(memo: string): Promise<SignedTx>;
  signCollect(mint: string): Promise<SignedTx | null>;
  send(raw: string): Promise<void>;
  status(signature: string): Promise<TxStatus>;
  finalizedBlockHeight(): Promise<number>;
  transfer(signature: string, from: string, to: string): Promise<{ lamports: bigint; slot: number } | null>;
  recentSignatures(address: string, until?: string): Promise<{ signature: string; memo: string | null }[]>;
  ledger(signature: string, address: string): Promise<LedgerTx | null>;
}

const toBig = (n: { toString(): string } | number | null | undefined) => BigInt((n ?? 0).toString());

export class SolanaChain implements Chain {
  readonly c: Connection;
  /** The signer is optional: without it the site still shows the treasury, it just can't move anything. */
  constructor(rpc: string, private signer: Keypair | null) {
    this.c = new Connection(rpc, "confirmed");
  }
  private need(): Keypair {
    if (!this.signer) throw new Error("The treasury signer is not set up");
    return this.signer;
  }
  isWallet(address: string) {
    try {
      return PublicKey.isOnCurve(new PublicKey(address).toBytes());
    } catch {
      return false;
    }
  }
  /** True once the coin is a real token on Solana, not just an address someone has set aside. */
  async exists(mint: string) {
    const a = await this.c.getAccountInfo(new PublicKey(mint), "confirmed");
    return Boolean(a && /^Token/.test(a.owner.toBase58()) && a.data.length >= 82);
  }
  async balance(address: string) {
    const r = await this.c.getBalanceAndContext(new PublicKey(address), "finalized");
    return { lamports: BigInt(r.value), slot: r.context.slot };
  }

  async feeRoute(mint: string, treasury: string): Promise<FeeRoute> {
    const m = new PublicKey(mint);
    const curve = await new pump.OnlinePumpSdk(this.c).fetchBondingCurve(m);
    const creator = String(curve.creator);
    const graduated = Boolean(curve.complete);
    const base = { creator, graduated };
    if (curve.isHolderReward) return { ...base, ok: false, treasuryBps: 0, locked: true, reason: "This coin pays fees to holders, not the gift fund" };
    const solPaired = curve.quoteMint.equals(PublicKey.default) || curve.quoteMint.equals(NATIVE_MINT);
    if (!solPaired) return { ...base, ok: false, treasuryBps: 0, locked: false, reason: "This coin is not paired with SOL" };
    if (creator === treasury) return { ...base, ok: true, treasuryBps: 10_000, locked: false };
    const cfg = pump.feeSharingConfigPda(m);
    if (!curve.creator.equals(cfg)) return { ...base, ok: false, treasuryBps: 0, locked: false, reason: "Creator fees go to a different wallet" };
    const info = await this.c.getAccountInfo(cfg);
    if (!info) return { ...base, ok: false, treasuryBps: 0, locked: false, reason: "Fee sharing account missing" };
    const conf = pump.PUMP_SDK.decodeSharingConfig(info);
    const treasuryBps = conf.shareholders.filter((s) => String(s.address) === treasury).reduce((n, s) => n + s.shareBps, 0);
    return { ...base, ok: treasuryBps === 10_000, treasuryBps, locked: Boolean(conf.adminRevoked), reason: treasuryBps === 10_000 ? undefined : "The gift fund does not receive 100% of creator fees" };
  }

  async marketCap(mint: string) {
    const m = new PublicKey(mint), curve = await new pump.OnlinePumpSdk(this.c).fetchBondingCurve(m);
    const supply = BigInt((await this.c.getTokenSupply(m, "confirmed")).value.amount);
    if (!curve.complete) { const q = toBig(curve.virtualQuoteReserves), t = toBig(curve.virtualTokenReserves); return t > 0n && q > 0n ? (supply * q) / t : null; }
    const at = await this.c.getAccountInfo(pump.canonicalPumpPoolPdaWithQuote(m, NATIVE_MINT), "confirmed");
    if (!at) return null; // Between leaving the curve and its pool opening.
    const pool = swap.PUMP_AMM_SDK.decodePool(at) as unknown as { poolBaseTokenAccount: PublicKey; poolQuoteTokenAccount: PublicKey; virtualQuoteReserves?: { toString(): string } };
    const [b, q] = await Promise.all([this.c.getTokenAccountBalance(pool.poolBaseTokenAccount, "confirmed"), this.c.getTokenAccountBalance(pool.poolQuoteTokenAccount, "confirmed")]);
    const base = BigInt(b.value.amount), quote = BigInt(q.value.amount) + toBig(pool.virtualQuoteReserves);
    return base > 0n && quote > 0n ? (supply * quote) / base : null;
  }

  async pendingFees(mint: string) {
    const m = new PublicKey(mint);
    const sdk = new pump.OnlinePumpSdk(this.c);
    const curve = await sdk.fetchBondingCurve(m);
    let total = toBig(await sdk.getCreatorVaultBalanceBothPrograms(curve.creator)) + toBig(curve.creatorFee);
    const pool = await this.c.getAccountInfo(pump.canonicalPumpPoolPdaWithQuote(m, NATIVE_MINT));
    if (pool) total += toBig((swap.PUMP_AMM_SDK.decodePool(pool) as unknown as { creatorFees?: { toString(): string } }).creatorFees);
    return total;
  }

  async holdings(mint: string, wallets: string[]) {
    const m = new PublicKey(mint);
    const owner = (await this.c.getAccountInfo(m))?.owner;
    if (!owner) throw new Error("Token not found");
    const out = new Map<string, bigint>();
    for (let i = 0; i < wallets.length; i += 100) {
      const batch = wallets.slice(i, i + 100);
      const atas = batch.map((w) => getAssociatedTokenAddressSync(m, new PublicKey(w), false, owner, ASSOCIATED_TOKEN_PROGRAM_ID));
      const infos = await this.c.getMultipleAccountsInfo(atas, "confirmed");
      infos.forEach((a, j) => out.set(batch[j], a && a.data.length >= AccountLayout.span ? AccountLayout.decode(a.data).amount : 0n));
    }
    return out;
  }

  /** Every wallet with a balance and how much it holds, through Helius' token index. Returns null on RPCs without it. */
  async holders(mint: string) {
    const owners = new Map<string, bigint>();
    let cursor: string | undefined;
    for (let page = 0; page < 100; page++) {
      const r = await fetch(this.c.rpcEndpoint, {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getTokenAccounts", params: { mint, limit: 1000, cursor, options: { showZeroBalance: false } } }),
      });
      const j = (await r.json()) as { result?: { token_accounts: { owner: string; amount: number }[]; cursor?: string } };
      if (!j.result) return null;
      for (const a of j.result.token_accounts) if (a.amount > 0) owners.set(a.owner, (owners.get(a.owner) ?? 0n) + BigInt(a.amount));
      cursor = j.result.cursor;
      if (!cursor || j.result.token_accounts.length < 1000) return owners;
    }
    return null; // More than 100,000 accounts: better no list than half of one.
  }

  private async sign(ixs: TransactionInstruction[], units: number): Promise<SignedTx> {
    const signer = this.need();
    const { blockhash, lastValidBlockHeight } = await this.c.getLatestBlockhash("finalized");
    const budget = [ComputeBudgetProgram.setComputeUnitLimit({ units }), ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 50_000 })];
    const tx = new VersionedTransaction(new TransactionMessage({ payerKey: signer.publicKey, recentBlockhash: blockhash, instructions: [...budget, ...ixs] }).compileToV0Message());
    tx.sign([signer]);
    const sim = await this.c.simulateTransaction(tx, { sigVerify: true, commitment: "confirmed" });
    if (sim.value.err) throw new Error(`Simulation failed: ${JSON.stringify(sim.value.err)}`);
    const bs58 = require("bs58");
    return { signature: (bs58.default ?? bs58).encode(tx.signatures[0]), raw: Buffer.from(tx.serialize()).toString("base64"), lastValidBlockHeight };
  }
  private memo = (text: string) => new TransactionInstruction({ programId: MEMO_PROGRAM, keys: [], data: Buffer.from(text, "utf8") });

  signPayout(p: { to: string; lamports: bigint; memo: string }) {
    return this.sign([SystemProgram.transfer({ fromPubkey: this.need().publicKey, toPubkey: new PublicKey(p.to), lamports: p.lamports }), this.memo(p.memo)], 60_000);
  }
  signMemo(memo: string) {
    return this.sign([this.memo(memo)], 60_000);
  }
  /** The instructions that move waiting creator fees to whoever they belong to. Anyone may send them. */
  async collectInstructions(mint: string, payer: PublicKey): Promise<TransactionInstruction[]> {
    const m = new PublicKey(mint);
    const sdk = new pump.OnlinePumpSdk(this.c);
    const curve = await sdk.fetchBondingCurve(m);
    if (curve.creator.equals(pump.feeSharingConfigPda(m)))
      return (await sdk.buildDistributeCreatorFeesInstructions(m, { payer, quoteMint: NATIVE_MINT })).instructions;
    const args = { payer, mint: m, quoteMint: NATIVE_MINT, quoteTokenProgram: TOKEN_PROGRAM_ID };
    const ixs = [await pump.PUMP_SDK.sweepCreatorFeeInstruction({ ...args, creator: curve.creator })];
    const pool = await this.c.getAccountInfo(pump.canonicalPumpPoolPdaWithQuote(m, NATIVE_MINT));
    if (pool) {
      const coinCreator = swap.PUMP_AMM_SDK.decodePool(pool).coinCreator;
      if (!coinCreator.equals(PublicKey.default)) ixs.push(await pump.PUMP_SDK.sweepPoolCreatorFeeInstruction({ ...args, coinCreator }));
    }
    ixs.push(...(await sdk.collectCoinCreatorFeeV2Instructions(curve.creator, NATIVE_MINT, TOKEN_PROGRAM_ID, payer)));
    return ixs;
  }
  async signCollect(mint: string) {
    return this.sign(await this.collectInstructions(mint, this.need().publicKey), 400_000);
  }

  async send(raw: string) {
    await this.c.sendRawTransaction(Buffer.from(raw, "base64"), { skipPreflight: true, maxRetries: 5 });
  }
  async status(signature: string): Promise<TxStatus> {
    const s = (await this.c.getSignatureStatuses([signature], { searchTransactionHistory: true })).value[0];
    if (!s) return { state: "unknown" };
    if (s.confirmationStatus !== "finalized") return { state: "pending", slot: s.slot };
    return s.err ? { state: "failed", slot: s.slot, error: JSON.stringify(s.err) } : { state: "finalized", slot: s.slot };
  }
  finalizedBlockHeight() {
    return this.c.getBlockHeight("finalized");
  }
  private tx = (signature: string) => this.c.getParsedTransaction(signature, { commitment: "finalized", maxSupportedTransactionVersion: 1 });

  async transfer(signature: string, from: string, to: string) {
    const t = await this.tx(signature);
    if (!t || t.meta?.err) return null;
    let lamports = 0n;
    for (const ix of t.transaction.message.instructions)
      if ("parsed" in ix && ix.program === "system" && ix.parsed?.type === "transfer" && ix.parsed.info.source === from && ix.parsed.info.destination === to)
        lamports += BigInt(ix.parsed.info.lamports);
    return { lamports, slot: t.slot };
  }
  async recentSignatures(address: string, until?: string) {
    const out: { signature: string; memo: string | null }[] = [];
    let before: string | undefined;
    for (let page = 0; page < 10; page++) {
      const r = await this.c.getSignaturesForAddress(new PublicKey(address), { limit: 1000, until, before }, "finalized");
      out.push(...r.map((x) => ({ signature: x.signature, memo: x.memo })));
      if (r.length < 1000) break;
      before = r[r.length - 1].signature;
    }
    return out;
  }
  async ledger(signature: string, address: string): Promise<LedgerTx | null> {
    const t = await this.tx(signature);
    if (!t?.meta) return null;
    return readLedger(t, address);
  }
}

/** Reads what one transaction did to the treasury from its before and after balances. */
export function readLedger(t: ParsedTransactionWithMeta, address: string): LedgerTx {
  const keys = t.transaction.message.accountKeys;
  const i = keys.findIndex((k) => String(k.pubkey) === address);
  const meta = t.meta!;
  const all = [...t.transaction.message.instructions, ...(meta.innerInstructions ?? []).flatMap((x) => x.instructions)];
  let counterparty: string | null = null;
  for (const ix of all)
    if ("parsed" in ix && ix.program === "system" && ix.parsed?.type === "transfer") {
      const { source, destination } = ix.parsed.info;
      if (destination === address) counterparty = source;
      else if (source === address) counterparty = destination;
    }
  return {
    signature: t.transaction.signatures[0], slot: t.slot, blockTime: t.blockTime ?? null, failed: Boolean(meta.err),
    delta: i < 0 ? 0n : BigInt(meta.postBalances[i]) - BigInt(meta.preBalances[i]), fee: BigInt(meta.fee), paidFee: i === 0,
    programs: [...new Set(all.map((x) => String(x.programId)))],
    steps: (meta.logMessages ?? []).flatMap((l) => /Instruction: (\w+)/.exec(l)?.[1] ?? []),
    memo: all.map((x) => ("parsed" in x && x.program === "spl-memo" ? String(x.parsed) : "")).join(""), counterparty,
  };
}
