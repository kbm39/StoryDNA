/**
 * An edit may not be its own authority.
 *
 * The whole-story check is told that a settled decision wins over any editor.
 * Accepting an edit used to write it to the decisions ledger at once, so the
 * check was told that the author had already ruled for the very edits it was
 * judging, and it passed them. Accepted edits now wait until they are in the
 * book, but a ledger can hold older or repeated entries, so decisions that only
 * record the acceptance of an edit still on the list are left out here. Once
 * the edit is in the book it is off the list, and its decision counts. Pure.
 */

import { passagesOverlap } from "../edit-choices/overlap.ts";
import type { SettledDecision } from "./story-check.ts";

/** The ledger's category for an accepted edit, as lib/decisions/ledger-entry.ts writes it. */
export const ACCEPTED_CATEGORY = "Accepted change";

export interface LedgerDecision extends SettledDecision {
  category: string | null;
  /** The passage the decision is about. The ledger may have shortened it, ending in "...". */
  anchor: string | null;
}

export function independentDecisions(
  decisions: readonly LedgerDecision[],
  queued: ReadonlyArray<{ before_text: string }>,
): SettledDecision[] {
  return decisions
    .filter((d) => {
      if (d.category !== ACCEPTED_CATEGORY || !d.anchor) return true;
      const anchor = d.anchor.replace(/\.\.\.$/, "").trim();
      return !queued.some((q) => passagesOverlap(anchor, q.before_text) || passagesOverlap(asLedger(q.before_text), anchor));
    })
    .map(({ name, detail }) => ({ name, detail }));
}

/** The ledger writes dashes as commas, so compare the passage the same way. */
function asLedger(s: string): string {
  return s.replace(/\s*[–—]\s*/g, ", ").replace(/\s+--\s+/g, ", ");
}
