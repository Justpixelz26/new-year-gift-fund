import { chromium } from "playwright-core"; import fs from "node:fs";
const [, , out, shot, ...range] = process.argv, still = range[0] === "still", b = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const p = await b.newPage({ viewport: { width: 1920, height: 1080 } }); p.on("pageerror", (e) => { console.error(e); process.exit(1); });
await p.goto("http://localhost:5173/tools/promo/index.html"); await p.waitForFunction(() => window.promo?.ready(), null, { timeout: 120000 }); await p.evaluate((s) => promo.start(s), shot);
const list = still ? range.slice(1).map(Number) : Array.from({ length: +range[1] - +range[0] }, (_, i) => +range[0] + i);
for (const i of list) { const t = Date.now(), x = await p.evaluate((i) => promo.frame(i), i); fs.writeFileSync(`${out}/${shot}-${String(i).padStart(4, "0")}.jpg`, Buffer.from(x, "base64")); if (still) console.log(shot, i, Date.now() - t, "ms"); }
await b.close();
