/**
 * Keeps one edit per passage. Two experts often flag the same sentence, or
 * one expert's passage sits inside another's. Applying both would repeat or
 * scramble the change, so only one chosen edit may cover any passage.
 */

import { looseKey } from "@/lib/humanizer/humanizer.ts";

function norm(s: string): string {
  return looseKey(s).toLowerCase();
}

function sentences(s: string): string[] {
  return norm(s)
    .split(/(?<=[.!?]["')\]]?)\s+/)
    .map((x) => x.trim())
    .filter((x) => x.length >= 25);
}

/** True when two quoted passages cover the same words: equal, nested, or sharing a full sentence. */
export function passagesOverlap(a: string, b: string): boolean {
  const x = norm(a);
  const y = norm(b);
  if (!x || !y) return false;
  if (x === y || x.includes(y) || y.includes(x)) return true;
  const ys = new Set(sentences(b));
  return sentences(a).some((s) => ys.has(s));
}

/** True when the passage still appears in the draft text (quotes and spacing ignored). */
export function passageInDraft(passage: string, draftText: string): boolean {
  const p = norm(passage);
  return p.length > 0 && norm(draftText).includes(p);
}

/**
 * Keep the most recently chosen edit for each passage. Input is in the order
 * chosen; output keeps that order. Edits dropped for overlap are returned
 * separately with the edit that took their place.
 */
export function dedupeChoices<T extends { before_text: string }>(
  choices: readonly T[],
): { kept: T[]; dropped: Array<{ choice: T; keptInstead: T }> } {
  const kept: T[] = [];
  const dropped: Array<{ choice: T; keptInstead: T }> = [];
  for (let i = choices.length - 1; i >= 0; i--) {
    const c = choices[i]!;
    const winner = kept.find((k) => passagesOverlap(k.before_text, c.before_text));
    if (winner) dropped.push({ choice: c, keptInstead: winner });
    else kept.push(c);
  }
  return { kept: kept.reverse(), dropped: dropped.reverse() };
}
