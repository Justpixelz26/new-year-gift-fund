import * as THREE from "three";
import { FLASHES, shellFrag, shellVert } from "./shaders";

type Shape = "peony" | "willow" | "ring" | "palm" | "double" | "crown";
const C = { gold: "#ffb648", ruby: "#ff3b4e", rose: "#ff7aa8", sea: "#3fe0c0", sky: "#5aa8ff", violet: "#b07cff", white: "#fff1d8", green: "#7be35a", ember: "#ff7a2a" };
/** Each midnight gets one colour pair, so a celebration reads as one display instead of confetti. */
const PAIRS: [string, string][] = [[C.gold, C.sky], [C.ruby, C.gold], [C.sea, C.gold], [C.violet, C.gold], [C.sky, C.gold], [C.rose, C.gold], [C.green, C.gold], [C.ember, C.violet], [C.ruby, C.sky]];
const LOOK: Record<Shape, { spread: number; fall: number; life: number; trail: number; twinkle: number; size: number }> = {
  peony: { spread: 0.115, fall: 0.007, life: 2.3, trail: 0.22, twinkle: 0.5, size: 0.0042 },
  double: { spread: 0.115, fall: 0.007, life: 2.3, trail: 0.2, twinkle: 0.4, size: 0.0042 },
  willow: { spread: 0.115, fall: 0.012, life: 3.6, trail: 1.25, twinkle: 0.7, size: 0.0036 },
  ring: { spread: 0.09, fall: 0.006, life: 2, trail: 0.16, twinkle: 0.2, size: 0.0046 },
  palm: { spread: 0.115, fall: 0.012, life: 2.8, trail: 0.75, twinkle: 0.2, size: 0.0042 },
  crown: { spread: 0.12, fall: 0.009, life: 3.6, trail: 1.1, twinkle: 1, size: 0.0038 },
};
const seeded = (n: number) => () => { n = (n * 1664525 + 1013904223) >>> 0; return n / 4294967296; };

function geometry(shape: Shape, stars: number, steps: number, rand: () => number) {
  const dir: number[] = [], info: number[] = [];
  const add = (x: number, y: number, z: number, speed: number, second: number) => {
    const r = rand();
    for (let i = 0; i < steps; i++) { dir.push(x, y, z, speed); info.push(i / steps, r, 0, second); }
  };
  const arms = Array.from({ length: 9 }, (_, i) => ({ a: (i / 9) * 6.283 + rand() * 0.3, z: 0.25 + rand() * 0.6 }));
  for (let i = 0; i < stars; i++) {
    const z = 1 - (2 * (i + 0.5)) / stars, a = i * 2.39996 + rand() * 0.12, q = Math.sqrt(1 - z * z);
    if (shape === "ring") { const t = (i / stars) * 6.283; add(Math.cos(t), Math.sin(t) * 0.86, Math.sin(t) * 0.5, 0.97 + rand() * 0.05, i % 2); }
    else if (shape === "palm") { const m = arms[i % 9], j = 0.2; add(Math.cos(m.a) * 0.9 + (rand() - 0.5) * j, Math.sin(m.a) * 0.9 + (rand() - 0.5) * j, m.z, 0.66 + rand() * 0.36, 0); }
    else if (shape === "double") add(q * Math.cos(a), q * Math.sin(a), z, i % 3 ? 0.97 + rand() * 0.05 : 0.48 + rand() * 0.04, i % 3 ? 0 : 1);
    else if (shape === "willow" || shape === "crown") add(q * Math.cos(a), q * Math.sin(a), z * 0.7 + 0.28, 0.72 + rand() * 0.3, shape === "crown" && rand() > 0.6 ? 1 : 0);
    else add(q * Math.cos(a), q * Math.sin(a), z, 0.8 + rand() * 0.22, 0);
  }
  for (let i = 0; i < 22; i++) { dir.push(0, 0, 0, 0); info.push(i / 22, rand(), 1, 0); }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(new Float32Array((dir.length / 4) * 3), 3));
  g.setAttribute("aDir", new THREE.Float32BufferAttribute(dir, 4));
  g.setAttribute("aInfo", new THREE.Float32BufferAttribute(info, 4));
  return g;
}

type Shell = { mesh: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>; at: THREE.Vector3; born: number; rise: number; end: number; color: THREE.Color };
export class Fireworks {
  readonly group = new THREE.Group();
  readonly flashes = Array.from({ length: FLASHES }, () => new THREE.Vector4(0, 9, 0, 0));
  readonly flashColors = Array.from({ length: FLASHES }, () => new THREE.Vector3());
  private shells: Shell[] = [];
  private queue: { at: number; go: () => void }[] = [];
  private t = 0;
  /** 1 is full detail. The globe lowers it when a device can't keep up. */
  detail = 1;
  /** The broadcast renderer raises this for denser trails. */
  fine = 1;
  px = 1000;

