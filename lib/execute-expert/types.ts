/**
 * Generic Execute Expert contract — provider-independent.
 *
 * Literary Agent keeps its specialized path. This layer is the reusable
 * foundation for Archivist, Developmental Editor, Line Editor, and Military Expert.
 */

import type { ProviderCallHooks } from "@/lib/ai/provider-call-hooks.ts";
import type { ReviewScope } from "@/lib/ai/review-engine.ts";
import type { CanonStore } from "@/lib/canon/types.ts";

export const EXECUTE_EXPERT_MODES = ["dry_run", "live"] as const;
export type ExecuteExpertMode = (typeof EXECUTE_EXPERT_MODES)[number];

export const GENERIC_EXPERT_KEYS = [
  "archivist",
  "military_expert",
  "librarian",
  "developmental_editor",
  "proofreader",
  "line_editor",
  "police_expert",
  "organized_crime_expert",
] as const;
export type GenericExpertKey = (typeof GENERIC_EXPERT_KEYS)[number];

export const ARCHIVIST_WORKFLOW_TYPE = "archivist_continuity_review" as const;

export const ARCHIVIST_WORKFLOW_PHASES = [
  "queued",
  "validating",
  "preparing",
  "extract_observations",
  "within_book_check",
  "series_canon_check",
  "conflict_review",
  "publishing",
  "completed",
] as const;
export type ArchivistWorkflowPhase = (typeof ARCHIVIST_WORKFLOW_PHASES)[number];

export const DEVELOPMENTAL_EDITOR_WORKFLOW_TYPE = "developmental_editor_review" as const;

export const DEVELOPMENTAL_EDITOR_WORKFLOW_PHASES = [
  "queued",
  "validating",
  "preparing",
  "intake_from_handoff",
  "normalize",
  "validate",
  "publishing",
  "completed",
] as const;
export type DevelopmentalEditorWorkflowPhase =
  (typeof DEVELOPMENTAL_EDITOR_WORKFLOW_PHASES)[number];

export const LINE_EDITOR_WORKFLOW_TYPE = "line_editor_review" as const;

export const LINE_EDITOR_WORKFLOW_PHASES = [
  "queued",
  "validating",
  "preparing",
  "intake_from_handoff",
  "normalize",
  "validate",
  "publishing",
  "completed",
] as const;
export type LineEditorWorkflowPhase = (typeof LINE_EDITOR_WORKFLOW_PHASES)[number];

export const MILITARY_EXPERT_WORKFLOW_TYPE = "military_expert_review" as const;

export const MILITARY_EXPERT_WORKFLOW_PHASES = [
  "queued",
  "validating",
  "preparing",
  "intake_from_handoff",
  "normalize",
  "validate",
  "publishing",
  "completed",
] as const;
export type MilitaryExpertWorkflowPhase = (typeof MILITARY_EXPERT_WORKFLOW_PHASES)[number];

export const LIBRARIAN_WORKFLOW_TYPE = "librarian_review" as const;

export const LIBRARIAN_WORKFLOW_PHASES = [
  "queued",
  "validating",
  "preparing",
  "intake_from_handoff",
  "normalize",
  "validate",
  "publishing",
  "completed",
] as const;
export type LibrarianWorkflowPhase = (typeof LIBRARIAN_WORKFLOW_PHASES)[number];

export type ExpertWorkflowPhase =
  | ArchivistWorkflowPhase
  | DevelopmentalEditorWorkflowPhase
  | LineEditorWorkflowPhase
  | MilitaryExpertWorkflowPhase
  | LibrarianWorkflowPhase
  | (string & {});

export interface PriorAuthoritativeManuscriptVersion {
  manuscript_id: string;
  manuscript_version_id: string;
  content_hash: string;
}

export interface SeriesExecutionContext {
  series_id?: string | null;
  series_order?: number | null;
  prior_authoritative_manuscript_versions?: readonly PriorAuthoritativeManuscriptVersion[];
}

export interface ExecuteExpertRequest {
  expert_key: string;
  expert_version_id: string;
  manuscript_id: string;
  manuscript_version_id: string;
  content_hash: string;
  mode: ExecuteExpertMode;
  series_id?: string | null;
  series_order?: number | null;
  prior_authoritative_manuscript_versions?: readonly PriorAuthoritativeManuscriptVersion[];
  /** Required for Archivist / DE / LE live mode; ignored by dry-run adapters. */
  manuscript_text?: string;
  /** Dry-run fixture selector (Archivist / Developmental Editor / Line Editor). Ignored otherwise. */
  dry_run_scenario?: string;
  /**
   * Line Editor live ReviewScope. Must be in LINE_EDITOR.scopeCompatibility.
   * Ignored by other experts / dry-run.
   */
  review_scope?: ReviewScope;
  /**
   * Optional 0-based CHAPTER heading indices for Military / Librarian / Line Editor
   * live chapter picks. Ignored by other experts / dry-run.
   */
  chapter_indices?: number[];
  /**
   * Optional LA→Editor intake brief for Developmental / Line Editor live.
   * Expert-specific shape; ignored by dry-run adapters and other experts.
   */
  intake_brief?: unknown;
}

