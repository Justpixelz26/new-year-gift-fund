/** Renders the broadcast's Earth clips, frame by exact frame. Needs `npm run dev` running. .github/workflows/render.yml runs it on many machines at once.
 *  Usage: node scripts/render-clips.mjs <out folder> <hour|show> <id> [id ...]
 *  hour-<0..23>: the planet during that UTC hour. show-<0..36>: one midnight's fireworks. */
import { spawn } from "node:child_process";
import { renameSync } from "node:fs";
import { chromium } from "playwright-core";
const [out, kind, ...ids] = process.argv.slice(2), FPS = 24, total = { hour: 20, show: 12.5 }[kind] * FPS;
const browser = await chromium.launch({ executablePath: process.env.CHROME ?? "/usr/bin/google-chrome", args: ["--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on("pageerror", (e) => { console.error(e); process.exit(1); });
await page.goto("http://localhost:5173/tools/film/index.html"); await page.waitForFunction(() => window.film?.ready(), null, { timeout: 120_000 });
for (const id of ids) {
  const file = `${out}/${kind}-${id}.webm`;
  await page.evaluate(([k, id, n]) => window.film.start(k, id, n), [kind, Number(id), total]);
  const ff = spawn("ffmpeg", ["-y", "-loglevel", "error", "-f", "image2pipe", "-c:v", "mjpeg", "-framerate", String(FPS), "-i", "-", "-an", "-c:v", "libvpx-vp9", "-crf", kind === "show" ? "35" : "33", "-b:v", "0", "-deadline", "good", "-cpu-used", "3", "-row-mt", "1", "-pix_fmt", "yuv420p", "-g", String(FPS * 5), `${file}.part.webm`], { stdio: ["pipe", "inherit", "inherit"] });
  const done = new Promise((r, j) => ff.on("close", (c) => (c ? j(new Error(`ffmpeg ${c}`)) : r())));
  for (let i = 0; i < total; i++) {
    const b64 = await page.evaluate(([i, dt]) => window.film.frame(i, dt), [i, 1 / FPS]);
    if (!ff.stdin.write(Buffer.from(b64, "base64"))) await new Promise((r) => ff.stdin.once("drain", r));
  }
  ff.stdin.end(); await done; renameSync(`${file}.part.webm`, file); console.log(file);
}
await browser.close();
