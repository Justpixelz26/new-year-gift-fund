/** The automated broadcast. StreamLite opens this page in a plain browser on a small server and films it,
 *  so the Earth and fireworks are pre-rendered clips and everything that must be true right now is live text. */
import { useEffect, useMemo, useRef, useState } from "react";
import { SITE, sol, usd } from "../../shared/config";
import { useFund } from "../api";
import { CITIES, MOMENTS, TOTAL_ZONES, citiesOf, localClock, now, pad, passed, split, zonesPassed } from "../lib";
import { useWall, type Note } from "../wall";
import "../live.css";

const SCENE = 24_000, SHOW = 40_000, CHEERS = 180_000, CLOSE = 60_000;
const A = MOMENTS[0].at, B = MOMENTS[MOMENTS.length - 1].at;
const clip = (k: "show" | "loop", id: number) => `/clips/${k}-${id}.webm`;
type Scene = "count" | "wall" | "ahead" | "earlier" | "gift";

/** Swaps clips without a black flash: the new one fades in over the old one once it has a picture to show. */
function Clip({ src, playing = true, loop = true, className }: { src: string; playing?: boolean; loop?: boolean; className: string }) {
  const box = useRef<HTMLDivElement>(null), was = useRef({ src: "", playing: false });
  useEffect(() => {
    const el = box.current!, old = [...el.querySelectorAll("video")];
    let v = old.find((x) => x.dataset.src === src && x.dataset.gone === undefined);
    if (!v) {
      v = document.createElement("video"); v.muted = true; v.playsInline = true; v.preload = "auto"; v.dataset.src = src; v.src = src; el.append(v);
      const me = v, retry = () => setTimeout(() => me.isConnected && me.load(), 4000); me.addEventListener("error", retry);
      const wait = setInterval(() => { if (!me.isConnected) return clearInterval(wait); if (me.readyState < 2) return; clearInterval(wait); me.classList.add("ready"); old.forEach((x) => { x.dataset.gone = ""; setTimeout(() => x.remove(), 1400); }); }, 60);
    }
    v.loop = loop;
    if (playing) { if (was.current.src === src && !was.current.playing) v.currentTime = 0; v.play().catch(() => {}); } else { v.pause(); if (was.current.src !== src || loop) v.currentTime = 0; }
    was.current = { src, playing };
  }, [src, playing, loop]);
  return <div ref={box} className={className} />;
}

