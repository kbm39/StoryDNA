/**
 * Author decisions on expert findings (Constitution Section 9). Pure helpers
 * shared by the server and the browser.
 */

export type Decision =
  | "accepted"
  | "accepted_modified"
  | "rejected"
  | "deferred"
  | "reopened"
  | "suppressed"
  | "raised_again";

/** Decisions that mean "the author does not want this change". */
export const SETTLED_AGAINST: Decision[] = ["rejected", "deferred", "suppressed"];

/** Show "Don't ask me again" once a settled point has been raised this many times. */
export const DONT_ASK_AGAIN_AFTER_RAISES = 3;

export const DECISION_LABELS: Record<Decision, string> = {
  accepted: "Accepted",
  accepted_modified: "Accepted with your changes",
  rejected: "Rejected",
  deferred: "Deferred",
  reopened: "Reopened",
  suppressed: "Don't ask me again",
  raised_again: "Raised again",
};

export interface DecisionRecord {
  finding_key: string;
  finding_id?: string | null;
  expert_key: string;
  finding_title: string | null;
  excerpt: string | null;
  decision: Decision;
  chosen_text: string | null;
  note: string | null;
  created_at: string;
}

function normalize(s: string): string {
  return s
    .replace(/[‘’‛]/g, "'")
    .replace(/[“”‟]/g, '"')
    .replace(/…/g, "...")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

/** FNV-1a, two 32-bit lanes; stable in Node and the browser. */
function hash(s: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ c, 0x811c9dc5) >>> 0;
  }
  return h1.toString(16).padStart(8, "0") + h2.toString(16).padStart(8, "0");
}

/**
 * The same point raised again by any run of any expert gets the same key when
 * it quotes the same passage. Without a quote, the expert and title identify it.
 */
export function findingKey(expertKey: string, title: string | null | undefined, excerpt: string | null | undefined): string {
  const quote = normalize(excerpt ?? "");
  if (quote.length >= 12) return `q:${hash(quote)}`;
  return `t:${hash(`${expertKey}|${normalize(title ?? "")}`)}`;
}

/** Newest record per key; a "reopened" record clears the decision. */
export function currentDecisions(records: DecisionRecord[]): Map<string, DecisionRecord> {
  const sorted = [...records].sort((a, b) => b.created_at.localeCompare(a.created_at));
  const out = new Map<string, DecisionRecord>();
  const seen = new Set<string>();
  for (const r of sorted) {
    if (r.decision === "raised_again") continue;
    if (seen.has(r.finding_key)) continue;
    seen.add(r.finding_key);
    if (r.decision !== "reopened") out.set(r.finding_key, r);
  }
  return out;
}

/**
 * How many times each point has been raised: the distinct expert findings
 * (expert plus finding id) that carried it, across every logged record.
 */
export function raiseSightings(records: DecisionRecord[]): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>();
  for (const r of records) {
    if (!r.finding_id) continue;
    if (!out.has(r.finding_key)) out.set(r.finding_key, new Set());
    out.get(r.finding_key)!.add(`${r.expert_key}:${r.finding_id}`);
  }
  return out;
}

/** Lines telling an expert which points the author already settled. */
export function settledLinesFromDecisions(decisions: Iterable<DecisionRecord>, max = 60): string[] {
  const lines: string[] = [];
  for (const d of decisions) {
    if (!SETTLED_AGAINST.includes(d.decision)) continue;
    const what = d.excerpt ? `"${d.excerpt.slice(0, 200)}"` : d.finding_title ?? "a finding";
    const verb =
      d.decision === "suppressed"
        ? "The author said never to raise again any change to"
        : d.decision === "rejected"
          ? "The author rejected a change to"
          : "The author deferred a change to";
    lines.push(`${verb} ${what}${d.note ? ` (reason: ${d.note.slice(0, 200)})` : ""}. Do not raise it again.`);
    if (lines.length >= max) break;
  }
  return lines;
}
