import * as THREE from "three";
import { CITIES, MOMENTS, citiesOf, now, passed, type City } from "../lib";
import { subsolar } from "../sun";
export { subsolar };
import { Fireworks } from "./fireworks";
import { FLASHES, airFrag, airVert, dotFrag, dotVert, earthFrag, earthVert } from "./shaders";

const RAD = Math.PI / 180;
export const place = (lat: number, lng: number, r = 1, out = new THREE.Vector3()) => {
  const p = (90 - lat) * RAD, t = (lng + 180) * RAD;
  return out.set(-Math.sin(p) * Math.cos(t) * r, Math.cos(p) * r, Math.sin(p) * Math.sin(t) * r);
};
/** Compass direction from one place to another, clockwise from north. */
export function bearing(lat1: number, lng1: number, lat2: number, lng2: number) {
  const a = lat1 * RAD, b = lat2 * RAD, d = (lng2 - lng1) * RAD;
  return Math.atan2(Math.sin(d) * Math.cos(b), Math.cos(a) * Math.sin(b) - Math.sin(a) * Math.cos(b) * Math.cos(d)) / RAD;
}

/** fill: how much of the smaller screen side the Earth takes. low: fly close instead, this far from the centre. */
export type View = { lat: number; lng: number; fill?: number; low?: number; pitch?: number; roll?: number; x?: number; y?: number };
export type Pick = { kind: "city"; city: City } | { kind: "region"; moment: number } | null;
type Cam = { lat: number; lng: number; dist: number; pitch: number; roll: number; x: number; y: number };

export class Globe {
  readonly fireworks = new Fireworks();
  readonly renderer: THREE.WebGLRenderer; readonly scene = new THREE.Scene(); readonly camera = new THREE.PerspectiveCamera(34, 1, 0.01, 60);
  private earth: THREE.ShaderMaterial; private air: THREE.ShaderMaterial; private dots: THREE.ShaderMaterial; private stars!: THREE.Points;
  private view: View = { lat: 10, lng: -157, fill: 0.86 }; private next: View = this.view; private mix = 0; private cam: Cam | null = null;
  private spin = { lng: 0, lat: 0, vLng: 0, vLat: 0, zoom: 1, idle: 99 }; private raf = 0; private last = 0; private w = 1; private h = 1;
  private ids: Uint8ClampedArray | null = null; private idW = 0; private idH = 0;
  private slow = 0; private ratio: number; private floor: number; private burst = { id: -9, v: 0 }; private time = 0; private hidden = false; private covered = false;
  reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  onReady?: () => void; onFrame?: () => void;
  /** The broadcast renderer in tools/film draws through its own bloom and exposure passes. */
  paint?: () => void;

