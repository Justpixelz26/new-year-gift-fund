import { useEffect, useState } from "react";
import { SITE, sol } from "../../shared/config";
import { api } from "../api";
import { MOMENTS, now, short, solscan, viewerTime } from "../lib";
type Row = { moment: number; at: string; messages: { id: number; name: string; body: string; city: string }[]; gift: { id: number; gift: string; winner: string; payout: string | null } | null };
export default function Archive() {
  const [rows, setRows] = useState<Row[] | null>(null), [down, setDown] = useState(false), t = now();
  useEffect(() => { document.title = `Celebration archive, ${SITE.name}`; api<Row[]>("archive").then(setRows).catch(() => setDown(true)); }, []);
  return (
    <main className="keep">
      <a className="name" href="/">{SITE.name}</a>
      <h1>The night 2027 arrived</h1>
      <p className="lede">All 37 midnights, in the order they happened, with the messages sent for each one. The fireworks replay exactly as they were drawn.</p>
      {down && <p className="warn">Messages aren't loading right now. The replays still work.</p>}
      <ol>{MOMENTS.map((m) => {
        const r = rows?.find((x) => x.moment === m.id), done = m.at * 1000 <= t;
        return (
          <li key={m.id} className={done ? "" : "later"}>
            <div className="head"><h2>{m.lead}</h2><p>{m.also}</p><p className="soft">{done ? "" : "Coming "}{viewerTime(m.at * 1000)} your time</p>{done && <a className="go" href={`/?replay=${m.id}`}>Replay<span className="sr"> {m.lead}</span></a>}</div>
            {done && <div className="said">
              {r?.gift && <p className="won">{sol(r.gift.gift)} SOL gift to <a href={r.gift.payout ? solscan("tx", r.gift.payout) : solscan("account", r.gift.winner)} target="_blank" rel="noreferrer">{short(r.gift.winner)}</a></p>}
              {r?.messages.length ? <ul>{r.messages.map((x) => <li key={x.id}><p>{x.body}</p><span>{x.name}, {x.city}</span></li>)}</ul> : r ? <p className="soft">Nobody sent a message for this one.</p> : rows && <p className="soft">Being written into the archive.</p>}
            </div>}
          </li>
        );
      })}</ol>
    </main>
  );
}
