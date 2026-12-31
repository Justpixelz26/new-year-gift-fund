import * as THREE from "three";
// @ts-ignore
import "./type.js";
import "../film/film";
import { showView } from "../../src/broadcast";
import { MOMENTS } from "../../src/lib";
const F = (window as any).film, g = F.g, FPS = 30, SUB = 4, NY = MOMENTS.findIndex((m) => m.lead === "New York"), ny = MOMENTS[NY];
const canvas = document.getElementById("sky") as HTMLCanvasElement, acc = document.createElement("canvas"); acc.width = innerWidth; acc.height = innerHeight; const ctx = acc.getContext("2d")!;
const ez = (a: number, b: number, t: number) => { const x = Math.min(1, Math.max(0, (t - a) / (b - a))); return x * x * x * (x * (x * 6 - 15) + 10); };
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
// The name, standing behind the planet.
let word: THREE.Mesh;
async function makeWord() {
  const T = (globalThis as any).TYPE, c = document.createElement("canvas"); c.width = 4096; c.height = 1024; const x = c.getContext("2d")!; const h = T.fit("MIDNIGHT", 3560); T.line(x, "MIDNIGHT", 268, 760 - h, h, "#fff");
  const t = new THREE.CanvasTexture(c); t.anisotropy = 16; t.colorSpace = THREE.SRGBColorSpace;
  word = new THREE.Mesh(new THREE.PlaneGeometry(4, 1), new THREE.MeshBasicMaterial({ map: t, transparent: true, color: new THREE.Color(0.86, 0.87, 0.89), depthWrite: false })); word.renderOrder = -1; g.camera.add(word); g.scene.add(g.camera);
}
const dawn = (t: number) => ({ lat: 4 + 1.5 * t, lng: ny.lng + 31 + 1.1 * t, low: 1.5, pitch: 41, roll: -90 });
function view(t: number) {
  const a: any = dawn(t), b: any = showView(ny.lat, ny.lng, Math.max(0, (t - 5.2) / 9)), k = ez(3.0, 5.1, t); const o: any = {};
  for (const q of ["lat", "lng", "low", "pitch", "roll"]) o[q] = mix(a[q], b[q], k); o.low += Math.sin(Math.PI * k) * 0.16; return o;
}
const end = (t: number) => ({ lat: -6 + 0.9 * t, lng: ny.lng + 30 + 0.9 * t, low: 1.5, pitch: 50 - 4.5 * ez(0, 2.4, t), roll: -90 });
let shot = "", fired = false, at = 0;
(window as any).promo = {
  ready: () => F.ready() && word,
  start(s: string) { shot = s; fired = false; at = 0; F.start("show", NY, 100); g.fireworks.clear(); g.burst = { id: -9, v: 0 }; g.stage(ny.at * 1000 - 1000); const v = s === "take" ? view(0) : end(0); g.cam = null; g.setViews(v, v, 0); g.tick(0.001, false); },
  step(dt: number, draw: boolean) {
    at += dt; g.slow = 0; g.fireworks.detail = 1;
    if (shot === "take" && !fired && at >= 6.12) { fired = true; g.reduced = false; g.celebrate(NY); g.reduced = true; g.stage(ny.at * 1000 + 1500); }
    const v = shot === "take" ? view(at) : end(at); g.cam = null; g.setViews(v, v, 0);
    word.visible = shot === "take" && at < 3.9; const k = ez(-0.9, 1.5, at), s = 0.63 + 0.012 * at; word.position.set(0, mix(0.075, 0.150, k), -2.6); word.scale.setScalar(s); (word.material as any).opacity = 1 - ez(3.0, 3.5, at);
    g.tick(dt, draw);
  },
  /** Runs quietly up to frame a, then returns finished frames one by one. */
  async frame(i: number) {
    const f = i / FPS; while (at < f - 1e-4) this.step(Math.min(1 / FPS, f - at), false);
    const n = shot === "take" && i > 96 && i < 150 ? 14 : SUB; for (let s = 0; s < n; s++) { this.step(1 / FPS / n, true); ctx.globalAlpha = 1 / (s + 1); ctx.drawImage(canvas, 0, 0, acc.width, acc.height); }
    const b: Blob = await new Promise((r) => acc.toBlob((x) => r(x!), "image/jpeg", 0.95)); const a = new Uint8Array(await b.arrayBuffer()); let s = ""; for (let j = 0; j < a.length; j += 32768) s += String.fromCharCode(...a.subarray(j, j + 32768)); return btoa(s);
  },
};
makeWord();