  get active() { return this.shells.length > 0 || this.queue.length > 0; }
  clear() { this.queue = []; for (const s of this.shells) this.drop(s); this.shells = []; }

  /** About ten seconds: a few openers, a fuller middle, one last gold crown over the lead city. */
  show(moment: number, sites: THREE.Vector3[]) {
    this.clear();
    const rand = seeded(moment * 7919 + 17), pair = PAIRS[moment % PAIRS.length], order: Shape[] = ["peony", "willow", "double", "palm", "peony", "crown", "double", "willow"];
    const site = (i: number) => sites[i % sites.length];
    const fire = (delay: number, s: THREE.Vector3, shape: Shape, colors: [string, string], scale = 1) => this.queue.push({ at: this.t + delay, go: () => this.launch(s, shape, colors, scale, rand) });
    fire(0, sites[0], "peony", pair, 1.1);
    let d = 1.0;
    for (let i = 1; i < 16; i++) { fire(d, site(i % 2 ? 0 : i / 2), order[i % order.length], i % 3 === 2 ? [pair[1], pair[0]] : pair, 0.72 + rand() * 0.45); d += i < 4 ? 0.55 : 0.36; }
    fire(d + 0.35, sites[0], "crown", [C.gold, C.white], 1.65);
    fire(d + 0.5, sites[0], "double", pair, 0.95);
  }

  private launch(ground: THREE.Vector3, shape: Shape, colors: [string, string], scale: number, rand: () => number) {
    if (this.shells.length > 12) return;
    const up = ground.clone().normalize(), side = new THREE.Vector3(up.z, 0, -up.x).normalize(), fwd = up.clone().cross(side);
    const lean = 0.055, from = up.clone().addScaledVector(side, (rand() - 0.5) * 0.02).normalize().multiplyScalar(1.001);
    const at = up.clone().addScaledVector(side, (rand() - 0.5) * lean * 1.8).addScaledVector(fwd, (rand() - 0.5) * lean * 1.8).normalize().multiplyScalar(1.085 + rand() * 0.075 + (scale - 1) * 0.05);
    const L = LOOK[shape], rise = 0.75 + rand() * 0.25, spin = rand() * 6.283;
    const s2 = side.clone().applyAxisAngle(up, spin), f2 = fwd.clone().applyAxisAngle(up, spin);
    const steps = Math.max(4, Math.round((L.trail > 0.5 ? 34 : 20) * this.detail * this.fine)), stars = Math.round((shape === "ring" ? 110 : shape === "palm" ? 96 : 260) * (0.45 + 0.55 * this.detail) * Math.min(1.35, scale));
    const a = new THREE.Color(colors[0]), b = new THREE.Color(colors[1]);
    const mat = new THREE.ShaderMaterial({
      vertexShader: shellVert, fragmentShader: shellFrag, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uFrom: { value: from }, uAt: { value: at }, uUp: { value: up }, uSide: { value: s2 }, uFwd: { value: f2 }, uT: { value: 0 }, uRise: { value: rise }, uSize: { value: L.size * (0.8 + scale * 0.2) }, uSpread: { value: L.spread * scale }, uFall: { value: L.fall * scale }, uLife: { value: L.life }, uTrail: { value: L.trail }, uTwinkle: { value: L.twinkle }, uPx: { value: this.px }, uA: { value: a }, uB: { value: b } },
    });
    const mesh = new THREE.Points(geometry(shape, stars, steps, rand), mat);
    mesh.frustumCulled = false;
    this.group.add(mesh);
    this.shells.push({ mesh, at, born: this.t, rise, end: rise + L.life + L.trail, color: a });
  }
  private drop(s: Shell) { this.group.remove(s.mesh); s.mesh.geometry.dispose(); s.mesh.material.dispose(); }

  update(dt: number) {
    this.t += dt;
    this.queue = this.queue.filter((q) => (q.at <= this.t ? (q.go(), false) : true));
    this.shells = this.shells.filter((s) => {
      const t = this.t - s.born;
      if (t > s.end) return this.drop(s), false;
      s.mesh.material.uniforms.uT.value = t; s.mesh.material.uniforms.uPx.value = this.px;
      return true;
    });
    for (let i = 0; i < FLASHES; i++) {
      const s = this.shells[this.shells.length - 1 - i], t = s ? this.t - s.born - s.rise : -1;
      if (s && t > 0) { this.flashes[i].set(s.at.x, s.at.y, s.at.z, 0.85 * Math.exp(-t * 2.6)); this.flashColors[i].set(s.color.r, s.color.g, s.color.b); } else this.flashes[i].w = 0;
    }
  }
}
