# Check a drawing yourself

The site's "Verify drawing" button does this in your browser. To do it independently:

1. Get the public data: `https://<site>/api/drawing?id=<gift number>`.
2. **List.** Sort the wallets in byte order. Join them with newlines after two header lines, and end with a newline:
   `nygf-select-v1\ndrawing:<id>\n<wallet>\n<wallet>\n…\n`. Its SHA-256 must equal `commitment`. The memo transaction on Solana holds the same value, with a time before the draw.
3. **Randomness.** Get the round from any drand server: `https://api.drand.sh/52db9ba70e0cc0f6eaf7803dd07447a1f5477735fd3f661792ba94600c84e971/public/<round>`. The signature must match. The randomness is its SHA-256.
4. **Selection.** Hash `nygf-select-v1|<id>|<commitment>|` + the 32 randomness bytes + `|0` with SHA-256 and read it as a whole number *v*. With *n* entries, if *v* is at or above the largest multiple of *n* below 2^256, try again with `|1`, then `|2`. The winner is entry *v mod n*, counting from 0.
5. **Payment.** Open the payment on Solscan and compare the wallet and amount.

Or run `npm run verify -- https://<site> <gift number>`.
