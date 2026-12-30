import { useEffect, useRef, useState } from "react";
import { sol } from "../../shared/config";
import type { Check } from "../../shared/draw";
import { api, type Drawing, type FullDrawing, type Fund } from "../api";
import { MOMENTS, short, solscan } from "../lib";

const day = (t: string) => new Date(t).toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" });
export function Results({ fund }: { fund: Fund | null }) {
  const [open, setOpen] = useState<number | null>(null), [older, setOlder] = useState<Drawing[]>([]), [end, setEnd] = useState(false);
  const list = [...(fund?.history ?? []), ...older.filter((o) => !fund?.history.some((h) => h.id === o.id))];
  const more = async () => { const r = await api<Drawing[]>(`history?before=${list.at(-1)!.id}`).catch(() => []); setOlder([...older, ...r]); setEnd(r.length < 30); };
  return (
    <section id="results" className="results">
      <div className="panel wide">
        <h2>{list.length ? "Every gift so far" : "No gifts yet"}</h2>
        <p className="lede">{list.length ? "Check any of them yourself. The draw re-runs in your browser from public data." : "Each finished gift will be listed here with its payment on Solana and a button to re-run the draw yourself."}</p>
        {list.length > 0 && <ul className="gifts">{list.map((d) => (
          <li key={d.id}>
            <span className="n">Gift {d.id}</span><strong>{d.status === "void" ? "Not drawn" : `${sol(d.gift)} SOL`}</strong>
            <span>{d.status === "void" ? d.voidReason : <a href={solscan("account", d.winner!)} target="_blank" rel="noreferrer">{short(d.winner!)}</a>}</span>
            <span className="soft">{day(d.paidAt ?? d.selectsAt)}{d.moment !== null && `, ${MOMENTS[d.moment].lead}`}</span>
            <span className="links">{d.payout && <a href={solscan("tx", d.payout)} target="_blank" rel="noreferrer">Payment</a>}{d.status !== "void" && <button onClick={() => setOpen(d.id)}>Verify drawing</button>}</span>
          </li>))}</ul>}
        {list.length >= 12 && !end && <button className="more" onClick={more}>Show older gifts</button>}
      </div>
      {open !== null && <Verify id={open} close={() => setOpen(null)} />}
    </section>
  );
}

function Verify({ id, close }: { id: number; close(): void }) {
  const ref = useRef<HTMLDialogElement>(null), [d, setD] = useState<FullDrawing | null>(null), [checks, setChecks] = useState<Check[] | null>(null), [error, setError] = useState("");
  useEffect(() => {
    ref.current?.showModal();
    (async () => {
      const x = await api<FullDrawing>(`drawing?id=${id}`); setD(x);
      const { verifyDrawing } = await import("../../shared/draw");
      const r = verifyDrawing({ id: x.id, drandRound: x.round, entries: x.entryList!, commitment: x.commitment!, drandSignature: x.drand.signature!, winnerIndex: x.winnerIndex!, winner: x.winner! });
      r.splice(1, 0, { label: "The fingerprint was published before the randomness existed", ok: +new Date(x.committedAt!) < +new Date(x.selectsAt), detail: `${new Date(x.committedAt!).toUTCString()}, then ${new Date(x.selectsAt).toUTCString()}` });
      setChecks(r);
    })().catch((e) => setError((e as Error).message));
  }, [id]);
  const good = checks?.every((c) => c.ok);
  return (
    <dialog ref={ref} onClose={close} onClick={(e) => e.target === ref.current && ref.current.close()}>
      <div className="proof">
        <button className="x" onClick={() => ref.current?.close()} aria-label="Close">×</button>
        <h2>Gift {id}</h2>
        {error ? <p className="warn">{error}</p> : !checks || !d ? <p>Re-running the draw</p> : (
          <>
            <p className="lede">{good ? "This draw checks out. Your browser just repeated it and got the same winner." : "Something doesn't match. Details are below."}</p>
            <ul className="checks">{checks.map((c) => <li key={c.label} className={c.ok ? "ok" : "bad"}><strong>{c.label}</strong><code>{c.detail}</code></li>)}</ul>
            <dl><div><dt>Gift</dt><dd>{sol(d.gift)} SOL</dd></div><div><dt>Eligible entries</dt><dd>{d.entries}</dd></div><div><dt>Randomness</dt><dd>drand {d.drand.name}, round {d.round}</dd></div><div><dt>Formula</dt><dd>{d.algorithm}</dd></div>
              {d.payout && <div><dt>Payment</dt><dd><a href={solscan("tx", d.payout)} target="_blank" rel="noreferrer">{d.payout}</a></dd></div>}{d.memo && <div><dt>Fingerprint on Solana</dt><dd><a href={solscan("tx", d.memo)} target="_blank" rel="noreferrer">{d.memo}</a></dd></div>}</dl>
            <details><summary>All {d.entryList!.length} entries, in order</summary><ol className="all">{d.entryList!.map((w) => <li key={w} className={w === d.winner ? "win" : ""}><code>{w}</code></li>)}</ol></details>
          </>
        )}
      </div>
    </dialog>
  );
}
