/**
 * Live Line Editor Execute Expert request/options/result shapes.
 */

import type { ProviderCallHooks } from "@/lib/ai/provider-call-hooks.ts";
import type { ReviewScope } from "@/lib/ai/review-engine.ts";
import type { ExpertCostCall, ExpertCostLedger } from "@/lib/execute-expert/cost.ts";
import type {
  ActiveExpertWorkflow,
  ExecuteExpertResult,
  ExpertExecutionOptions,
  PinnedManuscriptIdentity,
  PriorAuthoritativeManuscriptVersion,
} from "@/lib/execute-expert/types.ts";
import type { LineBrief, LineEditorReview } from "./contracts.ts";
import type { LineEditorLiveProvider } from "./live-provider.ts";
import type { PersistLineEditorDraftFn } from "./publish-db.ts";

export const LIVE_LINE_EDITOR_PIPELINE_PHASES = [
  "queued",
  "validating",
  "preparing",
  "intake_from_handoff",
  "live_review",
  "normalize",
  "validate",
  "publishing",
  "completed",
] as const;

export type LiveLineEditorPipelinePhase =
  (typeof LIVE_LINE_EDITOR_PIPELINE_PHASES)[number];

export type LiveLineEditorCallRole = "line_editor_review";

export interface LiveLineEditorRequest {
  expert_key: "line_editor";
  expert_version_id: string;
  manuscript_id: string;
  manuscript_version_id: string;
  content_hash: string;
  mode: "live";
  manuscript_text: string;
  series_id?: string | null;
  series_order?: number | null;
  prior_authoritative_manuscript_versions?: readonly PriorAuthoritativeManuscriptVersion[];
  dry_run_scenario?: string;
  /** Optional LA→Line intake brief; fixtures used when omitted. */
  intake_brief?: LineBrief;
  /**
   * ReviewScope for Line Editor live (must be in LINE_EDITOR.scopeCompatibility).
   * Defaults to "chapter". Cost ceiling still hard-caps excerpt size.
   */
  review_scope?: ReviewScope;
  /**
   * Optional 0-based CHAPTER heading indices from Execute UI chapter picks.
   * When omitted, live falls back to first-N chapters for the ReviewScope.
   */
  chapter_indices?: number[];
}

export interface LiveLineEditorExecutionOptions
  extends Omit<ExpertExecutionOptions, "executionMode" | "expertKey"> {
  expertKey: "line_editor";
  executionMode: "live";
  /** Test-only bypass of enablement flags. Never set from UI or Trigger. */
  allowUnwiredForTests?: boolean;
  provider?: LineEditorLiveProvider;
  providerCallHooks?: ProviderCallHooks;
  pinned?: PinnedManuscriptIdentity;
  findActiveWorkflow?: ExpertExecutionOptions["findActiveWorkflow"];
  hardCapUsd?: number;
  ledger?: ExpertCostLedger;
  /** Override DB publish (tests). Default uses publish_line_editor_review_draft. */
  persistDraft?: PersistLineEditorDraftFn;
}

export interface LiveLineEditorExecutionResult extends ExecuteExpertResult {
  execution_mode: "live";
  expert_key: "line_editor";
  live_phases: readonly LiveLineEditorPipelinePhase[];
  cost_calls: readonly ExpertCostCall[];
  review: LineEditorReview | null;
  hard_cap_usd: number;
  blocked_by_hard_cap: boolean;
  draft_review_id?: string | null;
}

export type { ActiveExpertWorkflow };
