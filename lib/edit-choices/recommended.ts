/**
 * The recommended option on a finding (Expert Report Standard section 2:
 * every multi-option finding marks one option as recommended).
 *
 * Experts list their recommended rewrite first. A finding may also name its
 * recommended option explicitly with `recommended_alternative` (a zero-based
 * index into its suggested alternatives); that wins when it points at a real,
 * usable option. Notes ("Note: ...") are never recommended edits.
 */

import { passageInDraft } from "./overlap.ts";

export interface RecommendableFinding {
  suggested_alternatives?: string[] | null;
  recommended_alternative?: number | null;
}

export function isNoteAlternative(alternative: string): boolean {
  return /^note:/i.test(alternative.trim());
}

/** The alternatives a finding shows the author, in order (blank entries dropped). */
export function shownAlternatives(finding: RecommendableFinding): string[] {
  return (finding.suggested_alternatives ?? []).filter((a) => typeof a === "string" && a.trim());
}

/**
 * Index (into shownAlternatives) of the recommended option, or null when the
 * finding has no usable edit to recommend.
 */
export function recommendedIndex(finding: RecommendableFinding): number | null {
  const alternatives = shownAlternatives(finding);
  const named = finding.recommended_alternative;
  if (
    typeof named === "number" &&
    Number.isInteger(named) &&
    named >= 0 &&
    named < alternatives.length &&
    !isNoteAlternative(alternatives[named]!)
  ) {
    return named;
  }
  const first = alternatives.findIndex((a) => !isNoteAlternative(a));
  return first >= 0 ? first : null;
}

/** The recommended option's text, or null. "[CUT]" means cut the passage. */
export function recommendedAlternative(finding: RecommendableFinding): string | null {
  const i = recommendedIndex(finding);
  return i === null ? null : shownAlternatives(finding)[i]!;
}

/**
 * True when an edit is already in the draft: the replacement text is there
 * and the edit only adds to the passage it quotes (BEFORE sits inside AFTER).
 * Applying such an edit again would repeat the added words.
 */
export function editAlreadyInDraft(before: string, after: string, draftText: string): boolean {
  const b = before.trim();
  const a = after.trim();
  if (!b || !a || a === b || a === "[CUT]") return false;
  const norm = (s: string) => s.replace(/\s+/g, " ").toLowerCase();
  if (!norm(a).includes(norm(b))) return false;
  return passageInDraft(a, draftText);
}
