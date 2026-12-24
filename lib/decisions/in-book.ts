/**
 * When an accepted edit may be written to the decisions ledger.
 *
 * Accepting an edit puts it on the chosen edits list. The whole-story check can
 * still hold it back, another edit can replace it, or the author can leave it
 * out in Word. If the ledger were written on acceptance it would say the author
 * settled on wording that is not in the book. So an accepted edit waits, and is
 * written only once the edit is in a saved or uploaded draft. Pure.
 */

import { looseKey } from "../humanizer/humanizer.ts";
import { isNoteAlternative } from "../edit-choices/recommended.ts";
import { passagesOverlap } from "../edit-choices/overlap.ts";
import type { Decision, DecisionRecord } from "./decisions.ts";

export interface ListedEdit {
  expert_key: string;
  finding_id: string;
  finding_title: string | null;
  before_text: string;
  /** Empty when the passage is cut. */
  after_text: string;
}

const norm = (s: string | null | undefined) => looseKey(s ?? "").toLowerCase();
const isCut = (s: string | null | undefined) => ["", "[cut]"].includes(norm(s));

/** An acceptance that stands for new wording. Rejections, notes and "I will revise it by hand" change no text here. */
export function waitsForBook(decision: Decision, chosenText: string | null | undefined): boolean {
  if (decision !== "accepted" && decision !== "accepted_modified") return false;
  return !!chosenText?.trim() && !isNoteAlternative(chosenText);
}

/** Whether a draft shows this edit as made. When the draft does not prove it, the answer is no. */
export function editIsInDraft(edit: Pick<ListedEdit, "before_text" | "after_text">, draftText: string): boolean {
  const draft = norm(draftText);
  const before = norm(edit.before_text);
  if (!draft || !before) return false;
  if (isCut(edit.after_text)) return !draft.includes(before);
  const after = norm(edit.after_text);
  if (after === before || !draft.includes(after)) return false;
  // An edit that only adds words still contains the old passage.
  return after.includes(before) || !draft.includes(before);
}

function standsFor(d: DecisionRecord, e: ListedEdit): boolean {
  const overlaps = !!d.excerpt && passagesOverlap(d.excerpt, e.before_text);
  if (d.expert_key === e.expert_key && norm(d.finding_title) === norm(e.finding_title?.slice(0, 500))) {
    if (overlaps || d.finding_id === e.finding_id) return true;
  }
  // One edit can answer several findings; each was recorded with the same new wording.
  if (isCut(e.after_text)) return isCut(d.chosen_text) && overlaps;
  return norm(d.chosen_text) === norm(e.after_text.slice(0, 4000));
}

/** The acceptances whose edits are all in the book. One with an edit still waiting is left for later. */
export function acceptancesNowInBook(
  decisions: Iterable<DecisionRecord>,
  inBook: readonly ListedEdit[],
  waiting: readonly ListedEdit[],
): DecisionRecord[] {
  return [...decisions].filter(
    (d) =>
      waitsForBook(d.decision, d.chosen_text) &&
      inBook.some((e) => standsFor(d, e)) &&
      !waiting.some((e) => standsFor(d, e)),
  );
}

/** Book title without the version suffix or the tag an exported file carries, e.g. "Price of Redemption". */
export function bookTitleOf(title: string): string {
  return title.replace(/_/g, " ").replace(/\s*-\s*Galleywright tracked changes[\s\S]*$/i, "").replace(/\s*\(Galleywright v\d+\)/gi, "").replace(/\s*\(text\)\s*$/i, "").replace(/\s*REVISED[\s\S]*$/i, "").trim() || title;
}
