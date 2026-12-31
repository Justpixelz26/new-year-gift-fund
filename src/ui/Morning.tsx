import { BLOCKED_COUNTRIES, coins, sol } from "../../shared/config";
import { DRAND } from "../../shared/draw-info";
import type { Fund } from "../api";
import { SITE } from "../../shared/config";
import { VERSION, solscan } from "../lib";

const COUNTRY: Record<string, string> = { CU: "Cuba", IR: "Iran", KP: "North Korea", SY: "Syria" };
const PROGRAMS: [string, string][] = [["Pump.fun", "6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P"], ["PumpSwap", "pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA"], ["Pump.fun fee sharing", "pfeeUxB6jkeY1Hxd7CsFCAjcbHA9rWtchMGdZ6VojVZ"]];

export function Morning({ fund }: { fund: Fund | null }) {
  const holders = fund?.policy === "holders", min = `${coins(fund?.holderMinimum ?? "100000000000")} ${SITE.ticker}`, win = fund?.windowMinutes ?? 60, hour = win % 60 === 0 ? `${win / 60} hour${win === 60 ? "" : "s"}` : `${win} minutes`, reserve = sol(fund?.feeReserve ?? "20000000");
  return (
    <section id="morning" className="morning">
      <div className="dawn" aria-hidden="true" />
      <div id="daylight" className="light">
        <div className="col">
          <h2>What happens to the money</h2>
          <div className="steps">
            <div><h3>Collecting</h3><p>Trades pay a creator fee. It builds up in Pump.fun's vaults, before and after the coin graduates, and a scheduled job moves it to the gift fund wallet every few minutes once there's enough to be worth the network cost.</p></div>
            <div><h3>Sizing</h3><p>The gift depends on what's free to spend when it opens. Announced gifts, uncollected fees and the {reserve} SOL kept for network costs don't count. Once announced, a gift's size never changes.</p></div>
            <div><h3>Drawing</h3><p>When entry closes, the list of wallets is locked and its fingerprint is published. Minutes later, drand releases a random number that nobody could know in advance. A fixed formula turns it into one entry, with the same odds for each.</p></div>
            <div><h3>Paying</h3><p>The SOL is sent to the winning wallet automatically. A gift only shows as paid once Solana has finalised the payment and the amount and wallet have been checked.</p></div>
          </div>

          <h2>What the owner can and can't do</h2>
          <div className="can">
            <div><h3>Can</h3><ul><li>Pause new gifts and payments</li><li>Change sizes and entry times for gifts that haven't been announced</li><li>Set the coin and wallet addresses</li></ul></div>
            <div><h3>Can't, from this site</h3><ul><li>Pick or change a winner</li><li>Edit a locked entry list or redo a draw</li><li>Change a gift after it's announced</li><li>Withdraw from the fund</li></ul></div>
          </div>
          <p className="aside">One thing to know: automatic payments need a key held on the server. Whoever controls that key could move the fund outside this site. That's why the wallet is public and kept small by giving often. Pump.fun can also redirect a coin's fees through its own takeover process.</p>

          <h2>Questions</h2>
          <div className="faq">
            <details><summary>Who can enter?</summary><p>{holders ? "Anyone 18 or older who holds the coin when they enter and when entry closes, and who is allowed to where they live. Any amount counts." : `Anyone 18 or older who is allowed to where they live. Sign up free once and you're in for every gift. Wallets holding ${min} or more are entered automatically.`}</p></details>
            <details><summary>Does owning the coin help?</summary><p>Not with your odds. Holding {min} only saves you the sign-up. One wallet is one entry however you got in, buying more doesn't add entries, and each entry has the same chance.</p></details>
            <details><summary>When is the next gift?</summary><p>When the fund can cover one. Gifts come from real trading fees, so there are no guaranteed dates. On New Year's Eve, gifts are tied to midnights. After that, each one stays open for {hour}.</p></details>
            <details><summary>Can one person use many wallets?</summary><p>Some may try. {holders ? "Each wallet has to hold the coin, and sign-ups are rate limited, but" : "Sign-ups have a robot check and a limit for each connection, and automatic entry needs a minimum holding, but"} a wallet doesn't prove who someone is and we don't claim to stop it completely.</p></details>
            <details><summary>How do I leave?</summary><p>Connect your wallet under "Enter" and choose "Take my wallet out". It counts for every gift whose list isn't locked yet, even if you hold the coin.</p></details>
            <details><summary>What do winners have to do?</summary><p>Nothing, and there's nothing to pay. Anyone asking a winner for a fee, a key or a seed phrase is a scammer.</p></details>
            <details><summary>Are the fireworks real footage?</summary><p>No. They're drawn live by this site at the real moment each place enters 2027.</p></details>
          </div>

          <h2 id="rules">Official rules</h2>
          <div className="rules">
            <p><strong>Sponsor.</strong> {fund?.sponsor ? <>{fund.sponsor.name}. Contact: {fund.sponsor.contact?.startsWith("@") ? <a href={`https://x.com/${fund.sponsor.contact.slice(1)}`} target="_blank" rel="noreferrer">{fund.sponsor.contact} on X</a> : fund.sponsor.contact}.</> : "The sponsor's name and contact will be published here before the first gift opens."}</p>
            <p><strong>Who can enter.</strong> {holders ? "People aged 18 or older whose wallet holds any amount of the coin when they enter and when entry closes. The coin has to be in the wallet's standard token account." : "No purchase is necessary, and buying the coin doesn't improve your odds: the free sign-up gives the same single entry. Open worldwide to people aged 18 or older."} Not open to people in {BLOCKED_COUNTRIES.map((c) => COUNTRY[c]).join(", ")} or the occupied regions of Ukraine, to anyone under US sanctions, or anywhere this giveaway isn't allowed. The sponsor's own wallets and the gift fund can't win. Void where prohibited.</p>
            <p><strong>How to enter.</strong> {holders ? "Connect a Solana wallet, sign the free message and accept these rules once." : `There are two ways, and both give one entry in each gift. Free: connect a Solana wallet, sign the free message and accept these rules once. Automatic: hold ${min} or more in your wallet when a gift's entry closes.`} A sign-up counts for every gift whose entry closes after it, until you take your wallet out. One entry per person for each gift. If you hold the coin and aren't allowed to take part, or don't want to, take your wallet out on this page. If the holder list can't be read right at closing, the last one saved in the 20 minutes before is used.</p>
            <p><strong>Gifts.</strong> SOL, in the size shown when the gift opens. No substitutes. The dollar value shown is an estimate at the time. Odds depend on the number of eligible entries.</p>
            <p><strong>Selection.</strong> By the public formula and the drand round named when the gift opens. The result is final and can't be redrawn. Winners don't need to be present. The winning wallet is shown on this page right after the draw, and the full list of winners stays under Results.</p>
            <p><strong>If a draw can't happen.</strong> A gift is cancelled, and its SOL returns to the fund, only if nobody eligible entered or the entry list couldn't be published before the randomness. If randomness or Solana is late, the draw or payment waits and then continues.</p>
            <p><strong>Payment.</strong> Sent to the winning wallet, normally within minutes. The winner covers any tax they owe.</p>
            <p><strong>Privacy.</strong> Wallet addresses of entrants are published so anyone can check the draw. If you sign up, we keep a record of your consent and country, and don't publish it. If you win, your wallet address and the gift amount are shown on this site and on the livestream.</p>
            <p><strong>Changes.</strong> New rules only apply to gifts opened after them. This is version {fund?.rulesVersion ?? "2026-12-31"}.</p>
          </div>

          <h2>Addresses</h2>
          <ul className="addr">
            {fund?.mint && <li><span>Coin</span><a href={solscan("token", fund.mint)} target="_blank" rel="noreferrer">{fund.mint}</a></li>}
            {fund?.treasury && <li><span>Gift fund wallet</span><a href={solscan("account", fund.treasury)} target="_blank" rel="noreferrer">{fund.treasury}</a></li>}
            {PROGRAMS.map(([n, a]) => <li key={a}><span>{n}</span><a href={solscan("account", a)} target="_blank" rel="noreferrer">{a}</a></li>)}
            <li><span>drand {DRAND.name}</span><a href={`https://api.drand.sh/${DRAND.chain}/info`} target="_blank" rel="noreferrer">{DRAND.chain}</a></li>
          </ul>
          <footer>
            <p>{SITE.name} (${SITE.ticker}) is a memecoin on Solana. Follow it at <a href={`https://x.com/${SITE.x}`} target="_blank" rel="noreferrer">@{SITE.x}</a>. It isn't connected to the Midnight Network or its NIGHT token.</p>
            <p>Earth maps from NASA and <a href="https://www.solarsystemscope.com/textures/" target="_blank" rel="noreferrer">Solar System Scope</a> (CC BY 4.0). Time zones from IANA {VERSION.tzdata} and <a href="https://github.com/evansiroky/timezone-boundary-builder" target="_blank" rel="noreferrer">timezone-boundary-builder</a>, © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap contributors</a> (ODbL).</p>
          </footer>
        </div>
      </div>
    </section>
  );
}
