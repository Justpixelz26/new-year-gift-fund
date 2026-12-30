const RAD = Math.PI / 180;
/** Where the sun stands overhead right now. Good to about a quarter of a degree. */
export function subsolar(ms: number) {
  const n = ms / 86400000 - 10957.5, L = (280.46 + 0.9856474 * n) * RAD, g = (357.528 + 0.9856003 * n) * RAD;
  const lam = L + (1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD, eps = 23.439 * RAD;
  const ra = Math.atan2(Math.cos(eps) * Math.sin(lam), Math.cos(lam)), dec = Math.asin(Math.sin(eps) * Math.sin(lam));
  const gmst = ((18.697374558 + 24.06570982441908 * n) % 24) * 15;
  return { lat: dec / RAD, lng: ((ra / RAD - gmst + 540) % 360 + 360) % 360 - 180 };
}
