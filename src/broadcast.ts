/** Shared by the broadcast page and the renderer in tools/film, so a city's marker lands exactly on that city in the filmed Earth. */
import { subsolar } from "./sun";
export const HOUR_CLIP = { seconds: 20, fps: 24, width: 1280, height: 720 };
const RAD = Math.PI / 180, TAN = Math.tan(17 * RAD), ASPECT = HOUR_CLIP.width / HOUR_CLIP.height;
/** Hour clips are lit for the middle of their hour. */
export const middleOfHour = (ms: number) => Math.floor(ms / 3_600_000) * 3_600_000 + 1_800_000;
/** Night fills most of the disc with sunrise down the right side. It sways gently and ends where it began, so it can loop. */
export function hourView(ms: number, p: number) {
  const a = p * 2 * Math.PI;
  return { lat: 6 + 2 * Math.cos(a), lng: subsolar(ms).lng + 180 + 56 + 7 * Math.sin(a), fill: 1.1, x: 0.2, y: 0.02 };
}
type V = [number, number, number];
const at = (lat: number, lng: number, r: number): V => { const p = (90 - lat) * RAD, t = (lng + 180) * RAD; return [-Math.sin(p) * Math.cos(t) * r, Math.cos(p) * r, Math.sin(p) * Math.sin(t) * r]; };
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V): V => { const l = Math.hypot(...a); return [a[0] / l, a[1] / l, a[2] / l]; };
/** Fireworks clips look across the place from about 2,700 km away, toward the pole on its side of the Earth. */
export function showView(lat: number, lng: number, p: number) {
  const south = lat < 12, k = south ? 1 : -1;
  return { lat: lat + k * (24.5 - 1.2 * p), lng: lng - 2.6 + 5.2 * p, low: 1.6 - 0.035 * p, pitch: 33, roll: south ? 180 : 0 };
}
/** Where that place sits in the first frame of its own fireworks clip. */
export function showPin(lat: number, lng: number) {
  const v = showView(lat, lng, 0), cam = at(v.lat, v.lng, v.low), q = at(lat, lng, 1.002), s = v.roll ? -1 : 1, f = unit([-cam[0], -cam[1], -cam[2]]), r0 = unit(cross(f, [0, 1, 0])), u0 = cross(r0, f);
  const r = r0.map((x) => x * s) as V, u = u0.map((x) => x * s) as V, c = Math.cos(v.pitch * RAD), n = Math.sin(v.pitch * RAD);
  const F = f.map((x, i) => x * c + u[i] * n) as V, U = u.map((x, i) => x * c - f[i] * n) as V, d: V = [q[0] - cam[0], q[1] - cam[1], q[2] - cam[2]], z = dot(d, F);
  return { x: (dot(d, r) / (z * TAN * ASPECT) + 1) / 2, y: (1 - dot(d, U) / (z * TAN)) / 2 };
}
/** True when a place stays in view for the whole sway, so its marker never blinks. */
export const steady = (ms: number, lat: number, lng: number) => Array.from({ length: 20 }, (_, i) => pinAt(ms, i / 20, lat, lng)).every(Boolean);
/** Where a place sits in the hour clip, 0..1 across and down, or null when it's round the back. */
export function pinAt(ms: number, p: number, lat: number, lng: number) {
  const v = hourView(ms, p), dist = 1 / Math.sin(Math.atan(v.fill * TAN)), cam = at(v.lat, v.lng, dist), q = at(lat, lng, 1.002);
  if (dot(q, cam) < 1.01) return null;
  const f = unit([-cam[0], -cam[1], -cam[2]]), r = unit(cross(f, [0, 1, 0])), u = cross(r, f), d: V = [q[0] - cam[0], q[1] - cam[1], q[2] - cam[2]], z = dot(d, f);
  return { x: (dot(d, r) / (z * TAN * ASPECT) + 1) / 2 + v.x, y: (1 - dot(d, u) / (z * TAN)) / 2 + v.y };
}
