/** The automated broadcast. StreamLite opens this page in a plain browser on a small server and films it,
 *  so the Earth and fireworks are pre-rendered clips and everything that must be true right now is live text. */
import { useEffect, useMemo, useRef, useState } from "react";
import { SITE, sol, usd } from "../../shared/config";
import { useFund, type Drawing } from "../api";
import { HOUR_CLIP, middleOfHour, pinAt, showPin, steady } from "../broadcast";
import { CITIES, MOMENTS, TOTAL_ZONES, citiesOf, localClock, now, pad, passed, split, zonesPassed } from "../lib";
import { INTRO, Intro, introAt, slideAt } from "./Intro";
import "../live.css";

const SCENE = 20_000, SHOW = 50_000, WINNER = 5 * 60_000, CLOSE = 60_000;
const A = MOMENTS[0].at, B = MOMENTS[MOMENTS.length - 1].at;
type Scene = "count" | "gift" | "winners" | "ahead" | "earlier" | "done";
type Place = { lat: number; lng: number; name: string } | null;

/** Swaps clips without a black flash: the new one fades in over the old one once it has a picture to show. */
function Clip({ src, pin, hour, hold }: { src: string; pin: Place; hour: number; hold: boolean }) {
  const box = useRef<HTMLDivElement>(null), dot = useRef<HTMLDivElement>(null), aim = useRef({ pin, hour, hold }); aim.current = { pin, hour, hold };
  useEffect(() => {
    const el = box.current!, old = [...el.querySelectorAll("video")];
    if (old.some((x) => x.dataset.src === src && x.dataset.gone === undefined)) return;
    const v = document.createElement("video"); v.muted = v.loop = v.playsInline = true; v.preload = "auto"; v.dataset.src = src; v.src = src; el.append(v);
    v.addEventListener("error", () => setTimeout(() => v.isConnected && v.load(), 4000));
    const wait = setInterval(() => { if (!v.isConnected) return clearInterval(wait); if (v.readyState < 2) return; clearInterval(wait); v.classList.add("ready"); old.forEach((x) => { x.dataset.gone = ""; setTimeout(() => x.remove(), 1400); }); }, 60);
  }, [src]);
  // During the last minute the next celebration waits on its first frame, over the right place, and starts at zero.
  useEffect(() => { const v = [...box.current!.querySelectorAll("video")].at(-1); if (!v) return; if (hold) { v.pause(); v.currentTime = 0; } else v.play().catch(() => {}); }, [src, hold]);
  // Keeps the marker on the city while the filmed Earth sways.
  useEffect(() => {
    let raf = 0;
    const move = () => {
      raf = requestAnimationFrame(move);
      const { pin, hour, hold } = aim.current, v = [...box.current!.querySelectorAll("video")].at(-1), d = dot.current!;
      const at = pin && v?.classList.contains("ready") ? hold ? showPin(pin.lat, pin.lng) : pinAt(hour, (v.currentTime / HOUR_CLIP.seconds) % 1, pin.lat, pin.lng) : null;
      if (!at || !v) { d.style.opacity = "0"; return; }
      const w = v.clientWidth, h = v.clientHeight, s = Math.max(w / HOUR_CLIP.width, h / HOUR_CLIP.height), f = parseFloat(getComputedStyle(v).objectPosition) / 100;
      const x = (w - HOUR_CLIP.width * s) * f + at.x * HOUR_CLIP.width * s; d.style.opacity = x > 14 && x < w - 60 ? "1" : "0";
      d.style.transform = `translate(${x}px,${(h - HOUR_CLIP.height * s) / 2 + at.y * HOUR_CLIP.height * s}px)`;
    };
    move(); return () => cancelAnimationFrame(raf);
  }, []);
  return <div ref={box} className={src.includes("/hour") ? "film planet" : "film"}><div ref={dot} className="spot"><i /><span>{pin?.name}</span></div></div>;
}

/** Quiet music under the stream. A browser that wants a tap first gets one; /live?music=off keeps it silent. */
function useMusic() {
  useEffect(() => {
    if (new URLSearchParams(location.search).get("music") === "off") return;
    const a = new Audio("/music.mp3"); a.loop = true; a.volume = 0.8; let told = false, retry = 0;
    const tell = (s: string) => { if (!told) { told = true; fetch(`/api/sound?is=${s}`).catch(() => {}); } };
    const start = () => a.play().then(() => tell("on"), (e) => { if (e.name === "NotAllowedError") tell("blocked"); });
    a.addEventListener("error", () => { retry = window.setTimeout(() => { a.load(); start(); }, 8000); });
    start(); const tap = () => { if (a.paused) start(); };
    addEventListener("pointerdown", tap); addEventListener("keydown", tap);
    return () => { clearTimeout(retry); a.pause(); a.removeAttribute("src"); removeEventListener("pointerdown", tap); removeEventListener("keydown", tap); };
  }, []);
}

