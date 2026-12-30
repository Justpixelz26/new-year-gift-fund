/** The whole selection, start to finish. The server uses this file to pick a recipient and the
 *  Verify Drawing window runs the very same file in the visitor's browser to check it. */
import { bls12_381 } from "@noble/curves/bls12-381.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, concatBytes, hexToBytes, utf8ToBytes } from "@noble/hashes/utils.js";

import { DRAND } from "./draw-info.js";
export { DRAND };
export const ALGORITHM = "nygf-select-v1";

/** First round published at or after a moment (Unix seconds). */
export const roundAt = (unix: number) => Math.ceil((unix - DRAND.genesis) / DRAND.period) + 1;
export const timeOfRound = (round: number) => DRAND.genesis + (round - 1) * DRAND.period;

/** Unique wallets in plain byte order. Order of arrival can't matter. */
export const canonicalList = (wallets: string[]) => [...new Set(wallets)].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

/** SHA-256 over the drawing number and the sorted list, one wallet per line. */
export const commitmentOf = (drawingId: number | string, list: string[]) =>
  bytesToHex(sha256(utf8ToBytes(`${ALGORITHM}\ndrawing:${drawingId}\n${list.join("\n")}\n`)));

/** Checks the League of Entropy's signature on a round and returns its randomness. Throws if it isn't genuine. */
export function verifyBeacon(round: number, signatureHex: string): string {
  const msg = new Uint8Array(8);
  new DataView(msg.buffer).setBigUint64(0, BigInt(round));
  const sig = hexToBytes(signatureHex);
  const s = bls12_381.shortSignatures;
  let ok = false;
  try {
    ok = s.verify(sig, s.hash(sha256(msg), "BLS_SIG_BLS12381G1_XMD:SHA-256_SSWU_RO_NUL_"), hexToBytes(DRAND.publicKey));
  } catch {
    ok = false;
  }
  if (!ok) throw new Error(`Randomness for round ${round} has an invalid signature`);
  return bytesToHex(sha256(sig));
}

/** Maps randomness to an index with exactly equal odds. Values that would favour early entries are thrown away and hashed again. */
export function selectIndex(drawingId: number | string, commitment: string, randomness: string, count: number): number {
  if (!Number.isInteger(count) || count < 1) throw new Error("No entries");
  const n = BigInt(count);
  const space = 1n << 256n;
  const limit = space - (space % n);
  for (let i = 0; ; i++) {
    const h = sha256(concatBytes(utf8ToBytes(`${ALGORITHM}|${drawingId}|${commitment}|`), hexToBytes(randomness), utf8ToBytes(`|${i}`)));
    const v = BigInt("0x" + bytesToHex(h));
    if (v < limit) return Number(v % n);
  }
}

export type PublishedDrawing = {
  id: number; drandRound: number; entries: string[]; commitment: string; drandSignature: string; winnerIndex: number; winner: string;
};
export type Check = { label: string; ok: boolean; detail: string };

/** Re-runs a finished drawing from its published data. */
export function verifyDrawing(d: PublishedDrawing): Check[] {
  const list = canonicalList(d.entries);
  const commitment = commitmentOf(d.id, list);
  const out: Check[] = [
    { label: "Entry list matches the fingerprint published before the draw", ok: commitment === d.commitment && list.length === d.entries.length, detail: commitment },
  ];
  let randomness = "";
  try {
    randomness = verifyBeacon(d.drandRound, d.drandSignature);
    out.push({ label: `Randomness for round ${d.drandRound} is signed by drand`, ok: true, detail: randomness });
  } catch (e) {
    out.push({ label: `Randomness for round ${d.drandRound} is signed by drand`, ok: false, detail: (e as Error).message });
    return out;
  }
  const i = selectIndex(d.id, commitment, randomness, list.length);
  out.push({ label: `The formula picks entry ${i + 1} of ${list.length}`, ok: i === d.winnerIndex && list[i] === d.winner, detail: list[i] });
  return out;
}
