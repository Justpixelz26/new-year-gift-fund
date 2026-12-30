/** Decides if a community message may go on stream. It leans strict: a lost message costs little, a bad one airs live. */
import { createRequire } from "node:module";
import { RegExpMatcher, englishDataset, englishRecommendedTransformers } from "obscenity";
const require = createRequire(import.meta.url);
const lists = require("naughty-words") as Record<string, string[]>;

export const NAME_MAX = 24, BODY_MAX = 100;
const NO_SPACES = new Set(["ja", "zh", "th", "ko"]); // Languages where words run together, so match anywhere
const plainText = (s: string) => s.toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "");
const words = new Set<string>(), phrases: string[] = [], runs: string[] = [];
for (const [lang, list] of Object.entries(lists)) {
  if (!Array.isArray(list) || lang === "tlh" || lang === "kab" || lang === "eo") continue;
  for (const raw of list) {
    const w = plainText(String(raw)).trim();
    if (NO_SPACES.has(lang) && !/^[a-z0-9 ]+$/.test(w)) { if (w.length > 1) runs.push(w); }
    else if (w.includes(" ")) phrases.push(` ${w} `);
    else if (w.length > 2) words.add(w);
  }
}
for (const w of ["nazi", "nazis", "hitler", "heil", "kkk", "isis", "1488", "kys", "rape", "rapist", "raped", "suicide", "murder", "terrorist", "jihad", "genocide", "pedo", "pedophile", "onlyfans", "porn", "cocaine", "meth", "heroin"]) words.add(w);
for (const p of ["kill yourself", "kill all", "kill them", "death to", "white power", "gas the", "go die", "hang yourself", "bomb threat"]) phrases.push(` ${p} `);
const matcher = new RegExpMatcher({ ...englishDataset.build(), ...englishRecommendedTransformers });
const LEET: Record<string, string> = { "0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "7": "t", "@": "a", "$": "s", "!": "i" };

const LINK = /https?|www\.|\b[\p{L}\p{N}-]{2,}\s*(?:\.|\(dot\)|\bdot\b)\s*(?:com|net|org|io|fun|xyz|gg|me|app|co|ru|cn|info|biz|site|online|shop|live|link|ly|tv|ai|sol|eth|dev|finance|money|vip|club|pro|top)\b/iu;
const PROMO = /\b(?:t\.?me|telegram|whats\s?app|discord|dm me|dms? open|airdrops?|presale|pre-sale|giveaways?|contract address|buy now|ape in|\d{2,}x|to the moon|moonshot|pumps?|dumps?|rugs?|rugged|scams?|free sol|send sol|seed phrase|private key|ca:)\b/iu;
const FAKE = /\b(?:admin|administrator|official|moderator|mod|support|staff|team|dev|developer|founder|owner|pump\.?fun|phantom|solana foundation|gift fund|winner|you won)\b/iu;

export function tidy(raw: unknown): string {
  return typeof raw === "string" ? raw.normalize("NFKC").replace(/[\p{Cc}\p{Cf}\p{Co}\p{Cn}]/gu, (c) => (/\s/.test(c) ? " " : c === "\u200d" ? c : "")).replace(/\s+/g, " ").trim() : "";
}
/** Returns why it can't be shown, in words the sender can act on. Null means it's fine. */
export function problem(name: string, body: string): string | null {
  if ([...name].length < 2 || [...name].length > NAME_MAX) return `Use a name of 2 to ${NAME_MAX} characters.`;
  if ([...body].length < 2 || [...body].length > BODY_MAX) return `Keep the message between 2 and ${BODY_MAX} characters.`;
  const all = `${name} ${body}`;
  if (!/^[\p{L}\p{M}\p{N}\p{P}\p{Zs}\p{Extended_Pictographic}\p{Emoji_Component}+=<>~^|`€£¥]*$/u.test(all) || /\p{M}{4,}/u.test(all)) return "Some of those characters can't be shown on stream.";
  if (!/\p{L}/u.test(name) || !/[\p{L}\p{Extended_Pictographic}]/u.test(body)) return "Write a few words.";
  if (LINK.test(all) || /@[\p{L}\p{N}_]{2,}/u.test(all)) return "Links and account names can't go on stream.";
  if (/\$\s*\p{L}{2,}/u.test(all) || /[1-9A-HJ-NP-Za-km-z]{25,}|0x[0-9a-f]{8,}/i.test(all) || PROMO.test(all)) return "Keep it to New Year's wishes. Coins, addresses and promotions can't go on stream.";
  if ((all.match(/\p{N}/gu) ?? []).length > 8) return "Long numbers can't go on stream.";
  if (FAKE.test(name)) return "Pick a different name. That one could be mistaken for the site or its staff.";
  const soft = plainText(all), leet = soft.replace(/[01345 7@$!]/g, (c) => LEET[c] ?? c), joined = leet.replace(/(?<=(?:^|\s)\p{L})[\s.*_-]+(?=\p{L}(?:\s|$|[.*_-]))/gu, "");
  for (const t of [soft, leet, joined]) {
    const tokens = t.split(/[^\p{L}\p{N}]+/u).filter(Boolean), line = ` ${tokens.join(" ")} `;
    if (tokens.some((x) => words.has(x) || words.has(x.replace(/(.)\1+/gu, "$1")) || words.has(x.replace(/(.)\1{2,}/gu, "$1$1"))) || phrases.some((p) => line.includes(p))) return "That wording can't go on stream.";
  }
  if (runs.some((r) => soft.includes(r)) || matcher.hasMatch(all) || matcher.hasMatch(joined)) return "That wording can't go on stream.";
  if (/(.)\1{7,}/u.test(body) || (body.length > 14 && /^[^\p{Ll}]*$/u.test(body) && /\p{Lu}{8,}/u.test(body.replace(/\s/g, "")))) return "Try it without all capitals or repeated letters.";
  return null;
}
