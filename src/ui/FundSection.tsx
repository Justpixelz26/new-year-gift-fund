import { sol, usd } from "../../shared/config";
import type { Fund, FundTx } from "../api";
import { short, solscan } from "../lib";
import { Copy } from "./bits";

const KIND: Record<FundTx["type"], string> = { creator_fee: "Creator fees in", gift: "Gift paid", network: "Network cost", deposit: "Deposit", other: "Other transfer" };
const when = (t: string | null) => (t ? new Date(t).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "");

/** The gift tiers as the staircase they are, with the fund's real position on it. */
function Stairs({ tiers, have }: { tiers: { from: string; gift: string }[]; have: bigint | null }) {
  const at = have === null ? -1 : tiers.reduce((n, t, i) => (have >= BigInt(t.from) ? i : n), -1);
  return (
    <ol className="stairs" aria-label="Gift size by available balance">
      {tiers.map((t, i) => (
        <li key={t.from} className={i === at ? "at" : i < at ? "under" : ""} style={{ ["--h" as string]: `${[38, 50, 63, 80, 100][i] ?? 100}%` }}>
          <span className="step"><strong>{sol(t.gift)}</strong><small>SOL gift</small></span>
          <span className="need">{sol(t.from)}{i === tiers.length - 1 ? "+" : ""} SOL</span>
          {i === at && <span className="sr">Current size</span>}
        </li>
      ))}
    </ol>
  );
}

/** Sizes set in advance for the first gifts. */
function Plan({ sizes, given }: { sizes: string[]; given: number }) {
  const max = Math.max(...sizes.map(Number));
  return (
    <ol className="stairs" aria-label="Sizes of the next gifts">
      {sizes.slice(0, 5).map((g, i) => (
        <li key={i} className={i === 0 ? "at" : ""} style={{ ["--h" as string]: `${Math.round(38 + 62 * (Number(g) / max))}%` }}>
          <span className="step"><strong>{sol(g)}</strong><small>SOL gift</small></span>
          <span className="need">Gift {given + i + 1}</span>
          {i === 0 && <span className="sr">Next gift</span>}
        </li>
      ))}
    </ol>
  );
}

export function FundSection({ fund, down }: { fund: Fund | null; down: boolean }) {
  const s = fund?.treasuryState ?? null, tiers = fund?.tiers ?? [["100000000", "100000000"], ["1000000000", "250000000"], ["3000000000", "500000000"], ["5000000000", "1000000000"], ["10000000000", "2000000000"]].map(([from, gift]) => ({ from, gift }));
  const have = s ? BigInt(s.spendable) : null, first = BigInt(tiers[0].from), short_ = have !== null && have < first ? first - have : null;
  const above = have === null ? undefined : tiers.find((t) => BigInt(t.from) > have);
  const money = (v: string | null) => (v === null ? "Unknown right now" : `${sol(v, 4)} SOL`);
  return (
    <section id="fund" className="fund">
      <div className="panel wide">
        <div className="open">
          <h2>{s ? <>{sol(s.spendable, 3)} SOL ready to give</> : "Every trade fills the gift fund"}</h2>
          <p className="lede">
            {s ? <>{s.usdMicros && <>About {usd(s.spendable, s.usdMicros)}. </>}{short_ !== null ? <>The next gift opens after {sol(short_, 4)} more SOL.</> : <>The next gift is {sol(s.nextGift!)} SOL.{fund?.plan?.length ? <> The sizes of the next {fund.plan.length === 1 ? "gift is" : `${fund.plan.length} gifts are`} set in advance. After that, they follow the balance.</> : above && <> It grows to {sol(above.gift)} SOL at {sol(above.from)} SOL.</>}</>}</>
              : <>Pump.fun pays the coin's creator a small fee on each trade. Here, all of it will go to one public wallet that only gives it away.</>}
          </p>
          {down && <p className="warn">Live figures aren't loading. Trying again shortly.</p>}
          {!down && s?.stale && <p className="warn">These figures are from {when(s.takenAt)}. Fresh ones are late.</p>}
          {fund && !s && !down && <p className="note">The wallet and live figures appear here when the coin launches.</p>}
        </div>
        {fund?.plan?.length ? <Plan sizes={fund.plan} given={fund.given ?? 0} /> : <Stairs tiers={tiers} have={have} />}
        {short_ !== null && have !== null && <div className="toward"><progress max={1000} value={Number((have * 1000n) / first)} aria-label="Progress to the next gift" /><span>{Number((have * 100n) / first)}% of the way to a gift</span></div>}

        {s && fund && (
          <>
            <dl className="books">
              <div><dt>In the wallet</dt><dd>{money(s.confirmed)}</dd></div>
              <div><dt>Set aside for announced gifts</dt><dd>{money(s.reserved)}</dd></div>
              <div><dt>Kept for network costs</dt><dd>{money(fund.feeReserve)}</dd></div>
              <div><dt>Fees not collected yet</dt><dd>{money(s.pending)}</dd></div>
              <div><dt>Creator fees so far</dt><dd>{money(fund.totals.fees)}</dd></div>
              <div><dt>Given away</dt><dd>{money(fund.totals.distributed)} in {fund.totals.completed} {fund.totals.completed === 1 ? "gift" : "gifts"}</dd></div>
              <div><dt>Network costs so far</dt><dd>{sol(fund.totals.network, 6)} SOL</dd></div>
              {s.holders !== null && <div><dt>Coin holders</dt><dd>{s.holders.toLocaleString("en-US")}</dd></div>}
            </dl>
            <div className="wallet"><Copy text={fund.treasury!} label="Gift fund wallet" /><a href={solscan("account", fund.treasury!)} target="_blank" rel="noreferrer">See it on Solscan</a></div>
            {fund.feeRoute && !fund.feeRoute.ok && <p className="warn">{fund.feeRoute.reason}. No gifts open until this is fixed.</p>}
            {fund.transactions.length > 0 && (
              <div className="moves"><h3>Latest transactions</h3><ul>{fund.transactions.map((x) => (
                <li key={x.signature}><span>{KIND[x.type]}</span><span className="amt">{x.direction === "in" ? "+" : x.direction === "out" ? "−" : ""}{sol(x.direction === "none" ? x.fee_lamports : x.lamports, 6)} SOL</span><span className="soft">{when(x.block_time)}</span><a href={solscan("tx", x.signature)} target="_blank" rel="noreferrer">{short(x.signature)}</a></li>
              ))}</ul></div>
            )}
          </>
        )}
      </div>
    </section>
  );
}
