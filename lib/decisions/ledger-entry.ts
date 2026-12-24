/**
 * Every settled call the author makes in the app is written to the story
 * bible's Resolved-Decisions Ledger (kind "decision"), so the ledger is kept
 * where the work happens and the Editor-in-Chief and future reviews can check
 * against it (Constitution Section 9; the author's Rule 37).
 *
 * What is ledger-eligible: a decision a future review could plausibly raise
 * again. That includes rejections and "don't ask again" (a withdrawn finding is
 * itself a decision) and accepted story or scene changes, once the edit is in
 * the book (in-book.ts). Accepted sentence
 * polish from the Line Editor or Humanizer is a mechanical fix and is not
 * logged, or the ledger would fill with hundreds of one-word edits. Deferred
 * points are not settled, and "raised again" is bookkeeping.
 *
 * Pure: builds the entry. The server action writes it.
 */

import type { Decision } from "./decisions.ts";

export interface LedgerDecisionInput {
  bookTitle: string;
  versionLabel: string | null;
  expertKey: string;
  findingKey: string;
  findingTitle: string | null;
  excerpt: string | null;
  decision: Decision;
  chosenText: string | null;
  note: string | null;
  /** YYYY-MM-DD */
  date: string;
}

export interface LedgerEntryDraft {
  name: string;
  fields: Record<string, string>;
}

/** The ledger's category for a finding the author turned down. */
export const WITHDRAWN_CATEGORY = "Withdrawn finding";

const SENTENCE_EXPERTS = new Set(["line_editor", "humanizer"]);

const EXPERT_NAMES: Record<string, string> = {
  literary_agent: "Literary Agent",
  developmental_editor: "Developmental Editor",
  line_editor: "Line Editor",
  military_expert: "Military Expert",
  librarian: "Librarian",
  humanizer: "Humanizer",
  medical_expert: "Medical Expert",
  us_law_enforcement: "US Law Enforcement Expert",
  romance_expert: "Romance Expert",
  archivist: "Archivist",
  editor_in_chief: "Editor-in-Chief",
};

function clip(t: string | null | undefined, n: number): string {
  const s = (t ?? "").replace(/\s*[–—]\s*/g, ", ").replace(/\s+--\s+/g, ", ").replace(/\s+/g, " ").trim();
  return s.length > n ? `${s.slice(0, n - 3).replace(/\s+\S*$/, "")}...` : s;
}

/** Decisions that write or update a ledger entry. */
export function isLedgerEligible(decision: Decision, expertKey: string): boolean {
  if (decision === "rejected" || decision === "suppressed") return true;
  if (decision === "accepted" || decision === "accepted_modified") return !SENTENCE_EXPERTS.has(expertKey);
  return false;
}

/** "reopened" retires the ledger entry for that finding. */
export function retiresLedgerEntry(decision: Decision): boolean {
  return decision === "reopened";
}

export function ledgerEntryForDecision(d: LedgerDecisionInput): LedgerEntryDraft | null {
  if (!isLedgerEligible(d.decision, d.expertKey)) return null;
  const expert = EXPERT_NAMES[d.expertKey] ?? d.expertKey.replace(/_/g, " ");
  const what = clip(d.findingTitle, 200) || (d.excerpt ? `"${clip(d.excerpt, 160)}"` : "a finding");
  const verdict =
    d.decision === "rejected"
      ? "Rejected; leave as is."
      : d.decision === "suppressed"
        ? "Rejected; never raise again."
        : d.decision === "accepted_modified"
          ? "Accepted with the author's changes."
          : "Accepted as proposed.";
  const detail = [
    verdict,
    d.chosenText ? `New text: "${clip(d.chosenText, 600)}"` : "",
    d.note ? `Reasoning: ${clip(d.note, 600)}` : "",
    `Raised by the ${expert}.`,
  ]
    .filter(Boolean)
    .join(" ");
  const fields: Record<string, string> = {
    Date: d.date,
    Detail: detail,
    Scope: d.bookTitle,
    Category: d.decision === "rejected" || d.decision === "suppressed" ? WITHDRAWN_CATEGORY : "Accepted change",
    Key: d.findingKey,
    Expert: expert,
  };
  if (d.excerpt) fields.Anchor = clip(d.excerpt, 400);
  if (d.versionLabel) fields.Version = d.versionLabel;
  return { name: clip(`${d.bookTitle}: ${what}`, 300), fields };
}
