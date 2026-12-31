import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { SITE, sol } from "../shared/config";
import { useFund } from "./api";
import { Globe, bearing, canDraw3D, subsolar, type Pick, type View } from "./globe/globe";
import { FlatMap } from "./globe/FlatMap";
import { MOMENTS, brief, coinPage, localClock, now, passed, simulated, split, viewerTime, pad } from "./lib";
import { Enter } from "./ui/Enter";
import { FundSection } from "./ui/FundSection";
import { Midnights } from "./ui/Midnights";
import { Morning } from "./ui/Morning";
import { Results } from "./ui/Results";
import { TopCA } from "./ui/bits";

type Show = { moment: number; real: boolean; full: boolean };
const SECTIONS = ["now", "midnights", "fund", "enter", "results", "morning"] as const;

export default function App() {
  const canvas = useRef<HTMLCanvasElement>(null), globe = useRef<Globe | null>(null);
  const [flat, setFlat] = useState(false), [t, setT] = useState(now), [show, setShow] = useState<Show | null>(null);
  const [pick, setPick] = useState<{ p: NonNullable<Pick>; x: number; y: number } | null>(null), [selected, setSelected] = useState<number | null>(null);
  const { fund, down } = useFund();
  const n = passed(t), next = MOMENTS[n] ?? null;
  const focus = useRef({ moment: 0, held: false, full: false }); focus.current = { moment: show?.moment ?? selected ?? Math.min(n, MOMENTS.length - 1), held: show !== null || selected !== null, full: Boolean(show?.full) };

  useEffect(() => { const i = setInterval(() => setT(now()), 250); return () => clearInterval(i); }, []);

  const celebrate = useCallback((moment: number, real: boolean) => {
    // Someone reading the fund or entering a gift gets a small note instead of losing their place.
    const full = scrollY < document.getElementById("fund")!.offsetTop - innerHeight * 0.5;
    globe.current?.resetSpin(); setPick(null); setShow({ moment, real, full }); if (!real) globe.current?.stage(MOMENTS[moment].at * 1000 + 1000);
    const travel = real ? 0 : 1300; // Rehearsals fly there first. Real ones are already facing the place.
    setTimeout(() => globe.current?.celebrate(moment), travel);
  }, []);
  useEffect(() => { if (!show) return; const i = setTimeout(() => { setShow(null); setSelected(null); globe.current?.stage(null); }, show.real ? 13500 : 12500); return () => clearTimeout(i); }, [show]);

  // The archive links here to replay one.
  useEffect(() => { const r = Number(new URLSearchParams(location.search).get("replay") ?? NaN); if (!MOMENTS[r] || MOMENTS[r].at * 1000 > now()) return; const i = setTimeout(() => celebrate(r, false), 2500); return () => clearTimeout(i); }, [celebrate]);
  // A midnight that passes while the page is open sets off its fireworks. Opening the page later doesn't replay it as if it were live.
  const seen = useRef(n);
  useEffect(() => { if (n > seen.current) { setSelected(null); celebrate(n - 1, true); } seen.current = n; }, [n, celebrate]);

  useEffect(() => {
    if (!canDraw3D()) { setFlat(true); return; }
    let g: Globe;
    try { g = globe.current = new Globe(canvas.current!); } catch { setFlat(true); return; }
    if (import.meta.env.DEV) (window as never as { globe: Globe }).globe = g;
    g.onPick = (p, x, y) => { g.hover(p ? (p.kind === "city" ? p.city.moment : p.moment) : -9); setPick(p ? { p, x, y } : null); };
    const label = document.getElementById("pin")!;
    let boxes: { top: number; h: number }[] = [];
    const measure = () => { boxes = SECTIONS.map((id) => { const e = document.getElementById(id)!; return { top: e.offsetTop, h: e.offsetHeight }; }); };
    const ro = new ResizeObserver(measure); ro.observe(document.body); measure();
    g.onFrame = () => {
      const f0 = focus.current, m = MOMENTS[f0.moment], phone = innerWidth < 860, sun = subsolar(now()), y = scrollY + innerHeight * 0.55;
      // Until a midnight is close, drift along the line where it is midnight right now. Then turn to face the place itself.
      const near = f0.held || m.at * 1000 - now() < 5 * 60_000, dark = sun.lng + 180 + (g.reduced ? 0 : 40 * Math.sin(performance.now() / 26000));
      // For a celebration the camera drops low and looks across the place, so the shells burst against the sky.
      if (f0.full) { const v = { lat: m.lat - 32, lng: m.lng, low: phone ? 2.05 : 1.9, pitch: phone ? 22 : 25 }; g.setViews(v, v, 0); label.style.opacity = "0"; return; }
      const hero = near ? { lat: m.lat * 0.7, lng: m.lng } : { lat: 20, lng: dark };
      // Low over the night side, facing the sun as it clears the edge of the Earth
      const rise = { lat: 12, lng: sun.lng - 122, roll: -bearing(12, sun.lng - 122, sun.lat, sun.lng) };
      const views: View[] = phone
        ? [{ ...hero, fill: 0.94, y: -0.17 }, { lat: m.lat * 0.7, lng: m.lng, fill: 0.94, y: -0.2 }, { lat: m.lat * 0.4 - 6, lng: m.lng, low: 1.42, pitch: 57 }, { lat: 12, lng: m.lng + 38, low: 1.42, pitch: 57, roll: -14 }, { lat: 24, lng: m.lng + 80, low: 1.42, pitch: 58, roll: 10 }, { ...rise, low: 1.36, pitch: 55 }]
        : [{ ...hero, fill: 0.9, x: 0.23, y: 0.02 }, { lat: m.lat * 0.75, lng: m.lng - 4, fill: 0.78, x: 0.265 }, { lat: m.lat * 0.4 - 8, lng: m.lng, low: 1.42, pitch: 57 }, { lat: 12, lng: m.lng + 38, low: 1.4, pitch: 52, roll: -16 }, { lat: 24, lng: m.lng + 80, low: 1.42, pitch: 56, roll: 10 }, { ...rise, low: 1.34, pitch: 54, x: 0.12 }];
      let i = 0; while (i < boxes.length - 1 && y > boxes[i + 1].top) i++;
      const end = boxes[i + 1]?.top ?? Infinity, span = Math.min(innerHeight * 0.7, (boxes[i]?.h ?? 1) * 0.8), f = Math.min(1, Math.max(0, (y - (end - span)) / span));
      g.setViews(views[i], views[Math.min(i + 1, views.length - 1)], f * f * (3 - 2 * f));
      const at = i < 2 && scrollY < innerHeight * (phone ? 1.2 : 1.6) ? g.project(m.lat, m.lng) : null;
      label.style.opacity = at ? "1" : "0"; if (at) label.style.transform = `translate(${at.x}px,${at.y}px)`;
    };
    const cover = new IntersectionObserver(([e]) => { const on = e.isIntersecting && e.boundingClientRect.top <= 60; g.cover(on); document.body.classList.toggle("day", on); }, { threshold: [0, 0.01, 1], rootMargin: "-30px 0px -94% 0px" });
    cover.observe(document.getElementById("daylight")!);
    return () => { ro.disconnect(); cover.disconnect(); g.onFrame = undefined; };
  }, []);

  const choose = (m: number) => { globe.current?.resetSpin(); globe.current?.hover(m); setSelected(m); };
  const jump = (id: string) => document.getElementById(id)!.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  const giftHere = show?.real ? [...(fund?.drawings ?? []), ...(fund?.history ?? [])].find((d) => d.moment === show.moment && d.winner) : undefined;
  const pinned = MOMENTS[focus.current.moment];
  const left = useMemo(() => (next ? split(next.at * 1000 - t) : null), [next, t]);

  return (
    <>
      <canvas ref={canvas} id="sky" aria-label="Interactive Earth. Drag to turn it, select a city or region to see its local time." role="img" hidden={flat} />
      {flat && <FlatMap passed={n} />}
      <div id="pin" aria-hidden="true"><i />{!show && <span>{pinned.lead}</span>}</div>

      <header className="bar">
        <a className="name" href="#now" onClick={(e) => { e.preventDefault(); scrollTo({ top: 0, behavior: "smooth" }); }}><img src="/logo.png" alt="" width="950" height="356" />{SITE.name}</a>
        <nav aria-label="Main">
          <a href="#midnights">Midnights</a><a href="#fund">Gift fund</a><a href="#results">Results</a><a href="#rules">Rules</a><a href="/archive">Archive</a><a className="onx" href={`https://x.com/${SITE.x}`} target="_blank" rel="noreferrer" aria-label={`${SITE.name} on X`}><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M18.2 2.3h3.4l-7.4 8.4 8.7 11.5h-6.8l-5.3-7-6.1 7H1.3l7.9-9L.9 2.3h7l4.8 6.4 5.5-6.4Zm-1.2 17.9h1.9L6.9 4.2h-2l12.1 16Z" /></svg></a>
        </nav>
        {(fund?.mint ?? fund?.ca) && <TopCA mint={(fund!.mint ?? fund!.ca)!} />}
      </header>
      {simulated && <p className="sim">Simulated clock, development build only</p>}

      <main data-show={show?.full ? "" : undefined}>
        <section id="now" className="hero">
          <div className="words">
            {next && left ? (
              <h1>
                <span className="lead">2027 reaches</span> <span className="where">{next.lead}</span> <span className="lead">in</span>
                <span className="count" role="timer" aria-label={`${brief(next.at * 1000 - t)}`}>
                  {([[left.d, "d"], [left.h, "h"], [left.m, "m"], [left.s, "s"]] as const).filter(([v, u]) => u !== "d" || v > 0).map(([v, u]) => <span key={u}><b>{u === "d" ? v : pad(v).split("").map((c, i) => <i key={i}>{c}</i>)}</b><small>{u}</small></span>)}
                </span>
              </h1>
            ) : (
              <h1><span className="where">2027 is everywhere.</span></h1>
            )}
            <p className="sub">{next ? "Follow midnight around the Earth, with fireworks at every stop. " : "Every place on Earth has made it. The gifts keep going. "}The coin's trading fees pay for SOL gifts that anyone can enter free.</p>
            <div className="acts">
              <button className="go" onClick={() => jump("enter")}>Enter the next gift</button>
              <a className="watch" href={fund?.mint ? coinPage(fund.mint) : "/live"}>Watch the stream</a>
            </div>
          </div>
          {!flat && <div className="zoom"><button aria-label="Zoom in" onClick={() => globe.current?.zoom(1.2)}>+</button><button aria-label="Zoom out" onClick={() => globe.current?.zoom(1 / 1.2)}>−</button></div>}
        </section>

        <Midnights t={t} passed={n} selected={selected} onChoose={choose} onRehearse={(m) => { setSelected(m); celebrate(m, false); }} gifts={fund?.drawings ?? []} canRehearse={!flat} />
        <FundSection fund={fund} down={down} />
        <Enter fund={fund} down={down} t={t} />
        <Results fund={fund} />
        <Morning fund={fund} />
      </main>

      {show && (
        <div className={show.full ? "greet" : "greet small"} role="status">
          <p className="big">{show.real ? "Happy New Year," : MOMENTS[show.moment].at * 1000 <= t ? "Replay:" : "Rehearsal for"} {MOMENTS[show.moment].lead}</p>
          <p>{show.real ? <>It's now 2027 in {MOMENTS[show.moment].also}.</> : <>{MOMENTS[show.moment].at * 1000 <= t ? "It happened" : "The real one is"} {viewerTime(MOMENTS[show.moment].at * 1000)}, your time.</>}{giftHere && <> {sol(giftHere.gift)} SOL goes to <code>{giftHere.winner!.slice(0, 4)}…{giftHere.winner!.slice(-4)}</code>.</>}</p>
          <p className="fine">Animated by this site, not live footage.</p>
        </div>
      )}
      {pick && <Info pick={pick} t={t} close={() => { setPick(null); globe.current?.hover(-9); }} />}
    </>
  );
}

function Info({ pick, t, close }: { pick: { p: NonNullable<Pick>; x: number; y: number }; t: number; close: () => void }) {
  const { p } = pick, m = MOMENTS[p.kind === "city" ? p.city.moment : p.moment], left = m.at * 1000 - t, clock = p.kind === "city" ? localClock(p.city, t) : null;
  useEffect(() => { const k = (e: KeyboardEvent) => e.key === "Escape" && close(); addEventListener("keydown", k); addEventListener("scroll", close, { once: true }); return () => { removeEventListener("keydown", k); removeEventListener("scroll", close); }; });
  return (
    <div className="info" style={{ left: Math.min(innerWidth - 252, Math.max(12, pick.x + 14)), top: Math.min(innerHeight - 150, Math.max(70, pick.y - 20)) }} role="dialog" aria-label="Place">
      <button className="x" onClick={close} aria-label="Close">×</button>
      <strong>{p.kind === "city" ? p.city.name : m.lead + " and region"}</strong>
      {clock && <span>{clock.day} {clock.time} there now</span>}
      <span>{left > 0 ? `2027 in ${brief(left)}` : "Already in 2027"}</span>
      {p.kind === "region" && <span className="soft">{m.zones.length === 1 ? "1 time zone" : `${m.zones.length} time zones`}, including {m.also}</span>}
    </div>
  );
}
