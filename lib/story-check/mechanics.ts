/**
 * Whole-story check, part one: faults that can be proven without a model.
 * Each edit is put into its paragraph and the result is read for the faults
 * that reached the author in a real tracked-changes file: a sentence left
 * beside its own replacement, colliding punctuation, a new dash, and straight
 * quotation marks in a book set with curly ones. Pure.
 */

import { findFlexible } from "../docx-track-changes.ts";
import { paragraphsOf } from "../finish-pass/change-log.ts";

export interface PlacedEdit {
  /** 1-based paragraph number, or null when the passage is not in the draft. */
  paragraph: number | null;
  /** The paragraph as it stands, and as it would read with the edit in place. */
  before: string;
  after: string;
}

/** Curly quotes when the draft uses them, so an edit never mixes the two styles. */
export function matchQuoteStyle(after: string, draftText: string): string {
  const curly = (draftText.match(/[“”‘’]/g) ?? []).length;
  const straight = (draftText.match(/["']/g) ?? []).length;
  if (curly <= straight) return after;
  return after
    .replace(/(^|[\s([{“‘])"/g, "$1“")
    .replace(/"/g, "”")
    .replace(/(^|[\s([{“])'(?=(?:em|til|tis|twas|cause|bout|round|\d0s)\b)/gi, "$1’")
    .replace(/(^|[\s([{“])'/g, "$1‘")
    .replace(/'/g, "’");
}

/** Put one edit into the draft's paragraph. */
export function placeEdit(paras: readonly string[], before: string, after: string): PlacedEdit {
  for (let i = 0; i < paras.length; i++) {
    const p = paras[i]!;
    const hit = findFlexible(p, before);
    if (hit) return { paragraph: i + 1, before: p, after: p.slice(0, hit[0]) + after + p.slice(hit[1]) };
  }
  return { paragraph: null, before, after };
}

function words(s: string): string[] {
  return s
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .match(/[a-z0-9][a-z0-9']*/g) ?? [];
}

function sentences(s: string): string[] {
  return s
    .split(/(?<=[.!?…][”"’')]*)\s+|(?<=,[”"])\s+/)
    .map((x) => words(x).join(" "))
    .filter((x) => x.split(" ").length >= 4);
}

/** A sentence of four or more words that the edit makes the page say more times than before. */
export function repeatedSentence(before: string, after: string): string | null {
  const count = (list: string[], s: string) => list.filter((x) => x === s).length;
  const b = sentences(before);
  const a = sentences(after);
  return a.find((s) => count(a, s) > 1 && count(a, s) > count(b, s)) ?? null;
}

const COLLISIONS = /[.,;:!?][”"’']?[,;:]|,[”"’']?\.(?!\.)|[,;:]{2,}|(?<!\.)\.\.(?!\.)|[”"]{2,}|\s[,.;:!?](?!\.)/g;

/** Punctuation the edit made collide, such as a period followed by a comma. */
export function brokenPunctuation(before: string, after: string): string | null {
  const had = new Set(before.match(COLLISIONS) ?? []);
  return (after.match(COLLISIONS) ?? []).find((m) => !had.has(m)) ?? null;
}

/**
 * Why an edit cannot go in as written, or null. `paras` is the current draft.
 * The neighboring paragraphs are included, so repeating the next line counts.
 */
export function mechanicalFault(
  paras: readonly string[],
  before: string,
  after: string,
): { paragraph: number | null; why: string } | null {
  const placed = placeEdit(paras, before, after);
  if (placed.paragraph === null) {
    // Passages can run across paragraphs; the Word writer reports those itself.
    return null;
  }
  const i = placed.paragraph - 1;
  const near = [paras[i - 1], paras[i + 1]].filter(Boolean).join("\n");
  const twice = repeatedSentence(`${placed.before}\n${near}`, `${placed.after}\n${near}`);
  if (twice) {
    return { paragraph: placed.paragraph, why: `The passage would say "${twice}" twice. Old wording is left beside the new.` };
  }
  const clash = brokenPunctuation(placed.before, placed.after);
  if (clash) {
    return { paragraph: placed.paragraph, why: `The punctuation would collide where the new wording meets the old ("${clash.trim()}").` };
  }
  if (/[–—]|\s--\s/.test(after) && !/[–—]|\s--\s/.test(before)) {
    return { paragraph: placed.paragraph, why: "The new wording adds a dash, which this house never uses." };
  }
  return null;
}

export { paragraphsOf };
