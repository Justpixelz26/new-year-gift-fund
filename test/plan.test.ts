import { expect, it } from "vitest";
import { SOL, giftFor, tiersFor, DEFAULT_TIERS } from "../shared/config.js";
import midnights from "../src/data/midnights.json";
import { world } from "./fake.js";
const P = [SOL / 2n, SOL / 2n, SOL, SOL, 2n * SOL], g = (n: number, have: number) => giftFor(BigInt(Math.round(have * 1e9)), tiersFor(n, P, DEFAULT_TIERS));
it("follows the planned sizes, steps down when the fund is short, then goes back to the balance", () => {
  expect([0, 1, 2, 3, 4].map((n) => g(n, 10.25))).toEqual(P); expect(g(5, 7)).toBe(SOL); expect(g(5, 10)).toBe(2n * SOL);
  expect(g(0, 0.49)).toBe(SOL / 10n); expect(g(2, 0.9)).toBe(SOL / 10n); expect(g(4, 1.5)).toBe(SOL / 4n); expect(g(0, 0.05)).toBeNull();
});
it("opens and pays them in that order from the first midnight", async () => {
  const w = await world(); w.clock.t = midnights.moments[0].at * 1000 - 45 * 60_000; await w.set("plan", P.map(String)); w.chain.bal = 10n * SOL + SOL / 4n;
  await w.run(1); expect(BigInt((await w.drawings())[0].gift_lamports)).toBe(SOL / 2n);
  await w.db.q("insert into nygf.signups(wallet,registered_at,consent) values ($1,$2,'{}')", [w.wallets[0], new Date(w.clock.t).toISOString()]);
  await w.run(4 * 60); const d = await w.drawings(); expect(d.slice(0, 5).map((x) => BigInt(x.gift_lamports))).toEqual(P); expect(d[0].status).toBe("paid");
});
it("stops new gifts for good below the minimum market cap, but pays the ones already announced", async () => {
  const w = await world(); w.clock.t = midnights.moments[0].at * 1000 - 45 * 60_000; w.chain.bal = 10n * SOL; await w.set("stopBelowUsd", 6000); await w.set("tiers", [{ from: "500000000", gift: "500000000" }]);
  await w.db.q("insert into nygf.signups(wallet,registered_at,consent) values ($1,$2,'{}')", [w.wallets[0], new Date(w.clock.t - 60_000).toISOString()]);
  await w.run(3); const had = (await w.drawings()).length; expect(had).toBe(2);
  w.chain.cap = 39n * SOL; await w.run(1); w.chain.cap = 1000n * SOL; await w.run(2); expect((await w.engine.current()).stopped).toBe(false); // $5,850 for one minute only
  w.chain.cap = null; await w.run(3); expect((await w.engine.current()).stopped).toBe(false);
  w.chain.cap = 39n * SOL; await w.run(2); expect((await w.engine.current()).stopped).toBe(true);
  w.chain.cap = 9000n * SOL; await w.run(180); const d = await w.drawings(); expect(d.every((x) => x.status === "paid" && BigInt(x.gift_lamports) === SOL / 2n)).toBe(true); expect(d).toHaveLength(had);
});
