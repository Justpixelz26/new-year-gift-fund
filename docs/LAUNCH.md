# Launch checklist

`[VERIFY]` marks what nobody has confirmed yet.

## 1. Before any real gift

- [ ] **[VERIFY] The official rules are checked**, ideally by a lawyer who does sweepstakes. Entry is free and open to everyone with equal odds, which is what Washington's Gambling Commission asks for. Don't switch to holders only: a random prize that people must buy into can be an illegal lottery.
- [ ] **[VERIFY] A sponsor name and contact** that can be public. Washington also expects a name, an address and a way to ask for the winners list. Its guidance says only businesses can run these promotions, not individuals.
- [ ] **[VERIFY] Blocked places** in `shared/config.ts`, sanctions screening of winning wallets (not built), taxes and winner reporting.
- [ ] **[VERIFY] New York and Florida** have extra rules once total prizes pass $5,000.

## 2. Accounts (all have free plans)

GitHub, Vercel, Supabase, Helius. Cloudflare Turnstile is required, because free entry without a robot check could be scripted. Vercel's free plan is for non-commercial use. [VERIFY] which plan the account is on.

## 3. Treasury

1. Make a new, empty wallet in Phantom that is used for nothing else. Back it up.
2. In Vercel, add its private key as `TREASURY_SECRET_KEY`, type Sensitive. Never paste it into a chat, a file or GitHub.
3. Send it about 0.03 SOL for the first network costs. That is a real cost, as is creating the coin.
4. In `/admin`, set the gift fund wallet to its public address. The site refuses to run if the two don't match.

## 4. Coin and fees

1. Launch a normal SOL-paired coin on Pump.fun. Do not turn on holder rewards: those fees never reach the fund.
2. Send 100% of creator fees to the gift fund wallet, either at creation or through fee sharing. **Fee sharing locks for good on the first save.** Check the address twice.
3. In `/admin`, set the coin address. The page must say "all go to the gift fund".
4. Run the Check workflow on GitHub with the coin and treasury addresses. It is read-only.

## 5. Go live

- [ ] `SOLANA_RPC_URL` is a Helius URL
- [ ] `SITE_ORIGIN` is the final domain, and the schedule in the database points to it
- [ ] Both boxes above are ticked in `/admin`, then `LIVE_PAYOUTS=true` and redeploy
- [ ] Watch the first gift from opening to payment, and compare it on Solscan
- [ ] `/admin` shows no failed jobs

To stop: "Pause new gifts and payments" in `/admin`. Draws already locked still finish, but nothing is paid until you resume.

## Costs

About 0.000005 to 0.00003 SOL per transaction, covered by the 0.02 SOL reserve. Vercel, Supabase and Helius free plans have limits. [VERIFY] them against real traffic after launch: the job runs 43,200 times a month.
