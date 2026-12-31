import type { Wallet } from "@wallet-standard/base";
import { useEffect, useRef, useState } from "react";
import { sol } from "../../shared/config";
import { api, type Drawing, type Fund } from "../api";
import { MOMENTS, brief, short, viewerTime } from "../lib";
import { listWallets, openIn, signIn, watchWallets, type Me } from "../wallet";

declare global { interface Window { turnstile?: { render(el: HTMLElement, o: object): string; reset(id?: string): void } } }
export function Robot({ siteKey, onToken }: { siteKey: string; onToken(t: string): void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const go = () => ref.current && !ref.current.childElementCount && window.turnstile?.render(ref.current, { sitekey: siteKey, theme: "dark", callback: onToken, "expired-callback": () => onToken("") });
    if (window.turnstile) { go(); return; }
    const s = document.createElement("script"); s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"; s.async = true; s.onload = go; document.head.append(s);
  }, [siteKey, onToken]);
  return <div ref={ref} />;
}

export function Enter({ fund, down, t }: { fund: Fund | null; down: boolean; t: number }) {
  const [wallets, setWallets] = useState<Wallet[]>([]), [me, setMe] = useState<Me | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState(""), [agree, setAgree] = useState(false), [token, setToken] = useState("");
  useEffect(() => { const f = () => setWallets([...listWallets()]); f(); return watchWallets(f); }, []);
  useEffect(() => { api<Me>("me").then(setMe).catch(() => {}); }, []);
  const open = (fund?.drawings ?? []).filter((d) => d.status === "open" && +new Date(d.closesAt) > t), rest = (fund?.drawings ?? []).filter((d) => !open.includes(d));
  const run = async (f: () => Promise<void>) => { setBusy(true); setError(""); try { await f(); } catch (e) { const m = (e as Error).message ?? ""; setError(/reject|cancel|denied/i.test(m) ? "The request was cancelled in your wallet." : m || "That didn't work. Try again."); } setBusy(false); };
  const enter = (d: Drawing) => run(async () => { await api("enter", { drawing: d.id, adult: true, rules: fund!.rulesVersion, turnstile: token }); setMe(await api<Me>("me")); setToken(""); });
  const holders = fund?.policy === "holders", needRobot = Boolean(fund?.turnstileSiteKey) && !token;
  const waiting = down ? ["Entry isn't loading", "The server isn't answering. This page keeps trying."]
    : !fund ? ["Checking for open gifts", ""]
    : fund.stage === "token" ? ["Entry opens after the coin launches", "The first gift opens once the coin is live and at least 0.1 SOL is ready to give."]
    : fund.stage === "setup" ? ["Entry isn't open yet", "The official rules are being finalised. No gift is announced until then."]
    : fund.stage === "paused" ? ["New gifts are paused", "Gifts already drawn stay on the books and results can't change."]
    : ["No gift is open right now", "The next one opens by itself once the fund can cover it."];
  return (
    <section id="enter" className="enter">
      <div className="panel">
        {open.length === 0 ? <><h2>{waiting[0]}</h2>{waiting[1] && <p className="lede">{waiting[1]}</p>}</> : <h2>{open.length === 1 ? `${sol(open[0].gift)} SOL is open for entry` : `${open.length} gifts are open for entry`}</h2>}

        {open.map((d) => {
          const mine = me?.entries?.find((e) => e.drawing === d.id);
          return (
            <article key={d.id} className="ticket">
              <header><h3>Gift {d.id}: {sol(d.gift)} SOL</h3>{d.moment !== null && <p>Drawn as 2027 reaches {MOMENTS[d.moment].lead}</p>}</header>
              <dl><div><dt>Entry closes in</dt><dd>{brief(+new Date(d.closesAt) - t)}</dd></div><div><dt>Drawn</dt><dd>{viewerTime(+new Date(d.selectsAt))}</dd></div><div><dt>Entries</dt><dd>{d.entries ?? 0}</dd></div></dl>
              {mine ? <p className="in">You're in. Entry {mine.public_id}. {holders && "Keep holding until entry closes, or it won't count."}</p>
                : me?.wallet ? <>
                    <label className="agree"><input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} /><span>I'm 18 or older, I'm allowed to enter where I live, and I accept the <a href="#rules">official rules</a>.</span></label>
                    {fund!.turnstileSiteKey && <Robot siteKey={fund!.turnstileSiteKey} onToken={setToken} />}
                    <button className="go" disabled={!agree || busy || needRobot} onClick={() => enter(d)}>{busy ? "Entering" : "Enter this gift"}</button>
                  </> : null}
            </article>
          );
        })}

        {open.length > 0 && !me?.wallet && (
          <div className="connect">
            <p>{holders ? "Any amount of the coin gets you one entry. Holding more doesn't change your odds." : "Entry is free and no purchase is needed. Everyone gets one entry with the same odds, whether or not they own the coin."} You sign a message, never a transaction.</p>
            {wallets.map((w) => <button key={w.name} className="go" disabled={busy} onClick={() => run(async () => setMe(await signIn(w)))}><img src={w.icon} alt="" width={22} height={22} />{busy ? "Check your wallet" : `Connect ${w.name}`}</button>)}
            {wallets.length === 0 && <><a className="go" href={openIn("phantom")}>Open in Phantom</a><a className="alt" href={openIn("solflare")}>Open in Solflare</a><p className="fine">No wallet was found in this browser. These links open this page inside your wallet app.</p></>}
          </div>
        )}
        {error && <p className="warn" role="alert">{error}</p>}
        {me?.wallet && <p className="fine">Signed in as {short(me.wallet)}. <button className="text" onClick={() => run(async () => { await api("logout", {}); setMe({ wallet: null }); })}>Sign out</button></p>}

        {rest.length > 0 && <ul className="soon">{rest.map((d) => <li key={d.id}><strong>Gift {d.id}, {sol(d.gift)} SOL.</strong> {d.status === "paying" || d.status === "drawn" ? <>Won by {short(d.winner!)}. Payment on its way.</> : d.status === "committed" ? <>{d.entries} entries locked. Drawn {viewerTime(+new Date(d.selectsAt))}.</> : <>Entry has closed. Checking entries.</>}</li>)}</ul>}

        {open.length === 0 && (
          <ol className="how">
            <li><strong>Connect a Solana wallet.</strong> {holders ? "It needs to hold the coin. Any amount counts as one entry." : "You don't need to own the coin."}</li>
            <li><strong>Sign a message.</strong> Entry is free and can't move your funds.</li>
            <li><strong>Watch the draw.</strong> The winner's SOL is sent straight to their wallet.</li>
          </ol>
        )}
      </div>
    </section>
  );
}
