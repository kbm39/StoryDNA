/**
 * Developmental Editor contracts (Slice F — certified / Expert Team selectable).
 * Live Execute Expert is hard-capped (≤$2) and non-authoritative.
 */

export const DEVELOPMENTAL_EDITOR_KEY = "developmental_editor" as const;

export const DEVELOPMENTAL_EDITOR_DISPLAY_NAME = "Developmental Editor" as const;

export const DEVELOPMENTAL_EDITOR_VERSION = "v1.0.0-certified" as const;

export const DEVELOPMENTAL_EDITOR_DEFINITION_VERSION =
  "developmental_editor_review@v1-certified" as const;

export const DEVELOPMENTAL_EDITOR_OUTPUT_SCHEMA_REF =
  "storydna/developmental_review@v1" as const;

export const DEVELOPMENTAL_EDITOR_REVIEW_SCHEMA = "developmental_review@v1-certified" as const;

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
  "ready_for_execute_expert",
  /** @deprecated Prefer ready_for_execute_expert — retained for dry-draft fixtures. */
  "queued_for_coming_soon_expert",
] as const;

export type DevelopmentalBriefStatus = (typeof DEVELOPMENTAL_BRIEF_STATUSES)[number];

export const DEVELOPMENTAL_SEVERITY_LEVELS = [
  "critical",
  "high",
  "medium",
  "low",
  "informational",
] as const;

export type DevelopmentalSeverity = (typeof DEVELOPMENTAL_SEVERITY_LEVELS)[number];

export const DEVELOPMENTAL_CONFIDENCE_LEVELS = ["high", "medium", "low"] as const;

export type DevelopmentalConfidence = (typeof DEVELOPMENTAL_CONFIDENCE_LEVELS)[number];

export const DEVELOPMENTAL_PRIORITY_LEVELS = ["Low", "Moderate", "High", "Critical"] as const;

export type DevelopmentalPriority = (typeof DEVELOPMENTAL_PRIORITY_LEVELS)[number];

export const DEVELOPMENTAL_RECOMMENDATION_TYPES = [
  "restructure",
  "expand_causality",
  "guidance_only",
  "cut",
  "reorder",
  "verify",
] as const;

export type DevelopmentalRecommendationType =
  (typeof DEVELOPMENTAL_RECOMMENDATION_TYPES)[number];

export const DEVELOPMENTAL_REVIEW_STATUSES = [
  "complete",
  "partial",
  "intake_only",
  "aborted",
] as const;

export type DevelopmentalReviewStatus = (typeof DEVELOPMENTAL_REVIEW_STATUSES)[number];

/** Maximum words allowed in a single manuscript evidence excerpt. */
export const DEVELOPMENTAL_EDITOR_MAX_EVIDENCE_EXCERPT_WORDS = 80;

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

export interface DevelopmentalEditorEvidenceRecord {
  excerpt: string;
  locator?: string;
  verification_note?: string;
}

export interface DevelopmentalEditorFinding {
  finding_id: string;
  issue_type: DevelopmentalIssueType | "other";
  title: string;
  observation: string;
  severity: DevelopmentalSeverity;
  confidence: DevelopmentalConfidence;
  manuscript_evidence: DevelopmentalEditorEvidenceRecord[];
  recommendation: string;
  recommendation_type: DevelopmentalRecommendationType;
  success_criterion: string | null;
  priority_rank: number;
  source_issue_id: string | null;
  author_challenge_allowed: true;
}

export interface DevelopmentalEditorProvenance {
  validator_version: string;
  repair_version: string;
  normalization_version: string;
  definition_hash: string;
  source: "literary_agent_handoff" | "fixture" | "model_draft";
}

export interface DevelopmentalEditorReview {
  schema: typeof DEVELOPMENTAL_EDITOR_REVIEW_SCHEMA;
  expert_key: typeof DEVELOPMENTAL_EDITOR_KEY;
  expert_version: typeof DEVELOPMENTAL_EDITOR_VERSION;
  definition_hash: string;
  manuscript_id: string;
  manuscript_version_id: string;
  content_hash: string;
  review_status: DevelopmentalReviewStatus;
  /** Draft Execute Expert / handoff path never produces authoritative reviews. */
  authoritative: false;
  priority: DevelopmentalPriority;
  summary: string;
  strengths: string[];
  findings: DevelopmentalEditorFinding[];
  priority_actions: string[];
  deferred_to_specialists: string[];
  next_step: string;
  intake_brief_entry_count: number;
  memo_recommendation: string | null;
  author_challenge_supported: true;
  provenance: DevelopmentalEditorProvenance;
  /** Excluded from deterministic comparisons when present. */
  generated_at?: string;
}

export interface DevelopmentalEditorValidationResult {
  ok: boolean;
  errors: string[];
}

export interface DevelopmentalEditorPublishedDraft {
  ok: true;
  rpc_name: "publish_developmental_editor_review_draft";
  authoritative: false;
  review: DevelopmentalEditorReview;
}
