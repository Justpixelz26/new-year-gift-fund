import { useCallback, useState } from "react";
import { api, type Fund } from "../api";
import { CITIES, MOMENTS, passed as passedAt, viewerTime } from "../lib";
import { coinPage, useWall, type Note } from "../wall";
import { Robot } from "./Enter";

const PLACES = [...CITIES].sort((a, b) => a.name.localeCompare(b.name));
export function Stream({ fund, t }: { fund: Fund | null; t: number }) {
  const wall = useWall(), [name, setName] = useState(""), [body, setBody] = useState(""), [city, setCity] = useState(""), [token, setToken] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState(""), [sent, setSent] = useState<Note | null>(null);
  const onToken = useCallback((x: string) => setToken(x), []), n = passedAt(t);
  const send = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setError("");
    try { setSent(await api<Note>("message", { name, body, city, turnstile: token })); setBody(""); setToken(""); } catch (x) { setError((x as Error).message); }
    setBusy(false);
  };
  const list = wall?.messages.slice(0, 7) ?? [], m = sent ? MOMENTS[sent.moment] : null;
  return (
    <section id="messages" className="stream">
      <div className="panel wide two">
        <div>
          <h2>Put your message on the stream</h2>
          <p className="lede">Every midnight goes out in one long show. Send a wish and it goes on screen, then into the archive with your city's celebration.</p>
          {wall && !wall.on ? <p className="note">Messages are closed right now.</p> : (
            <form className="say" onSubmit={send}>
              <label><span>Name</span><input id="say-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={24} required autoComplete="nickname" /></label>
              <label><span>Celebrating in</span><select id="say-city" value={city} onChange={(e) => setCity(e.target.value)} required><option value="" disabled>Nearest city</option>{PLACES.map((c) => <option key={c.name}>{c.name}</option>)}</select></label>
              <label className="full"><span>Message <small>{100 - [...body].length} left</small></span><textarea id="say-body" value={body} onChange={(e) => setBody(e.target.value)} maxLength={100} rows={2} required /></label>
              {fund?.turnstileSiteKey && <Robot key={sent?.id ?? 0} siteKey={fund.turnstileSiteKey} onToken={onToken} />}
              <button className="go" disabled={busy || (Boolean(fund?.turnstileSiteKey) && !token)}>{busy ? "Sending" : "Send message"}</button>
            </form>
          )}
          {error && <p className="warn" role="alert">{error}</p>}
          {sent && m && <p className="in" role="status">Sent. It can appear in about a minute{sent.moment >= n ? <>, and again when 2027 reaches {m.lead} ({viewerTime(m.at * 1000)} your time)</> : null}.</p>}
          <p className="fine">Public and permanent. Links, coins and promotions are filtered out, and we can remove any message.</p>
        </div>
        <div className="heard">
          {list.length > 0 ? <ul>{list.map((x) => <li key={x.id}><p>{x.body}</p><span>{x.name}, {x.city}</span></li>)}</ul> : <p className="lede">No messages yet. Yours would be the first one on air.</p>}
          <p className="ways">{fund?.mint && <a href={coinPage(fund.mint)} target="_blank" rel="noreferrer">Watch on Pump.fun</a>}<a href="/live">Watch the broadcast page</a><a href="/archive">Celebration archive</a></p>
        </div>
      </div>
    </section>
  );
}
