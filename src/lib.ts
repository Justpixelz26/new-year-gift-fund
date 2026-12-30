import data from "./data/midnights.json";
export type Moment = (typeof data.moments)[number];
export type City = (typeof data.cities)[number];
export const MOMENTS = data.moments;
export const CITIES = data.cities;
export const ZONES = data.zones;
export const TOTAL_ZONES = data.zones.length;
export const VERSION = { tzdata: data.tzdata, boundaries: data.boundaries };
export const citiesOf = (m: number) => CITIES.filter((c) => c.moment === m);

/** Difference between the server's clock and this device's, so a wrong phone clock can't fire a midnight early. */
let skew = 0;
export const setServerNow = (server: number, roundTrip = 0) => { const s = server + roundTrip / 2 - Date.now(); skew = Math.abs(s) > 2000 ? s : 0; };
/** Developers can start the clock anywhere with ?at=2026-12-31T09:59:40Z. Production builds ignore it. */
const start = Date.now();
const fake = import.meta.env.DEV ? Date.parse(new URLSearchParams(location.search).get("at") ?? "") : NaN;
export const simulated = !Number.isNaN(fake);
export const now = () => (simulated ? fake + Date.now() - start : Date.now() + skew);

export const passed = (t: number) => MOMENTS.filter((m) => m.at * 1000 <= t).length;
export const zonesPassed = (t: number) => MOMENTS.reduce((n, m) => n + (m.at * 1000 <= t ? m.zones.length : 0), 0);

export const pad = (n: number) => String(n).padStart(2, "0");
export function split(ms: number) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return { d: Math.floor(s / 86400), h: Math.floor(s / 3600) % 24, m: Math.floor(s / 60) % 60, s: s % 60, total: s };
}
export function brief(ms: number) {
  const { d, h, m, s } = split(ms);
  if (d) return `${d}d ${h}h`;
  if (h) return `${h}h ${pad(m)}m`;
  return `${m}m ${pad(s)}s`;
}
/** Local clock from our own offset table, because browsers often lag behind new time zone rules. */
export function localClock(c: City, t: number) {
  let off = c.off[0][1];
  for (const [from, o] of c.off) if (t / 1000 >= from) off = o;
  const d = new Date(t + off * 1000);
  return { time: `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`, year: d.getUTCFullYear(), day: d.toLocaleDateString("en-GB", { weekday: "short", timeZone: "UTC" }) };
}
export const viewerTime = (ms: number) => new Date(ms).toLocaleString([], { weekday: "short", hour: "numeric", minute: "2-digit" });
export const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;
export const solscan = (kind: "account" | "tx" | "token", id: string) => `https://solscan.io/${kind}/${id}`;
export const coinPage = (mint: string) => `https://pump.fun/coin/${mint}`;
