import { createHmac, randomBytes } from "node:crypto";
export type XKeys = { key: string; secret: string; token: string; tokenSecret: string };
export type PostToX = (text: string) => Promise<string>;
const enc = (s: string) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

export function xKeys(env: Record<string, string | undefined>): XKeys | null {
  const [key, secret, token, tokenSecret] = [env.X_API_KEY, env.X_API_SECRET, env.X_ACCESS_TOKEN, env.X_ACCESS_SECRET].map((v) => v?.trim() ?? "");
  return key && secret && token && tokenSecret ? { key, secret, token, tokenSecret } : null;
}
export function oauthHeader(method: string, url: string, k: XKeys, nonce: string, seconds: number, extra: Record<string, string> = {}) {
  const p: Record<string, string> = { oauth_consumer_key: k.key, oauth_nonce: nonce, oauth_signature_method: "HMAC-SHA1", oauth_timestamp: String(seconds), oauth_token: k.token, oauth_version: "1.0" };
  const all = Object.entries({ ...p, ...extra }).map(([a, b]) => [enc(a), enc(b)]).sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] < b[1] ? -1 : 1)).map(([a, b]) => `${a}=${b}`).join("&");
  const sig = createHmac("sha1", `${enc(k.secret)}&${enc(k.tokenSecret)}`).update(`${method}&${enc(url)}&${enc(all)}`).digest("base64");
  return "OAuth " + Object.entries({ ...p, oauth_signature: sig }).map(([a, b]) => `${enc(a)}="${enc(b)}"`).join(", ");
}
export const poster = (k: XKeys): PostToX => async (text) => {
  const url = "https://api.x.com/2/tweets";
  const r = await fetch(url, { method: "POST", signal: AbortSignal.timeout(15_000), headers: { authorization: oauthHeader("POST", url, k, randomBytes(16).toString("hex"), Math.floor(Date.now() / 1000)), "content-type": "application/json" }, body: JSON.stringify({ text }) });
  const j: any = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`X said ${r.status}: ${String(j.detail ?? j.title ?? "").slice(0, 160)}`);
  return String(j.data?.id ?? "");
};
/** No link in the text: X charges about thirteen times more for a post with one. */
export function winnerPost(p: { sol: string; winner: string; entries: number; place: string | null }) {
  const from = p.entries === 1 ? "the only entry" : `${p.entries.toLocaleString("en-US")} entries`;
  return `${p.place ? `2027 just reached ${p.place}.` : "We have a winner."}\n\n${p.sol} SOL sent to ${p.winner}\n\nPicked at random from ${from}. Payment is confirmed on Solana. $MIDNIGHT`;
}
