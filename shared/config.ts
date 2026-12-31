/** Everything about the project that isn't a secret. Name, token and wallets are blank until the owner supplies them. */
export const SITE = {
  name: "Midnight",
  ticker: "MIDNIGHT",
  x: "MidnightNY_2027",
  url: "https://midnight2027.com",
};

export const SOL = 1_000_000_000n;

/** Gift size by spendable balance (lamports). Approved tiers from the brief. */
export const DEFAULT_TIERS: Tier[] = [
  { from: 100_000_000n, gift: 100_000_000n },
  { from: 1n * SOL, gift: 250_000_000n },
  { from: 3n * SOL, gift: 500_000_000n },
  { from: 5n * SOL, gift: 1n * SOL },
  { from: 10n * SOL, gift: 2n * SOL },
];
export type Tier = { from: bigint; gift: bigint };

/** No single payout may exceed this, whatever the tiers say. */
export const MAX_PAYOUT = 2n * SOL;
/** Kept back for network costs, on top of the rent minimum every Solana account needs. */
export const DEFAULT_FEE_RESERVE = 20_000_000n;
export const RENT_MINIMUM = 890_880n;

export const RULES_VERSION = "2026-12-31.2";

export type EntryPolicy = "holders" | "open";

export const DEFAULTS = {
  /** Free for everyone, same odds. Requiring the coin for a random prize risks being an illegal lottery. */
  entryPolicy: "open" as EntryPolicy,
  /** Most wallets one internet connection can sign up. A sign-up covers every gift, and households and phone networks share connections. */
  signupsPerConnection: 10,
  /** Coins a wallet needs to be entered without signing up, in the coin's smallest unit (6 decimals). Stops one person spreading dust over thousands of wallets. */
  holderMinimum: 100_000_000_000n,
  /** Minutes entry stays open after New Year's */
  windowMinutes: 60,
  /** Minutes before a midnight that its drawing opens, and closes */
  midnightOpenMinutes: 58,
  midnightCloseMinutes: 4,
  midnightLatestOpenMinutes: 15,
  /** Minutes between closing and the public randomness, in fund drawings */
  selectDelayMinutes: 4,
  /** Don't collect fees until this much is waiting, so network costs stay small */
  collectThreshold: 10_000_000n,
};

/** Countries where entry is blocked. [VERIFY] with counsel before payouts go live. */
export const BLOCKED_COUNTRIES = ["CU", "IR", "KP", "SY"];
/** Occupied regions of Ukraine under US sanctions, as "country-region". */
export const BLOCKED_REGIONS = ["UA-43", "UA-40", "UA-14", "UA-09"];

export function giftFor(spendable: bigint, tiers: Tier[] = DEFAULT_TIERS): bigint | null {
  let gift: bigint | null = null;
  for (const t of [...tiers].sort((a, b) => (a.from < b.from ? -1 : 1))) if (spendable >= t.from) gift = t.gift;
  return gift;
}

/** Tiers for the next gift when its size was set in advance. If the fund can't cover that size, the usual smaller ones stand in. */
export function tiersFor(done: number, plan: bigint[], tiers: Tier[]): Tier[] {
  const size = plan[done];
  return size === undefined ? tiers : [...tiers.filter((t) => t.from < size && t.gift < size), { from: size, gift: size }];
}

/** Exact SOL text from lamports. No floating point. */
export function sol(lamports: bigint | string | number, maxDecimals = 9): string {
  let v = BigInt(lamports);
  const neg = v < 0n;
  if (neg) v = -v;
  const frac = (v % SOL).toString().padStart(9, "0").slice(0, maxDecimals).replace(/0+$/, "");
  return `${neg ? "-" : ""}${(v / SOL).toLocaleString("en-US")}${frac ? "." + frac : ""}`;
}

/** Whole coins from the smallest unit. */
export const coins = (v: bigint | string) => (BigInt(v) / 1_000_000n).toLocaleString("en-US");

/** USD text from lamports and a price in millionths of a dollar. */
export function usd(lamports: bigint | string, priceMicros: bigint | string): string {
  const cents = (BigInt(lamports) * BigInt(priceMicros)) / SOL / 10_000n;
  return `$${(cents / 100n).toLocaleString("en-US")}.${(cents % 100n).toString().padStart(2, "0")}`;
}
