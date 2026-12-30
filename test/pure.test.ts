import { describe, expect, it } from "vitest";
import { giftFor, sol, usd } from "../shared/config.js";
import { canonicalList, commitmentOf, roundAt, selectIndex, timeOfRound, verifyBeacon } from "../shared/draw.js";
import data from "../src/data/midnights.json";
import { micros } from "../server/feeds.js";

const L = (s: string) => { const [a, b = ""] = s.split("."); return BigInt(a) * 1_000_000_000n + BigInt(b.padEnd(9, "0")); };
describe("gift tiers", () => {
  it.each([["0", null], ["0.099999999", null], ["0.1", "0.1"], ["0.999999999", "0.1"], ["1", "0.25"], ["2.999999999", "0.25"], ["3", "0.5"], ["4.999999999", "0.5"], ["5", "1"], ["9.999999999", "1"], ["10", "2"], ["5000", "2"]])("%s SOL available gives %s", (have, gift) => {
    expect(giftFor(L(have))).toBe(gift === null ? null : L(gift));
  });
});
it("prints money exactly", () => {
  expect(sol(100_000_001n)).toBe("0.100000001"); expect(sol(2_000_000_000n)).toBe("2"); expect(sol(0n)).toBe("0");
  expect(usd(250_000_000n, 150_123_456n)).toBe("$37.53"); expect(micros("150.1234567")).toBe(150_123_456n);
});
describe("randomness", () => {
  const real = "b44679b9a59af2ec876b1a6b1ad52ea9b1615fc3982b19576350f93447cb1125e342b73a8dd2bacbe47e4b6b63ed5e39";
  it("accepts a genuine drand round", () => expect(verifyBeacon(1000, real)).toBe("fe290beca10872ef2fb164d2aa4442de4566183ec51c56ff3cd603d930e54fdd"));
  it("rejects the wrong round, a changed signature and rubbish", () => {
    expect(() => verifyBeacon(1001, real)).toThrow(); expect(() => verifyBeacon(1000, "a" + real.slice(1))).toThrow(); expect(() => verifyBeacon(1000, "00")).toThrow();
  });
  it("round times line up", () => { const r = roundAt(1798711200); expect(timeOfRound(r)).toBeGreaterThanOrEqual(1798711200); expect(timeOfRound(r - 1)).toBeLessThan(1798711200); });
});
describe("selection", () => {
  it("ignores order and duplicates", () => expect(commitmentOf(1, canonicalList(["b", "a", "b"]))).toBe(commitmentOf(1, canonicalList(["a", "b"]))));
  it("is even across entries", () => {
    const n = 7, hits = Array(n).fill(0);
    for (let i = 0; i < 7000; i++) hits[selectIndex(i, "c", "ab".repeat(32), n)]++;
    const chi = hits.reduce((s, h) => s + (h - 1000) ** 2 / 1000, 0);
    expect(chi).toBeLessThan(22.5); // 0.1% critical value, 6 degrees of freedom
  });
});
describe("midnights", () => {
  const at = (lead: string) => new Date(data.moments.find((m) => m.lead === lead)!.at * 1000).toISOString();
  it("covers every zone once, in order", () => {
    expect(data.moments.flatMap((m) => m.zones).sort((a, b) => a - b)).toEqual(data.zones.map((_, i) => i));
    expect(data.moments.every((m, i) => !i || m.at > data.moments[i - 1].at)).toBe(true);
  });
  it("gets the date line, fractions and daylight time right", () => {
    expect(at("Kiritimati")).toBe("2026-12-31T10:00:00.000Z"); expect(at("Chatham Islands")).toBe("2026-12-31T10:15:00.000Z");
    expect(at("Adelaide")).toBe("2026-12-31T13:30:00.000Z"); expect(at("Eucla")).toBe("2026-12-31T15:15:00.000Z"); expect(at("Kathmandu")).toBe("2026-12-31T18:15:00.000Z");
    expect(at("Mumbai")).toBe("2026-12-31T18:30:00.000Z"); expect(at("St. John's")).toBe("2027-01-01T03:30:00.000Z"); expect(at("Marquesas Islands")).toBe("2027-01-01T09:30:00.000Z");
    expect(at("Pago Pago")).toBe("2027-01-01T11:00:00.000Z"); expect(at("Sydney")).toBe("2026-12-31T13:00:00.000Z");
  });
  it("groups cities that share a midnight", () => expect(new Set(data.cities.filter((c) => ["Paris", "Berlin", "Lagos"].includes(c.name)).map((c) => c.moment)).size).toBe(1));
});
