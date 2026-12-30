/** Re-run any finished gift from public data. Usage: npm run verify -- https://the-site.example 12 */
import { verifyDrawing } from "../shared/draw.js";
const [site, id] = process.argv.slice(2);
if (!site || !id) { console.error("Usage: npm run verify -- <site> <gift number>"); process.exit(1); }
const d: any = await (await fetch(`${site.replace(/\/$/, "")}/api/drawing?id=${id}`)).json();
if (!d.winner) { console.error(d.error ?? "This gift hasn't been drawn."); process.exit(1); }
const checks = verifyDrawing({ id: d.id, drandRound: d.round, entries: d.entryList, commitment: d.commitment, drandSignature: d.drand.signature, winnerIndex: d.winnerIndex, winner: d.winner });
for (const c of checks) console.log(c.ok ? "ok   " : "FAIL ", c.label, "\n      ", c.detail);
process.exit(checks.length === 3 && checks.every((c) => c.ok) ? 0 : 1);
