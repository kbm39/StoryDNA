/**
 * Developmental Editor contracts (draft — not runtime-wired, not certified).
 */

export const DEVELOPMENTAL_EDITOR_KEY = "developmental_editor" as const;

export const DEVELOPMENTAL_EDITOR_VERSION = "v1.0.0-draft" as const;

export const DEVELOPMENTAL_EDITOR_DEFINITION_VERSION =
  "developmental_editor_review@v1-draft" as const;

export const DEVELOPMENTAL_EDITOR_OUTPUT_SCHEMA_REF =
  "storydna/developmental_review@v1" as const;

export const DEVELOPMENTAL_ISSUE_TYPES = [
  "structure",
  "character",
  "pacing",
  "theme",
  "opening",
  "middle",
  "ending",
] as const;

export type DevelopmentalIssueType = (typeof DEVELOPMENTAL_ISSUE_TYPES)[number];

export const DEVELOPMENTAL_BRIEF_STATUSES = [
  "intake_only",
  "queued_for_coming_soon_expert",
] as const;

export type DevelopmentalBriefStatus = (typeof DEVELOPMENTAL_BRIEF_STATUSES)[number];

export interface DevelopmentalBriefEntry {
  issue_id: string;
  text: string;
  area: string | null;
  severity: string | null;
  source_section: string | null;
  success_criterion: string | null;
  issue_type: DevelopmentalIssueType | "other";
  priority_rank: number;
  linked_candidate_count: number;
  routing_reason: string;
}

export interface DevelopmentalBrief {
  expert_key: typeof DEVELOPMENTAL_EDITOR_KEY;
  expert_version: typeof DEVELOPMENTAL_EDITOR_VERSION;
  brief_version: "developmental_brief@v1";
  status: DevelopmentalBriefStatus;
  memo_recommendation: string | null;
  entry_count: number;
  entries: DevelopmentalBriefEntry[];
  memo_section_excerpts: string[];
  next_best_action: string;
}
