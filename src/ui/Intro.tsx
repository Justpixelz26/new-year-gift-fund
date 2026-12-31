/** The stream's opening: what this is, where the SOL comes from, how to enter, then the countdown.
 *  It plays when the page opens and again every quarter hour, because most viewers arrive after the start. */
import { useEffect, useRef } from "react";
import { SITE } from "../../shared/config";
import "../type.js";

declare const TYPE: { line(x: CanvasRenderingContext2D, t: string, X: number, Y: number, h: number, color?: string): void; width(t: string, h: number): number; C: string };
export const SLIDES = [9_000, 9_000, 11_000, 9_000, 6_000], INTRO = SLIDES.reduce((a, b) => a + b, 0);
const QUARTER = 15 * 60_000, AFTER = 10 * 60_000;
/** Milliseconds into the intro, or null. Repeats start at 10, 25, 40 and 55 past, clear of every midnight and draw. */
export function introAt(t: number, opened: number): number | null {
  const first = t - opened, again = ((t - AFTER) % QUARTER + QUARTER) % QUARTER;
  return first >= 0 && first < INTRO ? first : again < INTRO ? again : null;
}
export function slideAt(ms: number) { let i = 0; while (i < SLIDES.length - 1 && ms >= SLIDES[i]) ms -= SLIDES[i++]; return i; }

/** A line in the logo's own lettering. h is its height in the page's units. */
function Letters({ text, h, blue }: { text: string; h: number; blue?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null), H = 200, w = TYPE.width(text, H);
  useEffect(() => { const c = ref.current!; c.width = Math.ceil(w) + 8; c.height = H + 8; TYPE.line(c.getContext("2d")!, text, 4, 4, H, blue ? TYPE.C : undefined); }, [text, blue, w]);
  return <canvas ref={ref} role="img" aria-label={text} className="letters" style={{ width: `calc(${(h * (w + 8)) / H} * var(--u))` }} />;
}

export function Intro({ slide, place }: { slide: number; place: string }) {
  if (slide === 0) return <><Letters text="37 midnights" h={104} /><p>New Year's doesn't arrive everywhere at once. This stream follows it around the Earth, with fireworks at every stop.</p></>;
  if (slide === 1) return <><Letters text="Trading fees" h={76} /><Letters text="become SOL gifts" h={76} blue /><p>Every ${SITE.ticker} trade pays a small creator fee. All of it goes to one public wallet that gives SOL away.</p></>;
  if (slide === 2) return <div className="scan"><img src="/qr.svg" alt={`QR code for ${location.host}`} /><div><Letters text="Free to enter" h={84} /><p>Sign up once at <b>{SITE.url.replace("https://", "")}</b> and you're in for every gift. You don't need to own the coin.</p></div></div>;
  if (slide === 3) return <><Letters text="One wallet wins" h={84} blue /><p>When the fund can cover a gift, one entry is picked at random at midnight. The winning wallet shows up right here.</p></>;
  return <><p className="over">Next stop</p><Letters text={place} h={120} /></>;
}
