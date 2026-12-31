import { useEffect, useState } from "react";
import { setServerNow } from "./lib";
export type Drawing = {
  id: number; status: "open" | "committed" | "drawn" | "paying" | "paid" | "void"; voidReason: string | null; moment: number | null; gift: string; policy: "holders" | "open"; rules: string;
  opensAt: string; closesAt: string; selectsAt: string; round: number; entries: number | null; commitment: string | null; committedAt: string | null; memo: string | null; winner: string | null; winnerIndex: number | null; drawnAt: string | null; payout: string | null; paidAt: string | null;
};
export type FullDrawing = Drawing & { algorithm: string; drand: { name: string; chain: string; signature: string | null; randomness: string | null }; entryList: string[] | null };
export type FundTx = { signature: string; direction: "in" | "out" | "none"; lamports: string; fee_lamports: string; type: "creator_fee" | "gift" | "network" | "deposit" | "other"; block_time: string | null; drawing_id: string | null };
export type Fund = {
  now: number; live: boolean; stage: "token" | "setup" | "paused" | "ended" | "live"; mint: string | null; treasury: string | null; policy: "holders" | "open"; rulesVersion: string; sponsor: { name: string; contact: string } | null; turnstileSiteKey: string | null;
  /** The coin's address. Shown at the top even before the coin exists on Solana; everything else waits for `mint`. */
  ca?: string | null;
  signup: boolean; signups: number; holdersEntered: number | null; holderMinimum: string;
  /** Sizes set in advance for the next gifts, in order, and how many gifts came before them. */
  stopBelowUsd?: number | null; marketCap?: { usd: number; at: string } | null;
  plan?: string[]; given?: number;
  tiers: { from: string; gift: string }[]; feeReserve: string; windowMinutes: number; midnightOpenMinutes: number; midnightCloseMinutes: number; selectDelayMinutes: number;
  feeRoute: { ok: boolean; locked: boolean; reason: string | null } | null;
  treasuryState: { confirmed: string; pending: string | null; reserved: string; spendable: string; nextGift: string | null; usdMicros: string | null; priceAt: string | null; holders: number | null; holdersAt: string | null; takenAt: string; stale: boolean } | null;
  totals: { fees: string; gifts: string; network: string; deposits: string; completed: number; distributed: string };
  transactions: FundTx[]; drawings: Drawing[]; history: Drawing[];
};
export async function api<T>(path: string, body?: unknown): Promise<T> {
  const r = await fetch(`/api/${path}`, body === undefined ? undefined : { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => null);
  if (!r.ok || !j) throw new Error(j?.error ?? "The server didn't answer. Try again in a minute.");
  return j as T;
}
/** A design preview has no server, so it shows the real "before launch" screens instead of an error. */
const PREVIEW = import.meta.env.VITE_PREVIEW === "1";
export function useFund() {
  const [fund, setFund] = useState<Fund | null>(null), [down, setDown] = useState(false);
  useEffect(() => {
    if (PREVIEW) { setFund({ now: Date.now(), live: false, stage: "token", mint: null, treasury: null, policy: "open", rulesVersion: "2026-12-31.2", sponsor: null, turnstileSiteKey: null, signup: false, signups: 0, holdersEntered: null, holderMinimum: "100000000000", tiers: [["100000000", "100000000"], ["1000000000", "250000000"], ["3000000000", "500000000"], ["5000000000", "1000000000"], ["10000000000", "2000000000"]].map(([from, gift]) => ({ from, gift })), feeReserve: "20000000", windowMinutes: 60, midnightOpenMinutes: 58, midnightCloseMinutes: 4, selectDelayMinutes: 4, feeRoute: null, treasuryState: null, totals: { fees: "0", gifts: "0", network: "0", deposits: "0", completed: 0, distributed: "0" }, transactions: [], drawings: [], history: [] }); return; }
    let on = true, timer = 0;
    const load = async () => {
      try {
        const t = Date.now(), r = await fetch("/api/state"); if (!r.ok) throw 0;
        const f = (await r.json()) as Fund; if (!on) return;
        const age = Number(r.headers.get("age") ?? 0) * 1000; setServerNow(f.now + age, Date.now() - t); setFund(f); setDown(false);
      } catch { if (on) setDown(true); }
      if (on) timer = window.setTimeout(load, document.hidden ? 90_000 : 20_000);
    };
    load();
    return () => { on = false; clearTimeout(timer); };
  }, []);
  return { fund, down };
}
