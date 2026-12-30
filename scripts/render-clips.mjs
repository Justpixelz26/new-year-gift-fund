/** Renders the broadcast's Earth clips from the site's own 3D scene, frame by exact frame. Needs `npm run dev` running.
 *  Usage: node scripts/render-clips.mjs <out folder> [show|loop|all] [first] [last] */
import { spawn } from "node:child_process";
import { existsSync, renameSync } from "node:fs";
import { chromium } from "playwright-core";
import data from "../src/data/midnights.json" with { type: "json" };
const [out, kind = "all", first = "0", last = "36"] = process.argv.slice(2);
const FPS = { show: 24, loop: 15 }, SECONDS = { show: 12.5, loop: 12 }, SIZE = { show: [1280, 720], loop: [720, 720] };
const browser = await chromium.launch({ executablePath: process.env.CHROME ?? "/usr/bin/google-chrome", args: ["--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
await page.goto("http://localhost:5173/", { waitUntil: "load" });
await page.waitForTimeout(9000); // sharp textures
async function clip(k, m) {
  const file = `${out}/${k}-${m.id}.webm`; if (existsSync(file)) return;
  const [w, h] = SIZE[k], fps = FPS[k], total = Math.round(SECONDS[k] * fps);
  await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(300);
  await page.evaluate(({ k, m, total }) => {
    const g = window.globe; g.play(0); g.resetSpin(); g.fireworks.clear(); g.stage(m.at * 1000 + (k === "show" ? 1500 : -1500)); g.cam = null; g.fireworks.detail = 1; window.f = 0;
    g.reduced = k === "loop"; g.burst = { id: -9, v: 0 };
    g.onFrame = () => {
      const p = window.f / total;
      const v = k === "loop" ? { lat: m.lat * 0.72, lng: m.lng + 16 * Math.sin(p * 2 * Math.PI), fill: 0.88 } : { lat: m.lat - 32, lng: m.lng - 3 + 6 * p, low: 1.98 - 0.1 * p, pitch: 24 + p };
      g.setViews(v, v, 0);
    };
    g.onFrame(); for (let i = 0; i < 60; i++) g.tick(1 / 20, false); // settle light and camera
    if (k === "show") g.celebrate(m.id);
  }, { k, m, total });
  const ff = spawn("ffmpeg", ["-y", "-loglevel", "error", "-f", "image2pipe", "-c:v", "mjpeg", "-framerate", String(fps), "-i", "-", "-an", "-c:v", "libvpx-vp9", "-crf", k === "show" ? "42" : "44", "-b:v", "0", "-deadline", "realtime", "-cpu-used", "5", "-row-mt", "1", "-pix_fmt", "yuv420p", "-g", String(fps * 4), `${file}.part.webm`], { stdio: ["pipe", "inherit", "inherit"] });
  for (let i = 0; i < total; i++) {
    const b64 = await page.evaluate(async ({ i, dt }) => {
      window.f = i; window.globe.tick(dt, true);
      const b = await new Promise((r) => document.getElementById("sky").toBlob(r, "image/jpeg", 0.94));
      const a = new Uint8Array(await b.arrayBuffer()); let s = ""; for (let j = 0; j < a.length; j += 32768) s += String.fromCharCode(...a.subarray(j, j + 32768)); return btoa(s);
    }, { i, dt: 1 / fps });
    if (!ff.stdin.write(Buffer.from(b64, "base64"))) await new Promise((r) => ff.stdin.once("drain", r));
  }
  ff.stdin.end(); await new Promise((r, j) => ff.on("close", (c) => (c ? j(new Error(`ffmpeg ${c}`)) : r()))); renameSync(`${file}.part.webm`, file); console.log(file);
}
for (const m of data.moments.slice(+first, +last + 1)) for (const k of kind === "all" ? ["show", "loop"] : [kind]) await clip(k, m);
await browser.close();
