# New Year Gift Fund (working title)

A live 3D Earth that follows midnight into 2027, with fireworks at all 37 midnights, and a gift fund that pays SOL to randomly drawn coin holders from Pump.fun creator fees.

**Status:** the site and its engine are built and tested against a simulated chain. No real gift has been drawn or paid. `docs/LAUNCH.md` lists what has to happen first.

| Part | Where |
|---|---|
| Site (React, Three.js) | `src/` |
| Shared rules, tiers and the fair draw | `shared/` |
| Engine: treasury, drawings, payouts, sign-in, admin | `server/`, entry point `api/index.ts` |
| Database | `db/` (Supabase Postgres, own schema, own login) |
| Schedule | `db/003_schedule.sql` (once a minute, works with nobody on the site) |
| Tests | `test/` (`npm test`) |
| Midnight data | `scripts/build-geo.py` writes `src/data/midnights.json` and `public/tex/zones.png` |

## Run it

```sh
npm install
npx tsx scripts/dev-server.ts empty   # or "full" for a made-up treasury. Local only
npm run dev                           # add ?at=2026-12-31T14:59:50Z to start the clock anywhere
npm test
```

## How a gift works

1. **Open.** Once a minute the engine checks if a gift is due: before each midnight on New Year's Eve, and after that whenever the fund can cover one and none is running. A database function sets the money aside under a lock and picks the size.
2. **Enter.** A holder signs a free message, accepts the rules, and the server checks the wallet holds the coin.
3. **Lock.** At the deadline, wallets that sold are dropped. The sorted list and its SHA-256 fingerprint are saved, and the fingerprint goes on Solana as a memo.
4. **Draw.** The drand round named when the gift opened is fetched, its signature is checked, and `shared/draw.ts` turns it into an entry.
5. **Pay.** The signer re-checks the whole draw, simulates, saves the signed payment, and only then sends it. It is marked paid after Solana finalises it and the amount and wallet match.

## Differences from the brief

- **Holders only.** The brief asks for free entry open to everyone. The owner chose holders only. The legal risk is described in `docs/LAUNCH.md`, and the "Who can enter" setting switches it back.
- **Vercel and Supabase** instead of Cloudflare. Cloudflare Turnstile is supported and optional.
- **Creator fees:** made for either route, the fund wallet as creator or a 100% fee-sharing split.

## Credits

Earth maps: Solar System Scope, CC BY 4.0, via three.js. Time zones: IANA tzdata, and timezone-boundary-builder (ODbL, © OpenStreetMap contributors). Font: Mona Sans, OFL.