export default function Live() {
  const [t, setT] = useState(now), { fund } = useFund(), wall = useWall(12_000), born = useRef(Date.now());
  useEffect(() => { document.body.classList.add("onair"); document.title = `${SITE.name} live`; const i = setInterval(() => setT(now()), 200); return () => { clearInterval(i); document.body.classList.remove("onair"); }; }, []);
  const n = passed(t), next = MOMENTS[n] ?? null, last = MOMENTS[n - 1] ?? null, until = next ? next.at * 1000 - t : Infinity, since = last ? t - last.at * 1000 : Infinity;
  const phase: "show" | "cheers" | "close" | "scenes" = since < SHOW ? "show" : since < CHEERS && until > CLOSE ? "cheers" : until <= CLOSE ? "close" : "scenes";

  // A page that films itself for 26 hours starts fresh now and then, never near a midnight.
  useEffect(() => { if (phase === "scenes" && until > 12 * 60_000 && Date.now() - born.current > 4 * 3_600_000) location.reload(); }, [phase, until]);
  // Fetch the next celebration well ahead, so it can't be late.
  const soon = next && until < 15 * 60_000 ? next.id : null;
  useEffect(() => { if (soon !== null) fetch(clip("show", soon)).catch(() => {}); }, [soon]);

  const notes = wall?.messages ?? [], tick = Math.floor(t / SCENE), open = fund?.drawings.find((d) => d.status === "open");
  const order: Scene[] = useMemo(() => ["count", ...(notes.length >= 3 ? ["wall" as const] : []), "count", "ahead", ...(last ? ["earlier" as const] : []), "gift"], [notes.length >= 3, Boolean(last)]);
  const scene: Scene = !next ? order.filter((s) => s !== "count" && s !== "ahead")[tick % Math.max(1, order.filter((s) => s !== "count" && s !== "ahead").length)] : until < 5 * 60_000 ? "count" : order[tick % order.length];
  const here = phase === "show" || phase === "cheers" ? notes.filter((x) => x.moment === last!.id) : [];
  const pool = here.length ? here : notes, one = pool.length ? pool[Math.floor(t / 9000) % pool.length] : null;
  const back = last ? MOMENTS[(tick * 7) % n] : null, d = next ? split(until) : null;
  const giftHere = last && [...(fund?.drawings ?? []), ...(fund?.history ?? [])].find((x) => x.moment === last.id && x.winner);
  const full = phase === "show" || phase === "cheers" ? last! : phase === "close" ? next! : scene === "earlier" ? back! : null;

  return (
    <div className="air" data-phase={phase} data-scene={full ? "full" : scene}>
      {full ? <Clip className="full" src={clip("show", full.id)} playing={phase !== "close"} loop={phase !== "cheers"} /> : <Clip className={scene === "count" || scene === "ahead" ? "globe" : "globe far"} src={clip("loop", next?.id ?? MOMENTS.length - 1)} />}

      <header><b>{SITE.name}</b><span>{location.host}</span>{fund?.mint && <code>{fund.mint}</code>}</header>

      {phase === "close" && d && <div className="mid"><p>2027 reaches {next!.lead} in</p><strong className={d.total <= 10 ? "ten" : ""} key={d.total <= 10 ? d.total : "x"}>{d.total}</strong></div>}
      {(phase === "show" || phase === "cheers") && <div className="greeting" key={last!.id}><h1>Happy New Year, {last!.lead}</h1><p>It's now 2027 in {last!.also}.{giftHere && <> {sol(giftHere.gift)} SOL goes to {giftHere.winner!.slice(0, 4)}…{giftHere.winner!.slice(-4)}.</>}</p><p className="note">Fireworks animated by this site</p></div>}

      {phase === "scenes" && <section key={`${scene}-${scene === "count" ? next?.id : tick}`}>
        {scene === "count" && d && <><h1>2027 reaches<em>{next!.lead}</em>in</h1><p className="digits">{([[d.h + d.d * 24, "h"], [d.m, "m"], [d.s, "s"]] as const).map(([v, u]) => <span key={u}>{pad(v).split("").map((c, i) => <i key={i}>{c}</i>)}<small>{u}</small></span>)}</p><p className="also">{next!.also}</p></>}
        {scene === "ahead" && <><h2>Next to celebrate</h2><ol>{MOMENTS.slice(n, n + 5).map((m) => { const c = CITIES.find((x) => x.name === m.lead)!, s = split(m.at * 1000 - t); return <li key={m.id}><strong>{m.lead}</strong><span>{localClock(c, t).time} there now</span><b>{s.d * 24 + s.h}h {pad(s.m)}m</b></li>; })}</ol></>}
        {scene === "wall" && <><h2>From around the world</h2><ul>{pick(notes, tick, 4).map((x) => <li key={x.id}><p>{x.body}</p><span>{x.name}, {x.city}</span></li>)}</ul></>}
        {scene === "earlier" && back && <div className="greeting"><h1>{back.lead}</h1><p>Replay. {citiesOf(back.id).slice(0, 4).map((c) => c.name).join(", ")} entered 2027 {ago(t - back.at * 1000)} ago.</p></div>}
        {scene === "gift" && <div className="gift">{fund?.treasuryState ? <><h2>{sol(fund.treasuryState.spendable, 3)} SOL ready to give</h2><p>{fund.treasuryState.usdMicros && <>About {usd(fund.treasuryState.spendable, fund.treasuryState.usdMicros)}. </>}Paid for by the coin's trading fees.</p></> : <><h2>Trading fees become SOL gifts</h2><p>Each gift goes to one entrant, drawn with public randomness.</p></>}
          <p className="call">{open ? <>{sol(open.gift)} SOL is open for entry now, free for anyone at {location.host}</> : <>Entry is free for anyone 18 or older. Rules at {location.host}</>}</p></div>}
      </section>}

      <footer>
        {one && scene !== "wall" ? <p className="one" key={one.id + "-" + Math.floor(t / 9000)}><q>{one.body}</q> <span>{one.name}, {one.city}</span></p> : <p className="one invite">Send your message at {location.host}</p>}
        <div className="ruler"><div><i style={{ width: `${Math.min(100, Math.max(0, ((t / 1000 - A) / (B - A)) * 100))}%` }} />{MOMENTS.map((m) => <s key={m.id} className={m.id < n ? "on" : m.id === n ? "up" : ""} style={{ left: `${((m.at - A) / (B - A)) * 100}%` }} />)}</div><span>{zonesPassed(t)} of {TOTAL_ZONES} time zones in 2027</span></div>
      </footer>
    </div>
  );
}
const pick = (l: Note[], seed: number, k: number) => Array.from({ length: Math.min(k, l.length) }, (_, i) => l[(seed * k + i) % l.length]).filter((x, i, a) => a.indexOf(x) === i);
const ago = (ms: number) => { const m = Math.floor(ms / 60000); return m < 60 ? `${m} minutes` : m < 2880 ? `${Math.floor(m / 60)} hour${m < 120 ? "" : "s"}` : `${Math.floor(m / 1440)} days`; };
