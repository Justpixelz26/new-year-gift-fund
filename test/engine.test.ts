import { expect, it, describe } from "vitest";
import midnights from "../src/data/midnights.json";
import { verifyDrawing } from "../shared/draw.js";
import { SOL, TREASURY, world } from "./fake.js";

const FEES = 21_000_000n; // reserve + rent
const settled = async (w: Awaited<ReturnType<typeof world>>, balance = SOL / 5n) => {
  w.chain.bal = balance; await w.run(1);
  const [d] = await w.drawings();
  for (const x of w.wallets) await w.enter(Number(d.id), x);
  return Number(d.id);
};
const winner = async (w: any) => (await w.drawings())[0].winner_wallet as string;

describe("a normal gift", () => {
  it("opens, draws, pays once and can be re-checked from its published data", async () => {
    const w = await world(); await settled(w); await w.run(80);
    const [d] = await w.drawings();
    expect(d.status).toBe("paid"); expect(w.chain.paidTo(d.winner_wallet)).toBe(SOL / 10n);
    expect(+new Date(d.committed_at)).toBeLessThan(+new Date(d.selects_at));
    const c = verifyDrawing({ id: Number(d.id), drandRound: Number(d.drand_round), entries: d.entry_list, commitment: d.commitment, drandSignature: d.drand_signature, winnerIndex: d.winner_index, winner: d.winner_wallet });
    expect(c.every((x) => x.ok)).toBe(true);
    expect(verifyDrawing({ id: Number(d.id), drandRound: Number(d.drand_round), entries: d.entry_list.slice(1), commitment: d.commitment, drandSignature: d.drand_signature, winnerIndex: d.winner_index, winner: d.winner_wallet })[0].ok).toBe(false);
  });
  it("never opens below 0.1 SOL available", async () => { const w = await world(); w.chain.bal = SOL / 10n + FEES - 200_000n; await w.run(3); expect(await w.drawings()).toHaveLength(0); });
  it("keeps the announced amount when the balance changes", async () => {
    const w = await world(); await settled(w); w.chain.bal = 20n * SOL; await w.run(80);
    expect((await w.drawings())[0].gift_lamports).toBe(SOL / 10n);
    expect((await w.drawings())[1].gift_lamports).toBe(2n * SOL);
  });
  it("drops wallets that sold before entry closed, and voids an empty drawing", async () => {
    const w = await world(); await w.set("entryPolicy", "holders"); await settled(w); const [keep, ...sold] = w.wallets; sold.forEach((x) => w.chain.held.set(x, 0n)); await w.run(70);
    expect((await w.drawings())[0].entry_list).toEqual([keep]);
    const e = await world(); e.chain.bal = SOL; await e.run(70);
    const [d] = await e.drawings(); expect(d.status).toBe("void"); expect(d.reserved_lamports).toBe(0n);
  });
});

describe("midnights", () => {
  const at = midnights.moments[2].at * 1000;
  it("reserves separate money for overlapping midnights and skips what it can't fund", async () => {
    // Kiritimati 10:00, Chatham 10:15, Auckland 11:00
    const w = await world(midnights.moments[0].at * 1000 - 60 * 60_000); w.chain.bal = FEES + SOL / 10n + SOL / 20n; await w.run(30);
    expect((await w.drawings()).map((d) => d.event_key)).toEqual(["midnight:0"]);
    w.chain.bal += SOL / 10n; await w.run(5);
    const rows = await w.drawings(); expect(rows.map((d) => d.event_key)).toEqual(["midnight:0", "midnight:1"]);
    expect(await w.engine.reserved()).toBe(SOL / 5n);
  });
  it("makes one drawing per shared midnight, selected at midnight", async () => {
    const w = await world(at - 50 * 60_000); w.chain.bal = SOL / 2n; await w.run(20);
    const rows = (await w.drawings()).filter((d) => d.moment_id === 2);
    expect(rows).toHaveLength(1); expect(+new Date(rows[0].selects_at)).toBe(at);
  });
  it("never opens one for a midnight that has passed", async () => {
    const w = await world(at + 60_000); w.chain.bal = SOL; await w.run(2);
    expect((await w.drawings()).every((d) => d.moment_id === null || d.moment_id > 2)).toBe(true);
  });
});

