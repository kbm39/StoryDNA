/**
 * Line Editor contracts (Slice F — certified / Expert Team selectable).
 * Live Execute Expert is hard-capped (≤$2) and non-authoritative; ReviewScope applied.
 */

export const LINE_EDITOR_KEY = "line_editor" as const;

export const LINE_EDITOR_DISPLAY_NAME = "Line Editor" as const;

export const LINE_EDITOR_VERSION = "v1.0.0-certified" as const;

export const LINE_EDITOR_DEFINITION_VERSION = "line_editor_review@v1-certified" as const;

export const LINE_EDITOR_OUTPUT_SCHEMA_REF = "storydna/line_review@v1" as const;

export const LINE_EDITOR_REVIEW_SCHEMA = "line_review@v1-certified" as const;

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
  "ready_for_execute_expert",
  /** @deprecated Prefer ready_for_execute_expert — retained for dry-draft fixtures. */
  "queued_for_coming_soon_expert",
] as const;

export type LineBriefStatus = (typeof LINE_BRIEF_STATUSES)[number];

export const LINE_SEVERITY_LEVELS = [
  "critical",
  "high",
  "medium",
  "low",
  "informational",
] as const;

export type LineSeverity = (typeof LINE_SEVERITY_LEVELS)[number];

export const LINE_CONFIDENCE_LEVELS = ["high", "medium", "low"] as const;

export type LineConfidence = (typeof LINE_CONFIDENCE_LEVELS)[number];

export const LINE_PRIORITY_LEVELS = ["Low", "Moderate", "High", "Critical"] as const;

export type LinePriority = (typeof LINE_PRIORITY_LEVELS)[number];

export const LINE_RECOMMENDATION_TYPES = [
  "tighten",
  "clarify",
  "guidance_only",
  "rewrite",
  "expand",
  "cut",
] as const;

export type LineRecommendationType = (typeof LINE_RECOMMENDATION_TYPES)[number];

export const LINE_REVIEW_STATUSES = [
  "complete",
  "partial",
  "intake_only",
  "aborted",
] as const;

export type LineReviewStatus = (typeof LINE_REVIEW_STATUSES)[number];

/** Maximum words allowed in a single manuscript evidence excerpt. */
export const LINE_EDITOR_MAX_EVIDENCE_EXCERPT_WORDS = 80;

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

export interface LineEditorEvidenceRecord {
  excerpt: string;
  locator?: string;
  verification_note?: string;
}

export interface LineEditorFinding {
  finding_id: string;
  issue_type: LineIssueType | "other";
  title: string;
  observation: string;
  severity: LineSeverity;
  confidence: LineConfidence;
  manuscript_evidence: LineEditorEvidenceRecord[];
  recommendation: string;
  recommendation_type: LineRecommendationType;
  /**
   * Concrete rewrite / fix options for the identified issue (not diagnosis alone).
   * At least one non-empty alternative is required on every finding.
   */
  suggested_alternatives: string[];
  success_criterion: string | null;
  priority_rank: number;
  source_issue_id: string | null;
  author_challenge_allowed: true;
}

export interface LineEditorProvenance {
  validator_version: string;
  repair_version: string;
  normalization_version: string;
  definition_hash: string;
  source: "literary_agent_handoff" | "fixture" | "model_draft";
}

export interface LineEditorReview {
  schema: typeof LINE_EDITOR_REVIEW_SCHEMA;
  expert_key: typeof LINE_EDITOR_KEY;
  expert_version: typeof LINE_EDITOR_VERSION;
  definition_hash: string;
  manuscript_id: string;
  manuscript_version_id: string;
  content_hash: string;
  review_status: LineReviewStatus;
  /** Draft Execute Expert / handoff path never produces authoritative reviews. */
  authoritative: false;
  priority: LinePriority;
  summary: string;
  strengths: string[];
  findings: LineEditorFinding[];
  priority_actions: string[];
  deferred_to_specialists: string[];
  next_step: string;
  intake_brief_entry_count: number;
  memo_recommendation: string | null;
  author_challenge_supported: true;
  provenance: LineEditorProvenance;
  /** Excluded from deterministic comparisons when present. */
  generated_at?: string;
}

export interface LineEditorValidationResult {
  ok: boolean;
  errors: string[];
}

export interface LineEditorPublishedDraft {
  ok: true;
  rpc_name: "publish_line_editor_review_draft";
  authoritative: false;
  review: LineEditorReview;
}
