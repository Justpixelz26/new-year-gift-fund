import type { Wallet } from "@wallet-standard/base";
import { useEffect, useRef, useState } from "react";
import { DEFAULTS, SITE, coins, sol } from "../../shared/config";
import { api, type Fund } from "../api";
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
  const refresh = async () => setMe(await api<Me>("me"));
  const join = () => run(async () => { await api("enter", { adult: true, rules: fund!.rulesVersion, turnstile: token }); setToken(""); await refresh(); });
  const leave = () => run(async () => { await api("leave", {}); setAgree(false); await refresh(); });
  const needRobot = Boolean(fund?.turnstileSiteKey) && !token, min = coins(fund?.holderMinimum ?? DEFAULTS.holderMinimum), auto = Boolean(me?.holds && !me.left), isIn = Boolean(me?.signedUp || auto);
  const waiting = down ? ["Sign-up isn't loading", "The server isn't answering. This page keeps trying."]
    : !fund ? ["Checking for gifts", ""]
    : fund.stage === "paused" ? ["New gifts are paused", "Gifts already drawn stay on the books and results can't change."]
    : fund.stage === "ended" ? ["The gifts have ended", `The coin's market cap fell below $${(fund.stopBelowUsd ?? 0).toLocaleString("en-US")}, so no new gifts will open. Any gift already announced is still drawn and paid.`]
    : fund.signup ? ["Sign up once, in for every gift", fund.stage === "live" ? "No gift is open this minute. The next one opens by itself once the fund can cover it, and you'll already be in." : "You can sign up now. Gifts start once the coin is live and at least 0.1 SOL is ready to give."]
    : ["Sign-up isn't open yet", "The official rules are being finalised. No gift is announced until then."];
  return (
    <section id="enter" className="enter">
      <div className="panel">
        {open.length === 0 ? <><h2>{waiting[0]}</h2>{waiting[1] && <p className="lede">{waiting[1]}</p>}</> : <h2>{open.length === 1 ? `${sol(open[0].gift)} SOL is open for entry` : `${open.length} gifts are open for entry`}</h2>}

        {open.map((d) => (
          <article key={d.id} className="ticket">
            <header><h3>Gift {d.id}: {sol(d.gift)} SOL</h3>{d.moment !== null && <p>Drawn as 2027 reaches {MOMENTS[d.moment].lead}</p>}</header>
            <dl><div><dt>Entry closes in</dt><dd>{brief(+new Date(d.closesAt) - t)}</dd></div><div><dt>Drawn</dt><dd>{viewerTime(+new Date(d.selectsAt))}</dd></div></dl>
            {isIn && <p className="in">You're in this one.</p>}
          </article>
        ))}

        {fund && (fund.signups > 0 || Boolean(fund.holdersEntered)) && <dl className="counts"><div><dt>Signed up</dt><dd>{fund.signups.toLocaleString("en-US")}</dd></div>{fund.holdersEntered !== null && <div><dt>In by holding the coin</dt><dd>{fund.holdersEntered.toLocaleString("en-US")}</dd></div>}</dl>}

        {me?.wallet && isIn && (
          <div className="joined">
            <p className="in">{me.signedUp ? "You're in for every gift from now on. There's nothing else to do." : `You're in automatically because this wallet holds ${min} or more ${SITE.ticker}.`}</p>
            {!me.signedUp && fund?.signup && <p className="fine">That lasts as long as you hold them when entry closes. Sign up below to stay in either way. It's still one entry.</p>}
            <button className="text" disabled={busy} onClick={leave}>Take my wallet out</button>
          </div>
        )}
        {me?.wallet && me.left && <p className="fine">Your wallet is out of future gifts. Sign up again to come back.</p>}
        {me?.wins?.map((w) => <p key={w.drawing} className="in">You won gift {w.drawing}: {sol(w.gift)} SOL. {w.status === "paid" ? "It's in your wallet." : "Payment is on its way."}</p>)}

        {fund?.signup && me?.wallet && !me.signedUp && (
          <div className="join">
            <label className="agree"><input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} /><span>I'm 18 or older, I'm allowed to enter where I live, and I accept the <a href="#rules">official rules</a>.</span></label>
            {fund.turnstileSiteKey && <Robot siteKey={fund.turnstileSiteKey} onToken={setToken} />}
            <button className="go" disabled={!agree || busy || needRobot} onClick={join}>{busy ? "Signing up" : "Enter every gift"}</button>
          </div>
        )}

        {fund?.signup && !me?.wallet && (
          <div className="connect">
            <p>Free, with no purchase needed. You sign a message, never a transaction.</p>
            {wallets.map((w) => <button key={w.name} className="go" disabled={busy} onClick={() => run(async () => setMe(await signIn(w)))}><img src={w.icon} alt="" width={22} height={22} />{busy ? "Check your wallet" : `Connect ${w.name}`}</button>)}
            {wallets.length === 0 && <><a className="go" href={openIn("phantom")}>Open in Phantom</a><a className="alt" href={openIn("solflare")}>Open in Solflare</a><p className="fine">No wallet was found in this browser. These links open this page inside your wallet app.</p></>}
          </div>
        )}
        {error && <p className="warn" role="alert">{error}</p>}
        {me?.wallet && <p className="fine">Signed in as {short(me.wallet)}. <button className="text" onClick={() => run(async () => { await api("logout", {}); setMe({ wallet: null }); })}>Sign out</button></p>}

        {rest.length > 0 && <ul className="soon">{rest.map((d) => <li key={d.id}><strong>Gift {d.id}, {sol(d.gift)} SOL.</strong> {d.status === "paying" || d.status === "drawn" ? <>Won by {short(d.winner!)}. Payment on its way.</> : d.status === "committed" ? <>{d.entries} entries locked. Drawn {viewerTime(+new Date(d.selectsAt))}.</> : <>Entry has closed. Checking entries.</>}</li>)}</ul>}

        {!isIn && (
          <ol className="how">
            <li><strong>Sign up once.</strong> It covers every gift from then on. You don't need to own the coin.</li>
            <li><strong>Or hold {min} {SITE.ticker}.</strong> You're entered automatically at every draw, with the same odds.</li>
            <li><strong>That's it.</strong> If your wallet wins, the SOL is sent straight to it.</li>
          </ol>
        )}
      </div>
    </section>
  );
}
