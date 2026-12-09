/**
 * Line Editor contracts (draft — not runtime-wired, not certified).
 */

export const LINE_EDITOR_KEY = "line_editor" as const;

export const LINE_EDITOR_VERSION = "v1.0.0-draft" as const;

export const LINE_EDITOR_DEFINITION_VERSION = "line_editor_review@v1-draft" as const;

export const LINE_EDITOR_OUTPUT_SCHEMA_REF = "storydna/line_review@v1" as const;

export const LINE_ISSUE_TYPES = [
  "dialogue",
  "prose",
  "clarity",
  "rhythm",
  "repetition",
  "voice",
  "word_economy",
  "show_versus_tell",
] as const;

export type LineIssueType = (typeof LINE_ISSUE_TYPES)[number];

export const LINE_BRIEF_STATUSES = [
  "intake_only",
  "queued_for_coming_soon_expert",
] as const;

export type LineBriefStatus = (typeof LINE_BRIEF_STATUSES)[number];

export interface LineBriefEntry {
  issue_id: string;
  text: string;
  area: string | null;
  severity: string | null;
  source_section: string | null;
  success_criterion: string | null;
  issue_type: LineIssueType | "other";
  priority_rank: number;
  linked_candidate_count: number;
  routing_reason: string;
}

export interface LineBrief {
  expert_key: typeof LINE_EDITOR_KEY;
  expert_version: typeof LINE_EDITOR_VERSION;
  brief_version: "line_brief@v1";
  status: LineBriefStatus;
  memo_recommendation: string | null;
  entry_count: number;
  entries: LineBriefEntry[];
  memo_section_excerpts: string[];
  next_best_action: string;
}
