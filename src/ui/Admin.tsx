import type { Wallet } from "@wallet-standard/base";
import { useCallback, useEffect, useState } from "react";
import { sol } from "../../shared/config";
import { api } from "../api";
import { short, solscan } from "../lib";
import { listWallets, signIn, watchWallets, type Me } from "../wallet";

type Data = { wallet: string; settings: Record<string, any>; blockers: string[]; signer: string | null; livePayouts: boolean; feeRoute: { ok: boolean; reason?: string; locked: boolean } | null; jobs: any[]; log: any[]; payouts: any[]; messages: any[] };
const TEXT: [string, string][] = [["mint", "Coin address"], ["treasury", "Gift fund wallet"], ["sponsorName", "Sponsor name"], ["sponsorContact", "Sponsor contact"]];
const MINUTES: [string, string][] = [["windowMinutes", "Entry window after New Year"], ["selectDelayMinutes", "Wait between closing and drawing"], ["midnightOpenMinutes", "Midnight gifts open before midnight"], ["midnightLatestOpenMinutes", "Latest a midnight gift may open"], ["midnightCloseMinutes", "Midnight gifts close before midnight"]];

export default function Admin() {
  const [wallets, setWallets] = useState<Wallet[]>([]), [me, setMe] = useState<Me | null>(null), [d, setD] = useState<Data | null>(null), [msg, setMsg] = useState("");
  useEffect(() => { document.body.classList.add("admin"); const f = () => setWallets([...listWallets()]); f(); api<Me>("me").then(setMe).catch(() => setMe({ wallet: null })); return watchWallets(f); }, []);
  const load = useCallback(() => api<Data>("admin").then(setD).catch((e) => setMsg(e.message)), []);
  useEffect(() => { if (me?.admin) load(); }, [me, load]);
  const act = async (f: () => Promise<unknown>, ok: string) => { setMsg(""); try { await f(); setMsg(ok); await load(); } catch (e) { setMsg((e as Error).message); } };
  const set = (key: string, value: unknown) => act(() => api("admin/set", { key, value }), "Saved. It applies to gifts that aren't announced yet.");
  if (!me?.wallet) return <main className="desk"><h1>Owner area</h1><p>Sign in with the owner wallet.</p>{wallets.map((w) => <button key={w.name} className="go" onClick={() => signIn(w).then(setMe).catch((e) => setMsg(e.message))}>Connect {w.name}</button>)}{!wallets.length && <p>No wallet found in this browser.</p>}<p role="status">{msg}</p></main>;
  if (!me.admin) return <main className="desk"><h1>Owner area</h1><p>{short(me.wallet)} isn't an owner wallet.</p></main>;
  if (!d) return <main className="desk"><h1>Owner area</h1><p>{msg || "Loading"}</p></main>;
  const s = d.settings, bad = d.jobs.filter((j) => j.status !== "done");
  return (
    <main className="desk">
      <h1>Owner area</h1><p role="status">{msg}</p>
      <section><h2>{d.blockers.length ? "Before gifts can open" : "Gifts are live"}</h2>{d.blockers.length > 0 && <ul>{d.blockers.map((b) => <li key={b}>{b}</li>)}</ul>}
        {d.feeRoute && <p>Creator fees: {d.feeRoute.ok ? `all go to the gift fund${d.feeRoute.locked ? ", locked" : ""}` : d.feeRoute.reason}</p>}
        <button className="go" onClick={() => set("paused", !s.paused)}>{s.paused ? "Resume gifts and payments" : "Pause new gifts and payments"}</button></section>
      <section><h2>Setup</h2>{TEXT.map(([k, l]) => <Field key={k} label={l} value={s[k] ?? ""} save={(v) => set(k, v || null)} />)}
        <label className="agree"><input type="checkbox" checked={s.counselApproved} onChange={(e) => set("counselApproved", e.target.checked)} /><span>I've had the official rules checked and approve them</span></label></section>
      <section><h2>Timing, in minutes</h2>{MINUTES.map(([k, l]) => <Field key={k} label={l} value={String(s[k])} save={(v) => set(k, Number(v))} />)}</section>
      <section><h2>Gift sizes</h2><Field label="Kept for network costs (lamports)" value={String(s.feeReserve)} save={(v) => set("feeReserve", v)} /><Tiers value={s.tiers} save={(v) => set("tiers", v)} /></section>
      <section><h2>Messages</h2><button className="go" onClick={() => set("messagesOn", !s.messagesOn)}>{s.messagesOn ? "Close messages and hide them all" : "Open messages"}</button>
        <ul className="log tall">{d.messages.map((m) => <li key={m.id} className={m.removed_at ? "gone" : ""}><strong>{m.name}, {m.city}:</strong> {m.body} {m.removed_at ? "(removed)" : <button className="text" onClick={() => act(() => api("admin/remove", { id: m.id }), "Removed.")}>Remove</button>}</li>)}</ul>{!d.messages.length && <p>None yet.</p>}</section>
      <section><h2>Background jobs</h2><p>{bad.length ? `${bad.length} need attention` : "All recent jobs finished"}</p><ul className="log">{bad.slice(0, 20).map((j) => <li key={j.idempotency_key}><strong>{j.job_type}</strong> {j.status}, tried {j.retries + 1} time{j.retries ? "s" : ""}. {j.error}</li>)}</ul><button className="go" onClick={() => act(() => api("admin/run", {}), "Jobs ran.")}>Run jobs now</button></section>
      <section><h2>Payments</h2><ul className="log">{d.payouts.map((p) => <li key={p.id}><strong>Gift {p.drawing_id}</strong> {sol(p.lamports)} SOL to {short(p.recipient)}, {p.status}. <a href={solscan("tx", p.signature)} target="_blank" rel="noreferrer">Solscan</a></li>)}</ul>{!d.payouts.length && <p>None yet.</p>}</section>
      <section><h2>Change log</h2><ul className="log">{d.log.map((l) => <li key={l.id}>{new Date(l.at).toLocaleString()} {l.action} {l.detail && <code>{JSON.stringify(l.detail)}</code>}</li>)}</ul></section>
    </main>
  );
}
function Field({ label, value, save }: { label: string; value: string; save(v: string): void }) {
  const [v, setV] = useState(value); useEffect(() => setV(value), [value]);
  return <form className="fld" onSubmit={(e) => { e.preventDefault(); save(v.trim()); }}><label><span>{label}</span><input value={v} onChange={(e) => setV(e.target.value)} spellCheck={false} /></label><button disabled={v === value}>Save</button></form>;
}
function Tiers({ value, save }: { value: { from: string; gift: string }[]; save(v: unknown): void }) {
  const [v, setV] = useState(value); useEffect(() => setV(value), [value]);
  const edit = (i: number, k: "from" | "gift", x: string) => setV(v.map((t, j) => (j === i ? { ...t, [k]: x.replace(/\D/g, "") } : t)));
  return <form className="tiers" onSubmit={(e) => { e.preventDefault(); save(v); }}>{v.map((t, i) => <div key={i}><label>From <input value={t.from} onChange={(e) => edit(i, "from", e.target.value)} /></label><label>Gift <input value={t.gift} onChange={(e) => edit(i, "gift", e.target.value)} /></label><span>{sol(t.from || 0)} gives {sol(t.gift || 0)} SOL</span></div>)}<button>Save sizes</button></form>;
}
