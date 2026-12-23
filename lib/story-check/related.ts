/**
 * Every other place in the book that touches the same fact.
 *
 * A change to one line is wrong when a line elsewhere still says the old
 * thing. This search needs no model and no decisions ledger: it finds the
 * paragraphs that share the passage's uncommon words, so whoever judges or
 * writes an edit has them in view. Pure.
 */

import { looseKey } from "../humanizer/humanizer.ts";

export interface RelatedParagraph {
  /** 1-based, as in the numbered manuscript. */
  paragraph: number;
  text: string;
}

const COMMON = new Set(
  "the and but for with that this from into was were his her him she they them their you your not had has have are its out then than when who what where which said one all any can will would could just like over back down off about after before more there here been did does it's he's she's i'm don't didn't wasn't".split(" "),
);

function words(s: string): Set<string> {
  return new Set(
    (looseKey(s).toLowerCase().match(/[a-z0-9][a-z0-9']{2,}/g) ?? []).map((w) => w.replace(/'s$/, "")).filter((w) => !COMMON.has(w)),
  );
}

/** Paragraphs that must share at least this many uncommon words with the passage. */
const MIN_SHARED = 2;

/**
 * The paragraphs closest to these passages, best first. `skip` holds 1-based
 * paragraph numbers to leave out, such as the passage's own. A word counts for
 * more the fewer paragraphs use it, so a character named on every page does
 * not drown out the one other mention of a town.
 */
export function relatedParagraphs(
  paras: readonly string[],
  passages: readonly string[],
  opts: { max?: number; skip?: readonly number[] } = {},
): RelatedParagraph[] {
  const want = new Set(passages.flatMap((p) => [...words(p)]));
  if (!want.size) return [];
  const skip = new Set(opts.skip ?? []);
  const bags = paras.map(words);
  const freq = new Map<string, number>();
  for (const b of bags) for (const w of b) if (want.has(w)) freq.set(w, (freq.get(w) ?? 0) + 1);
  return bags
    .map((b, i) => {
      let score = 0;
      let shared = 0;
      for (const w of want) {
        if (!b.has(w)) continue;
        shared++;
        score += Math.log(1 + paras.length / freq.get(w)!);
      }
      return { i, shared, score: score / Math.sqrt(12 + b.size) };
    })
    .filter((x) => x.shared >= MIN_SHARED && !skip.has(x.i + 1))
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .slice(0, opts.max ?? 8)
    .map((x) => ({ paragraph: x.i + 1, text: paras[x.i]! }));
}

/** 1-based number of the first paragraph holding the passage, or null. */
export function paragraphOf(paras: readonly string[], passage: string): number | null {
  const q = looseKey(passage).toLowerCase();
  if (!q) return null;
  const i = paras.findIndex((p) => looseKey(p).toLowerCase().includes(q));
  return i >= 0 ? i + 1 : null;
}