  constructor(private canvas: HTMLCanvasElement, film?: { tex: string }) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.setClearColor("#02040b");
    const phone = innerWidth < 860;
    // Phones draw at their full sharpness. Under strain it can drop a step, but never to where the Earth looks soft.
    this.ratio = Math.min(devicePixelRatio, phone ? 3 : 2); this.floor = Math.min(this.ratio, phone ? 2 : 1.5);
    const sharpAt = film?.tex ?? `${import.meta.env.BASE_URL}tex/`;
    const loader = new THREE.TextureLoader();
    const tex = (name: string, color = false, from = `${import.meta.env.BASE_URL}tex/`) => {
      const t = loader.load(`${from}${name}.webp?v=3`);
      t.wrapS = THREE.RepeatWrapping; t.anisotropy = 16; if (color) t.colorSpace = THREE.SRGBColorSpace;
      if (/^(night|clouds)/.test(name)) t.format = THREE.RedFormat; // one channel, a quarter of the memory
      return t;
    };
    const zones = new THREE.DataTexture(new Uint8Array(4), 1, 1); zones.needsUpdate = true;
    this.earth = new THREE.ShaderMaterial({
      vertexShader: earthVert, fragmentShader: earthFrag,
      uniforms: {
        uDay: { value: tex("day-s", true) }, uNight: { value: tex("night-s") }, uClouds: { value: tex("clouds", false, sharpAt) }, uBump: { value: tex("bump") }, uWater: { value: tex("water") }, uZones: { value: zones },
        uSun: { value: new THREE.Vector3(1, 0, 0) }, uTime: { value: 0 }, uPassed: { value: 0 }, uNext: { value: 0 }, uNextGlow: { value: 1 }, uBurst: { value: 0 }, uBurstId: { value: -9 }, uHover: { value: -9 }, uGuides: { value: film ? 0 : 1 }, uFilm: { value: film ? 1 : 0 },
        uFlash: { value: this.fireworks.flashes }, uFlashCol: { value: this.fireworks.flashColors },
      },
    });
    void FLASHES;
    this.scene.add(new THREE.Mesh(new THREE.SphereGeometry(1, film ? 720 : 192, film ? 360 : 112), this.earth));
    this.air = new THREE.ShaderMaterial({ vertexShader: airVert, fragmentShader: airFrag, side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uSun: this.earth.uniforms.uSun } });
    this.scene.add(new THREE.Mesh(new THREE.SphereGeometry(1.21, 96, 64), this.air));
    const pos: number[] = [], m: number[] = [];
    for (const c of CITIES) { const v = place(c.lat, c.lng, 1.002); pos.push(v.x, v.y, v.z); m.push(c.moment); }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("aM", new THREE.Float32BufferAttribute(m, 1));
    this.dots = new THREE.ShaderMaterial({ vertexShader: dotVert, fragmentShader: dotFrag, transparent: true, depthWrite: false, uniforms: { uPx: { value: 1 }, uPassed: this.earth.uniforms.uPassed, uNext: this.earth.uniforms.uNext, uTime: this.earth.uniforms.uTime } });
    if (!film) this.scene.add(new THREE.Points(g, this.dots));
    this.addStars(); this.addSun();
    this.scene.add(this.fireworks.group);
    // Small maps first so the Earth appears at once, then the sharp ones.
    loader.load(`${import.meta.env.BASE_URL}tex/zones.png`, (t) => {
      t.minFilter = t.magFilter = THREE.NearestFilter; t.generateMipmaps = false; t.wrapS = THREE.RepeatWrapping; t.colorSpace = THREE.NoColorSpace; this.earth.uniforms.uZones.value = t;
      const c = document.createElement("canvas"); this.idW = c.width = 2048; this.idH = c.height = 1024;
      const x = c.getContext("2d", { willReadFrequently: true })!; x.imageSmoothingEnabled = false; x.drawImage(t.image, 0, 0, 2048, 1024); this.ids = x.getImageData(0, 0, 2048, 1024).data;
      this.onReady?.();
    });
    const sharp = (u: string, name: string, color = false) => { const t = tex(name, color, sharpAt); const wait = () => ((t.image as HTMLImageElement)?.width ? (this.earth.uniforms[u].value = t) : setTimeout(wait, 120)); wait(); };
    const big = !film && !phone && this.renderer.capabilities.maxTextureSize >= 8192 ? "-8k" : "";
    setTimeout(() => { sharp("uNight", "night" + big); sharp("uDay", "day" + big, true); if (big) sharp("uClouds", "clouds-8k"); }, 700);
    this.gestures();
    new ResizeObserver(() => this.resize()).observe(canvas); this.resize();
    document.addEventListener("visibilitychange", this.wake);
    this.wake();
  }

  private sun!: THREE.Sprite;
  private addSun() {
    const c = document.createElement("canvas"); c.width = c.height = 256; const x = c.getContext("2d")!, g = x.createRadialGradient(128, 128, 0, 128, 128, 128);
    for (const [at, col] of [[0, "#fff"], [0.055, "#fffaf0"], [0.075, "rgba(255,226,170,.75)"], [0.16, "rgba(255,186,110,.3)"], [0.42, "rgba(255,140,80,.09)"], [1, "rgba(255,120,60,0)"]] as const) g.addColorStop(at, col);
    x.fillStyle = g; x.fillRect(0, 0, 256, 256);
    this.sun = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), blending: THREE.AdditiveBlending, depthWrite: false }));
    this.sun.scale.setScalar(13); this.scene.add(this.sun);
  }
  private addStars() {
    const p: number[] = [], c: number[] = [];
    let s = 9; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 2600; i++) {
      const z = 2 * r() - 1, a = r() * 6.283, q = Math.sqrt(1 - z * z), b = 0.16 + Math.pow(r(), 7) * 0.84, w = r();
      p.push(q * Math.cos(a) * 30, z * 30, q * Math.sin(a) * 30); c.push(b * (0.82 + 0.18 * w), b * 0.9, b * (1 - 0.14 * w));
    }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3)); g.setAttribute("color", new THREE.Float32BufferAttribute(c, 3));
    this.stars = new THREE.Points(g, new THREE.PointsMaterial({ size: 1.6, sizeAttenuation: false, vertexColors: true, transparent: true, depthWrite: false }));
    this.scene.add(this.stars);
  }

  /** The page sets two neighbouring viewpoints and how far the visitor has scrolled between them. */
  setViews(a: View, b: View, f: number) { this.view = a; this.next = b; this.mix = f; }
  resetSpin() { this.spin = { lng: 0, lat: 0, vLng: 0, vLat: 0, zoom: 1, idle: 99 }; }
  zoom(f: number) { this.spin.zoom = Math.min(1.9, Math.max(0.7, this.spin.zoom * f)); this.spin.idle = 0; }
  hover(m: number) { this.earth.uniforms.uHover.value = m; }
  /** Stop drawing while the page's daylight half covers the canvas. */
  cover(on: boolean) { this.covered = on; this.wake(); }

  /** While rehearsing, the Earth is lit as it will be at that midnight. Null goes back to right now. */
  stage(ms: number | null) { this.staged = ms; }
  private staged: number | null = null; private light = new THREE.Vector3();

  celebrate(moment: number) {
    this.burst = { id: moment, v: 1 };
    if (this.reduced) return; // The region still lights up, just without the show.
    const lead = MOMENTS[moment], sites = [place(lead.lat, lead.lng, 1), ...citiesOf(moment).filter((c) => c.name !== lead.lead).slice(0, 6).map((c) => place(c.lat, c.lng, 1))];
    this.fireworks.show(moment, sites);
  }

  private resize() {
    const w = this.canvas.clientWidth || innerWidth, h = this.canvas.clientHeight || innerHeight;
    this.w = w; this.h = h; this.renderer.setPixelRatio(this.ratio); this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
  }
  private wake = () => {
    this.hidden = document.hidden; cancelAnimationFrame(this.raf);
    if (!this.hidden && !this.covered) { this.last = performance.now(); this.raf = requestAnimationFrame(this.frame); }
  };

  /** Development only: play an exact stretch of time, so slow test machines still show true frames. */
  play(seconds: number) { cancelAnimationFrame(this.raf); for (let i = 0; i < seconds * 30; i++) this.tick(1 / 30, i > seconds * 30 - 2); }

  private frame = (t: number) => {
    this.raf = requestAnimationFrame(this.frame);
    const raw = (t - this.last) / 1000; this.last = t; this.tick(raw, true);
  };
  private tick(raw: number, draw: boolean) {
    const dt = Math.min(0.05, raw); this.time += dt;
    // If a device really can't keep up, trade sharpness and particle count for smoothness. Every device starts at full quality.
    this.slow = this.slow * 0.96 + (raw > 0.048 ? 0.04 : 0);
    if (this.slow > 0.7 && this.time > 4) { this.slow = 0; this.fireworks.detail = Math.max(0.3, this.fireworks.detail - 0.25); if (this.ratio > this.floor) { this.ratio = Math.max(this.floor, this.ratio - 0.35); this.resize(); } }
    this.move(dt);
    const u = this.earth.uniforms, ms = this.staged ?? now(), n = passed(ms), s = subsolar(ms), sun = u.uSun.value as THREE.Vector3;
    place(s.lat, s.lng, 1, this.light); if (this.time < 0.1 || this.reduced) sun.copy(this.light); else sun.lerp(this.light, 1 - Math.exp(-dt * 3.2)).normalize(); this.sun.position.copy(sun).multiplyScalar(26); u.uTime.value = this.time; u.uPassed.value = n; u.uNext.value = n;
    u.uNextGlow.value = this.reduced ? 0.8 : 0.72 + 0.28 * Math.sin(this.time * 1.7);
    this.burst.v = Math.max(0, this.burst.v - dt / 11); u.uBurst.value = this.burst.v; u.uBurstId.value = this.burst.id;
    this.fireworks.px = this.dots.uniforms.uPx.value = (this.h * this.ratio) / (2 * Math.tan((this.camera.fov / 2) * RAD));
    this.fireworks.update(Math.min(0.25, raw));
    if (draw) this.paint ? this.paint() : this.renderer.render(this.scene, this.camera);
    this.onFrame?.();
  }

  private resolve(v: View): Cam {
    const sp = this.spin, tan = Math.tan((this.camera.fov / 2) * RAD), aspect = this.w / this.h;
    // Distance at which a unit ball covers `fill` of the smaller side.
    const half = Math.atan((v.fill ?? 0.86) * sp.zoom * tan * Math.min(1, aspect));
    const sway = this.reduced ? 0 : Math.sin(this.time * 0.11) * 4;
    return { lat: Math.max(-85, Math.min(85, v.lat + sp.lat)), lng: v.lng + sp.lng + sway, dist: v.low ?? Math.max(1.35, 1 / Math.sin(half)), pitch: v.pitch ?? 0, roll: v.roll ?? 0, x: v.x ?? 0, y: v.y ?? 0 };
  }
  private move(dt: number) {
    const sp = this.spin;
    sp.idle += dt; sp.lng += sp.vLng * dt; sp.lat += sp.vLat * dt; const f = Math.exp(-dt * 3); sp.vLng *= f; sp.vLat *= f;
    if (sp.idle > 9) { const k = 1 - Math.exp(-dt * 0.9); sp.lng -= sp.lng * k; sp.lat -= sp.lat * k; sp.zoom += (1 - sp.zoom) * k; }
    const a = this.resolve(this.view), b = this.resolve(this.next), m = this.mix, mix = (p: number, q: number) => p + (q - p) * m;
    const goal: Cam = { lat: mix(a.lat, b.lat), lng: a.lng + ((((b.lng - a.lng + 540) % 360) + 360) % 360 - 180) * m, dist: a.dist * Math.pow(b.dist / a.dist, m), pitch: mix(a.pitch, b.pitch), roll: mix(a.roll, b.roll), x: mix(a.x, b.x), y: mix(a.y, b.y) };
    if (!this.cam || this.reduced) this.cam = goal;
    else {
      const c = this.cam, far = Math.min(1, Math.abs(((goal.lng - c.lng + 540) % 360 + 360) % 360 - 180) / 90), k = 1 - Math.exp(-dt * (sp.idle < 1 ? 9 : 2.1));
      c.lat += (goal.lat - c.lat) * k; c.lng += ((((goal.lng - c.lng + 540) % 360) + 360) % 360 - 180) * k;
      c.dist += (goal.dist * (1 + 0.16 * far) - c.dist) * k; c.pitch += (goal.pitch - c.pitch) * k; c.roll += (goal.roll - c.roll) * k; c.x += (goal.x - c.x) * k; c.y += (goal.y - c.y) * k;
    }
    const c = this.cam!;
    place(c.lat, c.lng, c.dist, this.camera.position); this.camera.up.set(0, 1, 0); this.camera.lookAt(0, 0, 0); this.camera.rotateZ(c.roll * RAD); this.camera.rotateX(c.pitch * RAD);
    this.camera.setViewOffset(this.w, this.h, -c.x * this.w, -c.y * this.h, this.w, this.h); this.camera.updateMatrixWorld();
  }

  private gestures() {
    const el = this.canvas, on = new Map<number, { x: number; y: number }>(); let moved = 0, pinch = 0, t0 = 0;
    const deg = () => 180 / (this.h * 0.9) / Math.max(1, this.spin.zoom);
    el.addEventListener("pointerdown", (e) => { on.set(e.pointerId, { x: e.clientX, y: e.clientY }); moved = 0; t0 = performance.now(); this.spin.vLng = this.spin.vLat = 0; try { el.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ } });
    el.addEventListener("pointermove", (e) => {
      const p = on.get(e.pointerId); if (!p) return;
      const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY; moved += Math.abs(dx) + Math.abs(dy); this.spin.idle = 0;
      if (on.size === 2) { const [a, b] = [...on.values()], d = Math.hypot(a.x - b.x, a.y - b.y); if (pinch) this.zoom(d / pinch); pinch = d; return; }
      const k = deg(); this.spin.lng -= dx * k; this.spin.vLng = -dx * k * 28; if (e.pointerType === "mouse") { this.spin.lat += dy * k; this.spin.vLat = dy * k * 28; }
    });
    const up = (e: PointerEvent) => { if (on.has(e.pointerId) && e.type === "pointerup" && moved < 7 && performance.now() - t0 < 400) this.onPick?.(this.pick(e.clientX, e.clientY), e.clientX, e.clientY); on.delete(e.pointerId); pinch = 0; };
    el.addEventListener("pointerup", up); el.addEventListener("pointercancel", up);
    el.addEventListener("wheel", (e) => { if (e.ctrlKey || e.metaKey) { e.preventDefault(); this.zoom(Math.exp(-e.deltaY * 0.008)); } }, { passive: false });
  }
  onPick?: (p: Pick, x: number, y: number) => void;

  private pick(x: number, y: number): Pick {
    const r = this.canvas.getBoundingClientRect(), ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(((x - r.left) / r.width) * 2 - 1, 1 - ((y - r.top) / r.height) * 2), this.camera);
    const hit = ray.ray.intersectSphere(new THREE.Sphere(new THREE.Vector3(), 1), new THREE.Vector3());
    if (!hit) return null;
    const seen = hit.distanceTo(this.camera.position); let best: City | null = null, d = 0.028 * Math.max(1, seen - 0.6);
    for (const c of CITIES) { const q = place(c.lat, c.lng).distanceTo(hit); if (q < d) { d = q; best = c; } }
    if (best) return { kind: "city", city: best };
    const lat = 90 - Math.acos(hit.y) / RAD, lng = ((Math.atan2(hit.z, -hit.x) / RAD - 180 + 540) % 360) - 180;
    if (!this.ids) return null;
    const i = (Math.min(this.idH - 1, Math.floor(((90 - lat) / 180) * this.idH)) * this.idW + Math.min(this.idW - 1, Math.floor(((lng + 180) / 360) * this.idW))) * 4;
    return this.ids[i] ? { kind: "region", moment: this.ids[i] - 1 } : null;
  }
  /** Where a spot on Earth sits on screen, or null when it's round the back. */
  project(lat: number, lng: number) {
    const p = place(lat, lng, 1.004); if (p.dot(this.camera.position) < 1.004) return null;
    const q = p.project(this.camera); return { x: ((q.x + 1) / 2) * this.w, y: ((1 - q.y) / 2) * this.h };
  }
}
export function canDraw3D() {
  try { return Boolean(document.createElement("canvas").getContext("webgl2")); } catch { return false; }
}
