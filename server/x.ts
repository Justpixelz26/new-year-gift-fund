/** Posting to the project's X account with OAuth 2.0. The owner approves once on X, and the site keeps that approval fresh by itself. */
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import type { Db } from "./db.js";
export type PostToX = (text: string, image?: Uint8Array) => Promise<string>;
export type XApp = { id: string; secret: string };
type Tokens = { access: string; refresh: string; expires: number; scope?: string };
export const X_SCOPES = "tweet.read tweet.write users.read media offline.access";
const TOKEN_URL = "https://api.x.com/2/oauth2/token", KEY = "x_tokens";

export function xApp(env: Record<string, string | undefined>): XApp | null {
  const id = env.X_CLIENT_ID?.trim(), secret = env.X_CLIENT_SECRET?.trim();
  return id && secret ? { id, secret } : null;
}
/** What's stored in the database is useless without the client secret, which only the server has. */
const lockKey = (a: XApp) => createHash("sha256").update(`x-tokens:${a.secret}`).digest();
export function seal(a: XApp, t: Tokens) {
  const iv = randomBytes(12), c = createCipheriv("aes-256-gcm", lockKey(a), iv), body = Buffer.concat([c.update(JSON.stringify(t), "utf8"), c.final()]);
  return [iv, c.getAuthTag(), body].map((b) => b.toString("base64")).join(".");
}
export function unseal(a: XApp, text: string): Tokens | null {
  try {
    const [iv, tag, body] = text.split(".").map((x) => Buffer.from(x, "base64")), d = createDecipheriv("aes-256-gcm", lockKey(a), iv);
    d.setAuthTag(tag);
    return JSON.parse(Buffer.concat([d.update(body), d.final()]).toString("utf8"));
  } catch { return null; }
}

export class XAccount {
  constructor(private db: Db, private app: XApp, private handle: string, private now: () => number = Date.now, private http: typeof fetch = fetch) {}
  private load = async () => {
    const v = (await this.db.q("select value from nygf.config where key=$1", [KEY]))[0]?.value;
    return typeof v === "string" ? unseal(this.app, v) : null;
  };
  private save = (t: Tokens) => this.db.q("insert into nygf.config(key,value) values ($1,$2::text::jsonb) on conflict (key) do update set value=excluded.value, updated_at=now()", [KEY, JSON.stringify(seal(this.app, t))]);
  connected = async () => Boolean(await this.load());
  canSendPictures = async () => /(^|\s)media(\.write)?(\s|$)/.test((await this.load())?.scope ?? "");

  authorizeUrl(state: string, verifier: string, redirect: string) {
    const q = { response_type: "code", client_id: this.app.id, redirect_uri: redirect, scope: X_SCOPES, state, code_challenge: createHash("sha256").update(verifier).digest("base64url"), code_challenge_method: "S256" };
    return "https://x.com/i/oauth2/authorize?" + Object.entries(q).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("&");
  }
  private async token(params: Record<string, string>): Promise<Tokens> {
    const r = await this.http(TOKEN_URL, { method: "POST", signal: AbortSignal.timeout(15_000), headers: { "content-type": "application/x-www-form-urlencoded", authorization: `Basic ${Buffer.from(`${encodeURIComponent(this.app.id)}:${encodeURIComponent(this.app.secret)}`).toString("base64")}` }, body: new URLSearchParams(params).toString() });
    const j: any = await r.json().catch(() => ({}));
    if (!r.ok || !j.access_token) throw new Error(`X said ${r.status}: ${String(j.error_description ?? j.error ?? "").slice(0, 160)}`);
    return { access: j.access_token, refresh: j.refresh_token ?? params.refresh_token ?? "", expires: this.now() + Number(j.expires_in ?? 7200) * 1000, scope: j.scope };
  }
  /** Finishes the approval. Only the project's own account is accepted, so nobody else can point the posts at theirs. */
  async connect(code: string, verifier: string, redirect: string) {
    const t = await this.token({ grant_type: "authorization_code", code, redirect_uri: redirect, code_verifier: verifier });
    const r = await this.http("https://api.x.com/2/users/me", { signal: AbortSignal.timeout(15_000), headers: { authorization: `Bearer ${t.access}` } });
    const j: any = await r.json().catch(() => ({})), name = String(j.data?.username ?? "");
    if (!r.ok || !name) throw new Error(`X said ${r.status}: ${String(j.detail ?? j.title ?? "").slice(0, 160)}`);
    if (name.toLowerCase() !== this.handle.toLowerCase()) return { ok: false, name };
    if (!t.refresh) throw new Error("X said 200: no refresh token was given");
    await this.save(t);
    return { ok: true, name };
  }
  /** A pass that still has ten minutes left. Each renewal replaces the stored one, because the old one stops working. */
  private async access() {
    const t = await this.load();
    if (!t) return null;
    if (t.expires - this.now() > 600_000) return t.access;
    try { const n = await this.token({ grant_type: "refresh_token", refresh_token: t.refresh }); await this.save(n); return n.access; }
    catch (err) {
      const again = await this.load(); // Another run may have renewed it a moment ago.
      if (again && again.refresh !== t.refresh) return again.access;
      throw err;
    }
  }
  /** Null when the account isn't connected. */
  async poster(): Promise<PostToX | null> {
    const access = await this.access();
    if (!access) return null;
    return async (text, image) => {
      let media: { media_ids: string[] } | undefined;
      if (image) {
        const form = new FormData(); form.set("media_category", "tweet_image"); form.set("media", new Blob([image as BlobPart], { type: "image/jpeg" }), "picture.jpg");
        const u = await this.http("https://api.x.com/2/media/upload", { method: "POST", signal: AbortSignal.timeout(25_000), headers: { authorization: `Bearer ${access}` }, body: form });
        const k: any = await u.json().catch(() => ({}));
        if (!u.ok || !k.data?.id) throw new Error(`X picture ${u.status}: ${String(k.detail ?? k.title ?? k.errors?.[0]?.message ?? "no picture id").slice(0, 160)}`);
        media = { media_ids: [String(k.data.id)] };
      }
      const r = await this.http("https://api.x.com/2/tweets", { method: "POST", signal: AbortSignal.timeout(15_000), headers: { authorization: `Bearer ${access}`, "content-type": "application/json" }, body: JSON.stringify({ text, media }) });
      const j: any = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(`X said ${r.status}: ${String(j.detail ?? j.title ?? "").slice(0, 160)}`);
      return String(j.data?.id ?? "");
    };
  }
}
/** Links to the winning wallet and to the payment on Solscan, so anyone can check both. */
export function winnerPost(p: { sol: string; winner: string; payout: string | null; entries: number; place: string | null }) {
  const from = p.entries === 1 ? "the only entry" : `${p.entries.toLocaleString("en-US")} entries`;
  return `${p.place ? `2027 just reached ${p.place}.` : "We have a winner."}\n\n${p.sol} SOL sent to this wallet, picked at random from ${from}:\nhttps://solscan.io/account/${p.winner}\n${p.payout ? `\nThe payment:\nhttps://solscan.io/tx/${p.payout}\n` : ""}\n$MIDNIGHT`;
}
/** The place's own fireworks, or a general picture for gifts after New Year's. */
export const winnerPicture = (moment: number | null) => (moment === null ? "/post/winner.jpg" : `/post/m-${moment}.jpg`);