describe("when things break", () => {
  it("waits for randomness, then finishes", async () => {
    const w = await world(); await settled(w); w.feed.down = true; await w.run(75);
    expect((await w.drawings())[0].status).toBe("committed"); w.feed.down = false; await w.run(3); expect((await w.drawings())[0].status).toBe("paid");
  });
  it("refuses forged randomness", async () => { const w = await world(); await settled(w); w.feed.forged = true; await w.run(75); const [d] = await w.drawings(); expect(d.status).toBe("committed"); expect(d.winner_wallet).toBeNull(); });
  it("voids the drawing if the list couldn't be published before the randomness", async () => {
    const w = await world(); await settled(w); await w.run(55); w.clock.t += 20 * 60_000; await w.run(1);
    const [d] = await w.drawings(); expect(d.status).toBe("void"); expect(d.void_reason).toMatch(/in time/);
  });
  it("an unclear payment is never replaced while it could still land", async () => {
    const w = await world(); await settled(w); await w.run(60); w.chain.mode = "drop"; w.chain.height -= 0;
    while ((await w.drawings())[0].status !== "paying") await w.run(1);
    const h = w.chain.height; for (let i = 0; i < 4; i++) { w.clock.t += 60_000; w.chain.height = h; await w.engine.tick(); }
    expect(await w.db.q("select * from nygf.payouts")).toHaveLength(1);
    w.chain.mode = "land"; w.clock.t += 60_000; await w.engine.tick(); w.clock.t += 60_000; await w.engine.tick();
    expect((await w.drawings())[0].status).toBe("paid"); expect(w.chain.paidTo(await winner(w))).toBe(SOL / 10n);
  });
  it("retries only after the first payment is provably dead", async () => {
    const w = await world(); await settled(w); await w.run(60); w.chain.mode = "drop"; await w.run(12); w.chain.mode = "land"; await w.run(4);
    const p = await w.db.q("select status from nygf.payouts where drawing_id=1 order by attempt");
    expect(p.length).toBeGreaterThan(1); expect(p.slice(0, -1).every((x) => x.status === "expired")).toBe(true);
    expect(w.chain.paidTo(await winner(w))).toBe(SOL / 10n);
  });
  it("finds a payment on-chain that its own records missed", async () => {
    const w = await world(); await settled(w); await w.run(60); w.chain.mode = "drop";
    while ((await w.drawings())[0].status !== "paying") await w.run(1);
    const first = [...w.chain.txs.values()].find((t) => t.to)!; await w.db.q("update nygf.payouts set status='expired'");
    first.status = "finalized"; first.slot = w.chain.slot; w.chain.mode = "land"; await w.run(3);
    expect((await w.drawings())[0].status).toBe("paid"); expect(w.chain.paidTo(await winner(w))).toBe(SOL / 10n);
  });
  it("tries again after a payment that failed on-chain", async () => {
    const w = await world(); await settled(w); await w.run(60); w.chain.mode = "fail";
    while ((await w.drawings())[0].status !== "paying") await w.run(1);
    w.chain.mode = "land"; await w.run(4); expect(w.chain.paidTo(await winner(w))).toBe(SOL / 10n);
  });
  it("survives a failed broadcast", async () => { const w = await world(); await settled(w); await w.run(62); w.chain.mode = "throw"; await w.run(5); w.chain.mode = "land"; await w.run(5); expect(w.chain.paidTo(await winner(w))).toBe(SOL / 10n); });
  it("won't pay if the network fee isn't covered", async () => {
    const w = await world(); await settled(w); w.chain.bal = SOL / 10n; await w.run(75);
    expect((await w.drawings())[0].status).toBe("drawn"); expect((await w.jobErrors()).some((x) => /can't cover/.test(x.error))).toBe(true);
    w.chain.bal = SOL / 5n; await w.run(3); expect((await w.drawings())[0].status).toBe("paid");
  });
  it("pays once when many workers run at the same moment and after restarts", async () => {
    const w = await world(); await settled(w); await w.run(60);
    for (let i = 0; i < 12; i++) { w.clock.t += 60_000; const [d] = await w.drawings(); const s = await (await import("../server/settings.js")).loadSettings(w.db); await Promise.allSettled([w.engine.tick(), w.engine.tick(), w.engine.advance(s), w.engine.advance(s), w.engine.open(s), w.engine.open(s)]); void d; }
    expect(w.chain.paidTo(await winner(w))).toBe(SOL / 10n);
    expect(new Set((await w.drawings()).map((d) => d.event_key)).size).toBe((await w.drawings()).length);
  });
  it("does nothing new while the RPC is down", async () => { const w = await world(); w.chain.bal = SOL; w.chain.rpcDown = true; await w.run(6); expect(await w.drawings()).toHaveLength(0); expect((await w.db.q("select * from nygf.snapshots"))).toHaveLength(0); });
  it("won't reuse a balance read from before the last payout", async () => {
    const w = await world(); await settled(w); await w.run(75);
    const r = await w.db.q("select nygf.open_drawing('x',null,99000000000,1,0,'[{\"from\":\"1\",\"gift\":\"1\"}]',now(),now()+interval '1 h',now()+interval '2 h','c',1,'holders','r') as id");
    expect(r[0].id).toBeNull();
  });
});

describe("locks", () => {
  it.each([["counselApproved", false], ["sponsorName", null], ["paused", true]])("nothing opens with %s = %s", async (k, v) => { const w = await world(); await w.set(k as string, v); w.chain.bal = SOL; await w.run(3); expect(await w.drawings()).toHaveLength(0); });
  it("pausing holds payouts but still finishes the draw", async () => {
    const w = await world(); await settled(w); await w.run(5); await w.set("paused", true); await w.run(75);
    expect((await w.drawings())[0].status).toBe("drawn"); await w.set("paused", false); await w.run(3); expect((await w.drawings())[0].status).toBe("paid");
  });
  it("the database itself refuses rerolls and edits", async () => {
    const w = await world(); const id = await settled(w); await expect(w.db.q("update nygf.drawings set gift_lamports=1 where id=$1", [id])).rejects.toThrow(/announced/);
    await w.run(61);
    await expect(w.db.q("update nygf.drawings set entry_list='{x}' where id=$1", [id])).rejects.toThrow(/committed/);
    await expect(w.enter(id, "late")).rejects.toThrow(/closed/);
    await w.run(10);
    await expect(w.db.q("update nygf.drawings set winner_wallet='me' where id=$1", [id])).rejects.toThrow(/drawn/);
    await expect(w.db.q("delete from nygf.drawings where id=$1", [id])).rejects.toThrow(/permanent/);
  });
  it("open entry counts people who own none of the coin, and needs the robot check", async () => {
    const w = await world(); w.chain.bal = SOL / 5n; await w.run(1); const [d] = await w.drawings(); expect(d.entry_policy).toBe("open");
    for (const x of w.wallets) await w.enter(Number(d.id), x, 0n); await w.run(80); expect((await w.drawings())[0].entry_count).toBe(5); expect((await w.drawings())[0].status).toBe("paid");
    const n = await world(); n.engine.e.robotCheck = false; n.chain.bal = SOL; await n.run(3); expect(await n.drawings()).toHaveLength(0);
  });
  it("won't open when creator fees don't go to the gift fund", async () => { const w = await world(); w.chain.route = { ...w.chain.route, ok: false, reason: "elsewhere" }; w.chain.bal = SOL; await w.run(3); expect(await w.drawings()).toHaveLength(0); });
});

it("collects fees and its books match the balance", async () => {
  const w = await world(); w.chain.pending = SOL; w.chain.bal = SOL / 20n; const start = w.chain.bal; await w.run(6);
  const [d] = await w.drawings(); for (const x of w.wallets) await w.enter(Number(d.id), x); await w.run(80);
  const t = await w.db.q("select type, sum(lamports)::text as n, sum(fee_lamports)::text as f from nygf.treasury_tx group by type");
  const get = (k: string) => BigInt(t.find((x) => x.type === k)?.n ?? 0); const fees = t.reduce((n, x) => n + BigInt(x.f), 0n);
  expect(get("creator_fee")).toBe(SOL); expect(start + get("creator_fee") - get("gift") - fees).toBe(w.chain.bal); void TREASURY;
});

it("writes each midnight into the archive once, three minutes after it happens", async () => {
  const w = await world(Date.UTC(2026, 11, 31, 10, 1)); // one minute after Kiritimati
  expect(await w.engine.archive()).toBe(0);
  w.clock.t += 2.5 * 60_000; expect(await w.engine.archive()).toBe(1); expect(await w.engine.archive()).toBe(0);
  expect(await w.db.q("select moment_id from nygf.celebrations")).toHaveLength(1);
});

it("keeps a coin address private until the coin exists, then uses it by itself", async () => {
  const w = await world(Date.UTC(2026, 11, 31, 3, 0));
  w.chain.launched = false; await w.db.q("delete from nygf.config where key='mint_seen'");
  await w.engine.tick(); expect((await w.engine.current()).mint).toBeNull();
  w.chain.launched = true; w.clock.t += 60_000; await w.engine.tick(); expect((await w.engine.current()).mint).toBeTruthy();
});

describe("posts to X", () => {
  it("signs requests the way X documents", async () => {
    const { oauthHeader } = await import("../server/x.js");
    // The worked example from X's own documentation.
    const h = oauthHeader("POST", "https://api.twitter.com/1.1/statuses/update.json", { key: "xvz1evFS4wEEPTGEFPHBog", secret: "kAcSOqF21Fu85e7zjz7ZN2U4ZRhfV3WpwPAoE3Z7kBw", token: "370773112-GmHxMAgYyLbNEtIKZeRNFsMKPR9EyMZeS9weJAEb", tokenSecret: "LswwdoUaIvS8ltyTt5jkRh4J50vUPVVHtR2YPi5kE" }, "kYjzVBB8Y0ZFabxSWbWovY3uYSQ2pTgmZeNu2VS4cg", 1318622958, { status: "Hello Ladies + Gentlemen, a signed OAuth request!", include_entities: "true" });
    expect(h).toContain('oauth_signature="hCtSmYh%2BiHYCEqBWrE7C7hYmtUk%3D"');
  });
  it("fits, and has no link", async () => {
    const { winnerPost } = await import("../server/x.js");
    const t = winnerPost({ sol: "0.25", winner: "7e8ndhMzZDM12rBt8y3sb5QXNDYP8gUFfN4AM5WckD2N", entries: 123456, place: "Marquesas Islands" });
    expect(t.length).toBeLessThanOrEqual(280); expect(t).not.toMatch(/https?:|\w\.(com|fun|live|app)\b/);
  });
  it("announces a paid gift once, and doesn't retry when X never answered", async () => {
    const w = await world(Date.UTC(2026, 11, 31, 10, 5)); const sent: string[] = [];
    await w.db.q("insert into nygf.drawings(event_key,moment_id,gift_lamports,reserved_lamports,opens_at,closes_at,selects_at,drand_chain,drand_round,entry_policy,rules_version,status,entry_count,winner_wallet,paid_at) select 'x-test',0,100000000,0,$1::timestamptz - interval '1 hour',$1::timestamptz - interval '5 minutes',$1::timestamptz - interval '1 minute','c',1,'open','v','paid',3,'7e8ndhMzZDM12rBt8y3sb5QXNDYP8gUFfN4AM5WckD2N',$1::timestamptz", [new Date(w.clock.t - 60_000).toISOString()]);
    w.engine.e.postToX = async (t) => { sent.push(t); throw new Error("timed out"); };
    await w.engine.announce(); await w.engine.announce(); expect(sent).toHaveLength(1); expect(sent[0]).toContain("0.1 SOL"); expect(sent[0]).toContain("Kiritimati");
  });
});