export interface PinnedManuscriptIdentity {
  manuscript_id: string;
  manuscript_version_id: string;
  content_hash: string;
}

export interface ActiveExpertWorkflow {
  workflow_id: string;
  expert_key: string;
  manuscript_id: string;
  manuscript_version_id: string;
  status: string;
}

/**
 * Generic execution options. Literary Agent may keep LiteraryAgentExecutionOptions;
 * future specialists should use this shape.
 */
export interface ExpertExecutionOptions {
  workflowId?: string;
  expertKey: string;
  expertVersion?: string;
  expertVersionId?: string;
  manuscriptId: string;
  manuscriptVersionId: string;
  contentHash: string;
  abortSignal?: AbortSignal;
  providerCallHooks?: ProviderCallHooks;
  onExecutionHeartbeat?: () => Promise<void>;
  shouldCancel?: () => Promise<boolean>;
  executionMode: ExecuteExpertMode;
  canonicalContext?: CanonStore;
  seriesContext?: SeriesExecutionContext;
  pinned?: PinnedManuscriptIdentity;
  findActiveWorkflow?: (args: {
    expert_key: string;
    manuscript_id: string;
    manuscript_version_id: string;
  }) => Promise<ActiveExpertWorkflow | null> | ActiveExpertWorkflow | null;
  onPhase?: (phase: ExpertWorkflowPhase) => Promise<void> | void;
  /** Test/host keep-alive interval; omitted in production dry-run. */
  heartbeatIntervalMs?: number;
}

export type ExecuteExpertStatus = "completed" | "failed" | "cancelled";

export type ExecuteExpertErrorCode =
  | "invalid_request"
  | "live_execution_not_wired"
  | "archivist_live_disabled"
  | "expert_adapter_not_wired"
  | "version_pin_mismatch"
  | "duplicate_active_workflow"
  | "dry_run_provider_forbidden"
  | "cancelled"
  | "aborted"
  | "validation_failed"
  | "parse_failed"
  | "structured_output_invalid"
  | "publish_failed"
  | "canon_write_forbidden"
  | "hard_cap_exceeded";

export interface ExecuteExpertProvenance {
  provider: "none" | "anthropic" | "openai";
  model: "none" | string;
}

export interface ExpertCanonWriteAudit {
  accepted_facts: number;
  accepted_bible_revisions: number;
  persisted: false;
}

export interface ExecuteExpertCostSummary {
  expert_key: string;
  execution_mode: ExecuteExpertMode;
  provider: ExecuteExpertProvenance["provider"];
  model: ExecuteExpertProvenance["model"];
  call_count: number;
  input_tokens: number;
  output_tokens: number;
  cached_tokens: number;
  cache_creation_tokens: number;
  total_cost_usd: number;
  runtime_ms: number;
  token_counts: "exact" | "partial" | "missing";
  cost_status: "exact" | "partial" | "missing";
}

export interface ArchivistFindingReadModel {
  id: string;
  issue_type: string;
  classification: string;
  severity: string;
  confidence: string;
  explanation: string;
  suggested_resolution: string;
  current_evidence: unknown[];
  conflicting_evidence: unknown[];
}

export interface ArchivistDryRunReadModel {
  expert_display_name: "Archivist";
  expert_key: "archivist";
  execution_mode: "dry_run";
  status: ExecuteExpertStatus;
  cost_usd: 0;
  cost_status: "exact";
  findings: ArchivistFindingReadModel[];
  canon_candidates: unknown[];
  entity_ambiguities: unknown[];
  validation_ok: boolean;
}

export interface DevelopmentalEditorFindingReadModel {
  id: string;
  issue_type: string;
  severity: string;
  confidence: string;
  observation: string;
  recommendation: string;
  success_criterion: string | null;
  priority_rank: number;
  source_issue_id: string | null;
}

