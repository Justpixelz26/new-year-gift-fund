/** Read-only check against the real networks: drand, prices, and a real Pump.fun coin. Signs nothing, sends nothing, spends nothing.
 *  Usage: npx tsx scripts/check-live.ts <coin address> <wallet that should get 100% of the fees> [any funded wallet, to simulate as payer] */
import { PublicKey, TransactionMessage, VersionedTransaction } from "@solana/web3.js";
import { sol } from "../shared/config.js";
import { roundAt, verifyBeacon } from "../shared/draw.js";
import { SolanaChain } from "../server/chain.js";
import { feeds } from "../server/feeds.js";
const [mint, treasury, payer] = process.argv.slice(2);
let bad = 0;
const step = async (name: string, f: () => Promise<unknown>) => { try { console.log(`ok    ${name}:`, await f()); } catch (e) { bad++; console.log(`FAIL  ${name}:`, (e as Error).message); } };
const chain = new SolanaChain(process.env.SOLANA_RPC_URL || "https://api.mainnet-beta.solana.com", null);
await step("drand round, signature checked", async () => { const r = roundAt(Date.now() / 1000) - 5; const t = Date.now(); const s = await feeds.beacon(r), t2 = Date.now(); const v = verifyBeacon(r, s); return `${r} ${v.slice(0, 16)}… fetch ${t2 - t} ms, check ${Date.now() - t2} ms`; });
await step("SOL price", async () => `$${Number(await feeds.solUsdMicros()) / 1e6}`);
if (mint && treasury) {
  await step("fee route", async () => JSON.stringify(await chain.feeRoute(mint, treasury)));
  await step("waiting creator fees", async () => `${sol(await chain.pendingFees(mint))} SOL`);
  await step("wallet balance", async () => `${sol((await chain.balance(treasury)).lamports)} SOL`);
  await step("holding check", async () => [...(await chain.holdings(mint, [treasury]))].map(([w, n]) => `${w.slice(0, 4)}… holds ${n}`).join());
  if (payer) await step("collecting fees, simulated", async () => {
    const key = new PublicKey(payer), instructions = await chain.collectInstructions(mint, key);
    const tx = new VersionedTransaction(new TransactionMessage({ payerKey: key, recentBlockhash: (await chain.c.getLatestBlockhash()).blockhash, instructions }).compileToV0Message());
    const r = await chain.c.simulateTransaction(tx, { sigVerify: false, replaceRecentBlockhash: true });
    if (r.value.err) throw new Error(`${JSON.stringify(r.value.err)} ${(r.value.logs ?? []).slice(-4).join(" | ")}`);
    return `${instructions.length} instructions, ${tx.serialize().length} bytes, ${r.value.unitsConsumed} units`;
  });
}
process.exit(bad ? 1 : 0);
