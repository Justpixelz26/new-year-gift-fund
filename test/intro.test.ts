import { expect, it, vi } from "vitest";
vi.mock("../src/type.js", () => ({}));
import midnights from "../src/data/midnights.json";
import { INTRO, SLIDES, introAt, slideAt } from "../src/ui/Intro";
it("opens the stream, then repeats away from every midnight", () => {
  const t0 = Date.UTC(2026, 11, 31, 8, 31, 20);
  expect(introAt(t0, t0)).toBe(0); expect(introAt(t0 + INTRO, t0)).toBeNull(); expect(introAt(Date.UTC(2026, 11, 31, 8, 40, 3), t0)).toBe(3000);
  expect(slideAt(0)).toBe(0); expect(slideAt(SLIDES[0])).toBe(1); expect(slideAt(INTRO - 1)).toBe(4);
  for (const m of midnights.moments) for (let s = -180; s <= 480; s += 5) expect(introAt(m.at * 1000 + s * 1000, 0)).toBeNull();
});