function Wallet({ of }: { of: string }) {
  const half = Math.ceil(of.length / 2);
  return <h1 className="wallet" aria-label={of}><span><b>{of.slice(0, 4)}</b>{of.slice(4, half)}</span><span>{of.slice(half, -4)}<b>{of.slice(-4)}</b></span></h1>;
}

export default function Live() {
  const [t, setT] = useState(now), { fund } = useFund(), born = useRef(Date.now()), opened = useRef(t);
  useEffect(() => { document.body.classList.add("onair"); document.title = `${SITE.name} live`; const i = setInterval(() => setT(now()), 200); return () => { clearInterval(i); document.body.classList.remove("onair"); }; }, []);
  useMusic();
  const n = passed(t), next = MOMENTS[n] ?? null, last = MOMENTS[n - 1] ?? null, until = next ? next.at * 1000 - t : Infinity, since = last ? t - last.at * 1000 : Infinity;

  const won = useMemo(() => [...(fund?.drawings ?? []), ...(fund?.history ?? [])].filter((d): d is Drawing & { winner: string; drawnAt: string } => Boolean(d.winner && d.drawnAt)).sort((a, b) => +new Date(b.drawnAt) - +new Date(a.drawnAt)), [fund]);
  const fresh = won.find((d) => { const age = t - +new Date(d.drawnAt); return age >= 0 && age < WINNER; }), open = fund?.drawings.find((d) => d.status === "open" && +new Date(d.closesAt) > t);
  const intro = next && until > INTRO + 2 * CLOSE ? introAt(t, opened.current) : null, slide = intro === null ? 0 : slideAt(intro);
  const phase: "show" | "close" | "winner" | "intro" | "scenes" = since < SHOW ? "show" : until <= CLOSE ? "close" : fresh ? "winner" : intro !== null ? "intro" : "scenes";

  // A page that films itself for 26 hours starts fresh now and then, never near a midnight.
  useEffect(() => { if (phase === "scenes" && until > 12 * 60_000 && Date.now() - born.current > 4 * 3_600_000) location.reload(); }, [phase, until]);
  // Fetch the next celebration well ahead, so it can't be late.
  const soon = next && until < 15 * 60_000 ? next.id : null;
  useEffect(() => { if (soon !== null) fetch(`/clips/show-${soon}.webm`).catch(() => {}); }, [soon]);

  const tick = Math.floor(t / SCENE);
  const order: Scene[] = [next ? "count" : "done", "gift", ...(next ? ["count" as const] : []), ...(won.length ? ["winners" as const] : []), ...(next ? ["ahead" as const] : []), ...(last ? ["earlier" as const] : [])];
  const scene: Scene = next && (until < 5 * 60_000 || (intro === null && introAt(t - SCENE, opened.current) !== null)) ? "count" : order[tick % order.length];
  const back = last ? MOMENTS[(tick * 7) % n] : null, d = next ? split(until) : null, hour = middleOfHour(t);
  const fire = phase === "show" ? last!.id : phase === "close" ? next!.id : phase === "winner" ? fresh!.moment ?? last?.id ?? null : phase === "intro" && slide === 0 ? next!.id : phase === "scenes" && scene === "earlier" ? back!.id : null;
  const src = fire !== null ? `/clips/show-${fire}.webm` : `/clips/hour-${new Date(t).getUTCHours()}.webm`;
  const sees = useMemo(() => Boolean(next && steady(hour, next.lat, next.lng)), [next, hour]);
  const pin: Place = next && (phase === "close" || (fire === null && sees && (scene === "count" || scene === "ahead"))) ? { lat: next.lat, lng: next.lng, name: next.lead } : null;
  const left = open ? split(+new Date(open.closesAt) - t) : null;

  return (
    <div className="air" data-phase={phase} data-scene={phase === "scenes" ? scene : phase}>
      <Clip src={src} pin={pin} hour={hour} hold={phase === "close"} />
      <header><b><img src="/logo.png" alt="" />{SITE.name}</b>{fund?.mint && <code>{fund.mint}</code>}</header>

      {phase === "close" && d && <section key="close"><p className="over">2027 reaches {next!.lead} in</p><strong className={d.total <= 10 ? "secs ten" : "secs"} key={d.total <= 10 ? d.total : "x"}>{d.total}</strong></section>}

      {phase === "show" && <section key={`show-${last!.id}`} className="low"><h1>Happy New Year, {last!.lead}</h1><p>It's now 2027 in {last!.also}.</p></section>}

      {phase === "winner" && <section key={`w-${fresh!.id}`} className="prize">
        <p className="sum">{sol(fresh!.gift)} SOL</p><p className="over">goes to this wallet</p>
        <Wallet of={fresh!.winner} />
        <p>{fresh!.payout && fresh!.status === "paid" ? "Sent. The payment is confirmed on Solana." : "Drawn. The payment is on its way."}</p>
        <p className="soft">{fresh!.entries ? `Picked from ${fresh!.entries.toLocaleString("en-US")} ${fresh!.entries === 1 ? "entry" : "entries"} with public randomness. ` : ""}Check the draw at {location.host}</p>
      </section>}

      {phase === "intro" && <section key={`intro-${slide}`} className={slide === 0 ? "intro low" : "intro"}><Intro slide={slide} place={next!.lead} /></section>}

      {phase === "scenes" && <section key={`${scene}-${scene === "count" ? next?.id : tick}`} className={scene === "earlier" ? "low" : ""}>
        {scene === "count" && d && <><p className="over">2027 reaches</p><h1 className="city">{next!.lead}</h1><p className="digits">{([[d.h + d.d * 24, "h"], [d.m, "m"], [d.s, "s"]] as const).map(([v, u]) => <span key={u}>{pad(v).split("").map((c, i) => <i key={i}>{c}</i>)}<small>{u}</small></span>)}</p><p>{next!.also}</p></>}
        {scene === "done" && <><h1 className="city">2027 is everywhere</h1><p>All {TOTAL_ZONES} time zones have made it.</p></>}
        {scene === "ahead" && <><h2>Next to celebrate</h2><ol>{MOMENTS.slice(n, n + 5).map((m) => { const c = CITIES.find((x) => x.name === m.lead)!, s = split(m.at * 1000 - t); return <li key={m.id}><strong>{m.lead}</strong><span>{localClock(c, t).time} there</span><b>{s.d * 24 + s.h}h {pad(s.m)}m</b></li>; })}</ol></>}
        {scene === "winners" && <><h2>Winners so far</h2><ol>{won.slice(0, 5).map((w) => <li key={w.id}><strong>{w.winner.slice(0, 5)}…{w.winner.slice(-5)}</strong><span>{w.moment !== null ? MOMENTS[w.moment].lead : `Gift ${w.id}`}</span><b className="gold">{sol(w.gift)} SOL</b></li>)}</ol></>}
        {scene === "earlier" && back && <><h1>{back.lead}</h1><p>Replay. {citiesOf(back.id).slice(0, 4).map((c) => c.name).join(", ")} entered 2027 {ago(t - back.at * 1000)} ago.</p></>}
        {scene === "gift" && <>{open ? <><p className="sum">{sol(open.gift)} SOL</p><p className="over">Open for entry now</p><p>Free for anyone 18 or older at {location.host}</p></>
          : fund?.treasuryState ? <><p className="sum">{sol(fund.treasuryState.spendable, 3)} SOL</p><p className="over">ready to give away</p><p>{fund.treasuryState.usdMicros && <>About {usd(fund.treasuryState.spendable, fund.treasuryState.usdMicros)}. </>}Paid for by the coin's trading fees.</p></>
          : <><h2>Trading fees become SOL gifts</h2><p>One entry is picked for each gift, and the winning wallet is shown right here.</p></>}</>}
      </section>}

      <footer>
        <p>{open && left ? <><b>{sol(open.gift)} SOL gift.</b> Enter free at {location.host} <em>{left.h ? `${left.h}h ` : ""}{pad(left.m)}m {pad(left.s)}s left</em></> : fire !== null && phase !== "winner" && phase !== "close" && phase !== "intro" ? "Fireworks animated by this site" : <>{location.host}<span className="handle">@{SITE.x} on X</span></>}</p>
        <div className="ruler"><i style={{ width: `${Math.min(100, Math.max(0, ((t / 1000 - A) / (B - A)) * 100))}%` }} />{MOMENTS.map((m) => <s key={m.id} className={m.id < n ? "on" : m.id === n ? "up" : ""} style={{ left: `${((m.at - A) / (B - A)) * 100}%` }} />)}</div>
        <p className="tally">{zonesPassed(t)} of {TOTAL_ZONES} time zones in 2027</p>
      </footer>
    </div>
  );
}
const ago = (ms: number) => { const m = Math.floor(ms / 60000); return m < 60 ? `${m} minute${m === 1 ? "" : "s"}` : m < 2880 ? `${Math.floor(m / 60)} hour${m < 120 ? "" : "s"}` : `${Math.floor(m / 1440)} days`; };
