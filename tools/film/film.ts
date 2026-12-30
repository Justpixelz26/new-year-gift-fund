/** Draws the broadcast's Earth shots, one exact frame at a time. Development only; never part of the site. */
import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { Globe } from "../../src/globe/globe";
import { FILMIC } from "../../src/globe/shaders";
import { MOMENTS } from "../../src/lib";
import { hourView } from "../../src/broadcast";

const canvas = document.getElementById("sky") as HTMLCanvasElement, g = new Globe(canvas, { tex: "/tools/film/tex/" }) as any;
const size = new THREE.Vector2(innerWidth, innerHeight), target = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: 4 });
const composer = new EffectComposer(g.renderer, target); composer.setPixelRatio(1); composer.setSize(size.x, size.y);
composer.addPass(new RenderPass(g.scene, g.camera));
const bloom = new UnrealBloomPass(size.clone().multiplyScalar(0.5), 0.34, 0.5, 0.9); composer.addPass(bloom);
const out = new ShaderPass({ uniforms: { tDiffuse: { value: null }, uSeed: { value: 0 } }, vertexShader: "varying vec2 v; void main(){ v=uv; gl_Position=vec4(position.xy,0.,1.); }",
  fragmentShader: `varying vec2 v; uniform sampler2D tDiffuse; uniform float uSeed; ${FILMIC}
    float n(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233))+uSeed)*43758.5453); }
    void main(){ vec3 c=film(texture2D(tDiffuse,v).rgb); c=mix(c*12.92,1.055*pow(max(c,vec3(1e-6)),vec3(1./2.4))-.055,step(.0031308,c)); gl_FragColor=vec4(c+(n(gl_FragCoord.xy)-.5)*.006,1.); }` });
composer.addPass(out);
g.paint = () => { out.uniforms.uSeed.value = (g.time * 7.13) % 50; composer.render(); };
cancelAnimationFrame(g.raf); g.wake = () => {}; g.fireworks.fine = 3; g.renderer.setClearColor(0x000000); g.sun.scale.setScalar(7);

const settle = () => { g.cam = null; for (let i = 0; i < 90; i++) g.tick(1 / 20, false); };
let total = 1;
(window as any).film = {
  g, bloom,
  /** hour: the planet as it is lit during one hour of the night. show: one midnight's fireworks. */
  start(kind: "hour" | "show", id: number, frames: number) {
    total = frames; cancelAnimationFrame(g.raf); g.fireworks.clear(); g.burst = { id: -9, v: 0 }; g.resetSpin(); g.reduced = true; g.time = 0; g.slow = 0; g.fireworks.detail = 1;
    if (kind === "hour") { const at = Date.UTC(2026, 11, 31, id, 30); g.stage(at); this.view = (p) => hourView(at, p); }
    else {
      const m = MOMENTS[id], south = m.lat < 12, k = south ? 1 : -1, to = (p: number) => ({ lat: m.lat + k * (24.5 - 1.2 * p), lng: m.lng - 2.6 + 5.2 * p, low: 1.60 - 0.035 * p, pitch: 33, roll: south ? 180 : 0, y: 0 });
      g.stage(m.at * 1000 + 1500); this.view = to;
    }
    const a = this.view(0); g.setViews(a, a, 0); settle();
    if (kind === "show") { g.reduced = false; g.celebrate(id); g.reduced = true; }
  },
  view: (_: number): any => ({}),
  async frame(i: number, dt: number) {
    g.slow = 0; g.fireworks.detail = 1; // the site's speed-saver has no place in an offline render
    const v = this.view(i / total); g.setViews(v, v, 0); g.tick(dt, true);
    const b: Blob = await new Promise((r) => canvas.toBlob((x) => r(x!), "image/jpeg", 0.96)); const a = new Uint8Array(await b.arrayBuffer()); let s = "";
    for (let j = 0; j < a.length; j += 32768) s += String.fromCharCode(...a.subarray(j, j + 32768)); return btoa(s);
  },
  ready: () => { const im = (k: string) => (g.earth.uniforms[k].value?.image as HTMLImageElement)?.width ?? 0; return im("uDay") === 8192 && im("uNight") === 8192 && im("uClouds") === 8192 && im("uZones") > 1; },
};