export interface DevelopmentalEditorDryRunReadModel {
  expert_display_name: "Developmental Editor";
  expert_key: "developmental_editor";
  execution_mode: "dry_run";
  status: ExecuteExpertStatus;
  cost_usd: 0;
  cost_status: "exact";
  authoritative: false;
  /** True when the in-memory draft publish helper accepted the review. */
  published_draft: boolean;
  findings: DevelopmentalEditorFindingReadModel[];
  validation_ok: boolean;
  intake_brief_entry_count: number;
  priority: string;
  summary: string;
}

export interface LineEditorFindingReadModel {
  id: string;
  issue_type: string;
  severity: string;
  confidence: string;
  observation: string;
  recommendation: string;
  suggested_alternatives: string[];
  success_criterion: string | null;
  priority_rank: number;
  source_issue_id: string | null;
}

export interface LineEditorDryRunReadModel {
  expert_display_name: "Line Editor";
  expert_key: "line_editor";
  execution_mode: "dry_run";
  status: ExecuteExpertStatus;
  cost_usd: 0;
  cost_status: "exact";
  authoritative: false;
  /** True when the in-memory draft publish helper accepted the review. */
  published_draft: boolean;
  findings: LineEditorFindingReadModel[];
  validation_ok: boolean;
  intake_brief_entry_count: number;
  priority: string;
  summary: string;
}

export interface MilitaryExpertFindingReadModel {
  id: string;
  category: string;
  realism_status: string;
  severity: string;
  confidence: string;
  observation: string;
  recommendation: string;
  operational_impact: string;
}

export interface MilitaryExpertDryRunReadModel {
  expert_display_name: "Military Expert";
  expert_key: "military_expert";
  execution_mode: "dry_run";
  status: ExecuteExpertStatus;
  cost_usd: 0;
  cost_status: "exact";
  authoritative: false;
  /** True when the in-memory draft publish helper accepted the review. */
  published_draft: boolean;
  findings: MilitaryExpertFindingReadModel[];
  validation_ok: boolean;
  summary: string;
}

export interface LibrarianFindingReadModel {
  id: string;
  category: string;
  accuracy_status: string;
  severity: string;
  confidence: string;
  observation: string;
  recommendation: string;
  research_impact: string;
}

export interface LibrarianDryRunReadModel {
  expert_display_name: "Librarian";
  expert_key: "librarian";
  execution_mode: "dry_run";
  status: ExecuteExpertStatus;
  cost_usd: 0;
  cost_status: "exact";
  authoritative: false;
  /** True when the in-memory draft publish helper accepted the review. */
  published_draft: boolean;
  findings: LibrarianFindingReadModel[];
  validation_ok: boolean;
  summary: string;
}

export type ExecuteExpertReadModel =
  | ArchivistDryRunReadModel
  | DevelopmentalEditorDryRunReadModel
  | LineEditorDryRunReadModel
  | MilitaryExpertDryRunReadModel
  | LibrarianDryRunReadModel;

export interface ExecuteExpertResult {
  ok: boolean;
  execution_mode: ExecuteExpertMode;
  expert_key: string;
  expert_version: string;
  expert_version_id: string;
  workflow_id: string;
  workflow_type: string;
  workflow_definition_version: string;
  phases: readonly string[];
  manuscript_id: string;
  manuscript_version_id: string;
  content_hash: string;
  series_id: string | null;
  series_order: number | null;
  prior_authoritative_manuscript_versions: readonly PriorAuthoritativeManuscriptVersion[];
  status: ExecuteExpertStatus;
  /** True only when a live expert persisted via its draft/publish RPC. Dry-run stays false. */
  published: boolean;
  findings: unknown[];
  candidate_canon_delta: unknown[];
  entity_ambiguities: unknown[];
  validation: { ok: boolean; errors: string[] };
  provenance: ExecuteExpertProvenance;
  cost: ExecuteExpertCostSummary;
  runtime_ms: number;
  canon_writes: ExpertCanonWriteAudit;
  read_model: ExecuteExpertReadModel | null;
  error_code?: ExecuteExpertErrorCode;
  diagnostics?: string[];
}

export interface ExpertAdapterDryRunOutput {
  expert_version: string;
  workflow_type: string;
  workflow_definition_version: string;
  findings: unknown[];
  candidate_canon_delta: unknown[];
  entity_ambiguities: unknown[];
  validation: { ok: boolean; errors: string[] };
  read_model: ExecuteExpertReadModel;
}

export interface ExpertExecuteAdapter {
  expert_key: string;
  supports_dry_run: true;
  supports_live: boolean;
  phases: readonly string[];
  runDryRun(args: {
    request: ExecuteExpertRequest;
    options: ExpertExecutionOptions;
  }): Promise<ExpertAdapterDryRunOutput>;
}
