# Security

An AI review and a test suite are not a professional audit. Get one before the fund holds an amount you can't afford to lose.

## The main risk: a hot wallet

Automatic payments need a key on the server. Every limit below is enforced by our code, so **anyone who gets the key itself can skip all of them and empty the wallet.** What limits the damage: the wallet is used for nothing else, gifts go out often so it stays small, and the key exists only as a Sensitive variable in Vercel and in your own backup. Whoever controls the Vercel account or can push code to `main` controls the fund. Turn on two-factor sign-in for Vercel, GitHub and Supabase.

## What the signer allows

It can only be reached from inside `Engine.pay`, which takes a drawing and no address or amount. Before signing it requires: live payouts on, not paused, signer equals treasury, amount at most 2 SOL, a full re-run of the draw that matches, a normal wallet as recipient, enough balance with fees, and a clean simulation. No web address signs or sends anything on request.

## Paying exactly once

- The signed payment is stored before it is sent. A crash leaves a record of exactly what to look for.
- A unique index allows one live payment per gift.
- An unclear payment is sent again as the *same* transaction, which can only land once.
- A new payment is only made after the old one failed on-chain, or its blockhash is dead and finalised history doesn't know it. Even then the wallet's own history is searched for the gift's memo first.

## Drawings

Database triggers block changes to an announced gift, a locked list, a drawn result or a finished gift. The app's login can't remove those triggers. **The database owner could.** The fingerprint memo on Solana, and the public list, are what make that detectable.

## Known limits

- The message filter blocks links, coins, addresses and slur lists in about 25 languages. It will miss some things and block some innocent ones. Someone should watch the stream.
- One person can use many wallets. Turnstile and a limit of 5 entries per connection for each gift slow this down but don't stop someone with many connections.
- Pump.fun can redirect a coin's fees through its own takeover process. The engine checks the route before opening each gift and stops if it changed.
- The database connection is encrypted, but the server doesn't check Supabase's certificate authority.
- Winning wallets aren't screened against sanctions lists.
- A delay of more than about four minutes in the scheduler at the wrong moment voids that gift, by the published rules. Its SOL stays in the fund.
- The collection job counts a Pump.fun fee claim by the program's log names. If Pump.fun renames them, fees show as "Deposit" until updated.

## Not tested here

Real mainnet payments and fee collection. They need the real coin, wallet and your approval.
