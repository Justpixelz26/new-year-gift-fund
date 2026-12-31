import { SITE } from "../shared/config.js";
import { createRequire } from "node:module";
import { Keypair } from "@solana/web3.js";
import { SolanaChain } from "./chain.js";
import { connect } from "./db.js";
import { Engine } from "./engine.js";
import { feeds } from "./feeds.js";
import { createApp } from "./http.js";
import { XAccount, xApp } from "./x.js";
const require = createRequire(import.meta.url);

/** Accepts the text Phantom exports (base58) or the Solana CLI's number list. The value is never logged. */
export function readKey(text: string | undefined): Keypair | null {
  if (!text?.trim()) return null;
  try {
    const bs58 = require("bs58");
    const t = text.trim();
    return Keypair.fromSecretKey(t.startsWith("[") ? Uint8Array.from(JSON.parse(t)) : (bs58.default ?? bs58).decode(t));
  } catch {
    throw new Error("TREASURY_SECRET_KEY isn't a readable Solana key");
  }
}
let app: Promise<ReturnType<typeof createApp>> | undefined;
export function getApp() {
  app ??= (async () => {
    const env = process.env;
    if (!env.DATABASE_URL) throw new Error("DATABASE_URL is missing");
    const app = xApp(env), signer = readKey(env.TREASURY_SECRET_KEY);
    const chain = new SolanaChain(env.SOLANA_RPC_URL?.trim() || "https://api.mainnet-beta.solana.com", signer);
    const adminWallets = (env.ADMIN_WALLETS ?? "").split(",").map((x) => x.trim()).filter(Boolean);
    const db = connect(env.DATABASE_URL), x = app ? new XAccount(db, app, SITE.x) : null;
    const engine = new Engine({
      insiders: adminWallets,
      db, chain, feeds, now: Date.now,
      helius: /^https:\/\/[^/]*mainnet[^/]*helius/.test((env.SOLANA_RPC_URL ?? "").trim()), x, livePayouts: env.LIVE_PAYOUTS === "true", signerAddress: signer ? signer.publicKey.toBase58() : null, robotCheck: Boolean(env.TURNSTILE_SECRET_KEY && env.TURNSTILE_SITE_KEY),
    });
    return createApp({
      engine, x, origin: env.SITE_ORIGIN || null, cronSecret: env.CRON_SECRET || null,
      adminWallets,
      turnstileSecret: env.TURNSTILE_SECRET_KEY || null, turnstileSiteKey: env.TURNSTILE_SITE_KEY || null,
    });
  })().catch((e) => { app = undefined; throw e; });
  return app;
}
