import { useState } from "react";
import { sol } from "../../shared/config";
import type { Drawing } from "../api";
import { CITIES, MOMENTS, TOTAL_ZONES, brief, localClock, viewerTime, zonesPassed } from "../lib";

const CLOCKS = ["Auckland", "Sydney", "Tokyo", "Mumbai", "Dubai", "London", "New York", "Los Angeles"].map((n) => CITIES.find((c) => c.name === n)!);
const A = MOMENTS[0].at, B = MOMENTS[MOMENTS.length - 1].at;

export function Midnights({ t, passed, selected, onChoose, onRehearse, gifts, canRehearse }: { t: number; passed: number; selected: number | null; onChoose(m: number): void; onRehearse(m: number): void; gifts: Drawing[]; canRehearse: boolean }) {
  const [all, setAll] = useState(false);
  const done = zonesPassed(t), pct = Math.floor((done / TOTAL_ZONES) * 1000) / 10, over = passed >= MOMENTS.length;
  const from = all || over ? 0 : Math.max(0, Math.min(passed, MOMENTS.length - 6)), rows = all ? MOMENTS : MOMENTS.slice(from, from + 6);
  const cur = selected ?? passed;
  return (
    <section id="midnights" className="mid">
      <div className="panel">
        <h2>37 midnights in 25 hours</h2>
        <p className="lede">New Year doesn't arrive on the hour everywhere. Nepal is 15 minutes off its neighbours, and Kiribati starts a full day before Hawaii.</p>

        <div className="day" role="group" aria-label="All midnights, first to last">
          <div className="line"><i style={{ width: `${Math.min(100, Math.max(0, ((t / 1000 - A) / (B - A)) * 100))}%` }} /></div>
          {MOMENTS.map((m) => (
            <button key={m.id} className={m.id < passed ? "on" : ""} aria-pressed={m.id === cur} style={{ left: `${((m.at - A) / (B - A)) * 100}%` }} onClick={() => onChoose(m.id)} aria-label={`${m.lead}, ${viewerTime(m.at * 1000)}`} title={m.lead} />
          ))}
          <span className="ends"><span>{MOMENTS[0].lead}</span><span>{MOMENTS[MOMENTS.length - 1].lead}</span></span>
        </div>
        <p className="tally"><strong>{done} of {TOTAL_ZONES}</strong> time zones are in 2027 ({pct}%)</p>

        <ol className="stops" start={from + 1}>
          {rows.map((m) => {
            const left = m.at * 1000 - t, gift = gifts.find((g) => g.moment === m.id);
            return (
              <li key={m.id} className={m.id < passed ? "past" : m.id === passed ? "next" : ""}>
                <button className="stop" onClick={() => onChoose(m.id)} aria-pressed={m.id === selected}>
                  <span className="who"><strong>{m.lead}</strong><span>{m.also}</span></span>
                  <span className="when"><strong>{left > 0 ? brief(left) : "In 2027"}</strong><span>{viewerTime(m.at * 1000)}</span></span>
                </button>
                {gift && <a className="gift" href="#enter">{sol(gift.gift)} SOL gift</a>}
                {canRehearse && <button className="re" onClick={() => onRehearse(m.id)}>{left > 0 ? "Rehearse" : "Replay"}<span className="sr"> fireworks for {m.lead}</span></button>}
              </li>
            );
          })}
        </ol>
        {!over || !all ? <button className="more" onClick={() => setAll(!all)}>{all ? "Show fewer" : "Show all 37 midnights"}</button> : null}

        <dl className="clocks">{CLOCKS.map((c) => { const k = localClock(c, t); return <div key={c.name} className={k.year >= 2027 ? "new" : ""}><dt>{c.name}</dt><dd>{k.time}</dd></div>; })}</dl>
        <p className="fine">Times shown beside each stop are yours. Zones counted are the {TOTAL_ZONES} on the IANA list that cover land.</p>
      </div>
    </section>
  );
}
