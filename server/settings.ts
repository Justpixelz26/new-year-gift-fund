import { DEFAULTS, DEFAULT_FEE_RESERVE, DEFAULT_TIERS, MAX_PAYOUT, type EntryPolicy, type Tier } from "../shared/config.js";
import type { Db } from "./db.js";

export type Settings = {
  mint: string | null; treasury: string | null; paused: boolean;
  /** Below this market cap in dollars, no new gifts open. `stopped` is set once it happens and stays until the owner clears it. */
  stopBelowUsd: number | null; stopped: boolean;
  sponsorName: string | null; sponsorContact: string | null; counselApproved: boolean;
  entryPolicy: EntryPolicy; tiers: Tier[]; plan: bigint[]; feeReserve: bigint; collectThreshold: bigint; holderMinimum: bigint;
  windowMinutes: number; midnightOpenMinutes: number; midnightCloseMinutes: number; midnightLatestOpenMinutes: number; selectDelayMinutes: number;
};
const ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const lamports = (v: unknown) => { if (typeof v !== "string" || !/^\d{1,18}$/.test(v)) throw new Error("Amounts must be whole lamports, as text"); return BigInt(v); };
const minutes = (lo: number, hi: number) => (v: unknown) => { if (!Number.isInteger(v) || (v as number) < lo || (v as number) > hi) throw new Error(`Must be ${lo} to ${hi} minutes`); return v as number; };
const text = (v: unknown) => { if (v === null || v === "") return null; if (typeof v !== "string" || v.length > 200) throw new Error("Text up to 200 characters"); return v.trim(); };
const address = (v: unknown) => { if (v === null || v === "") return null; if (typeof v !== "string" || !ADDRESS.test(v)) throw new Error("Not a Solana address"); return v; };
const bool = (v: unknown) => { if (typeof v !== "boolean") throw new Error("Must be on or off"); return v; };

/** What the owner may change, and the limits on each. Changes only ever reach drawings that aren't announced yet. */
export const FIELDS: Record<keyof Settings, (v: any) => unknown> = {
  mint: address, treasury: address, paused: bool, stopped: bool,
  stopBelowUsd: (v) => { if (v === null) return null; if (!Number.isInteger(v) || (v as number) < 1 || (v as number) > 100_000_000) throw new Error("Must be whole dollars"); return v as number; },
  sponsorName: text, sponsorContact: text, counselApproved: bool,
  entryPolicy: (v) => { if (v !== "holders" && v !== "open") throw new Error("Unknown entry rule"); return v; },
  tiers: (v) => {
    if (!Array.isArray(v) || !v.length || v.length > 10) throw new Error("1 to 10 tiers");
    const t = v.map((x) => ({ from: lamports(x.from), gift: lamports(x.gift) }));
    for (let i = 0; i < t.length; i++) {
      if (t[i].gift <= 0n || t[i].gift > t[i].from || t[i].gift > MAX_PAYOUT) throw new Error("A gift can't exceed its threshold or 2 SOL");
      if (i && (t[i].from <= t[i - 1].from || t[i].gift < t[i - 1].gift)) throw new Error("Tiers must go up");
    }
    return t;
  },
  feeReserve: (v) => { const n = lamports(v); if (n < 5_000_000n || n > 500_000_000n) throw new Error("Reserve must be 0.005 to 0.5 SOL"); return n; },
  collectThreshold: lamports,
  plan: (v) => { if (!Array.isArray(v) || v.length > 40) throw new Error("Must be a list of sizes"); return v.map((x) => { const n = lamports(x); if (n < 1n || n > MAX_PAYOUT) throw new Error("Each size must be above zero and at most 2 SOL"); return n; }); },
  holderMinimum: (v) => { const n = lamports(v); if (n < 1n) throw new Error("Must be above zero"); return n; },
  windowMinutes: minutes(10, 10_080), midnightOpenMinutes: minutes(10, 1440), midnightCloseMinutes: minutes(3, 60),
  midnightLatestOpenMinutes: minutes(8, 1440), selectDelayMinutes: minutes(3, 60),
};
export const DEFAULT_SETTINGS: Settings = {
  mint: null, treasury: null, paused: false, stopBelowUsd: null, stopped: false, sponsorName: null, sponsorContact: null, counselApproved: false,
  entryPolicy: DEFAULTS.entryPolicy, tiers: DEFAULT_TIERS, plan: [], feeReserve: DEFAULT_FEE_RESERVE, collectThreshold: DEFAULTS.collectThreshold, holderMinimum: DEFAULTS.holderMinimum,
  windowMinutes: DEFAULTS.windowMinutes, midnightOpenMinutes: DEFAULTS.midnightOpenMinutes, midnightCloseMinutes: DEFAULTS.midnightCloseMinutes,
  midnightLatestOpenMinutes: DEFAULTS.midnightLatestOpenMinutes, selectDelayMinutes: DEFAULTS.selectDelayMinutes,
};
export const jsonSafe = (v: unknown): any => JSON.parse(JSON.stringify(v, (_, x) => (typeof x === "bigint" ? x.toString() : x)));

export async function loadSettings(db: Db): Promise<Settings> {
  const s: any = { ...DEFAULT_SETTINGS };
  for (const { key, value } of await db.q("select key, value from nygf.config where key not in ('holder_list','x_tokens')")) if (key in FIELDS) s[key] = FIELDS[key as keyof Settings](value);
  return s;
}
export async function saveSetting(db: Db, wallet: string, key: string, value: unknown) {
  if (!(key in FIELDS)) throw new Error("Unknown setting");
  FIELDS[key as keyof Settings](value);
  if (key === "mint" || key === "treasury") {
    // Swapping these mid-drawing would strand an announced gift.
    if ((await db.q("select 1 from nygf.drawings where status in ('open','committed','drawn','paying') limit 1")).length) throw new Error("Wait until the current drawing is finished");
  }
  await db.q("insert into nygf.admin_log(wallet, action, detail) values ($1, 'set', $2::text::jsonb)", [wallet, JSON.stringify({ key, value })]);
  await db.q("insert into nygf.config(key, value) values ($1, $2::text::jsonb) on conflict (key) do update set value = excluded.value, updated_at = now()", [key, JSON.stringify(value)]);
}
