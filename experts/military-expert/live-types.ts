/**
 * Live Military Expert Execute Expert request/options/result shapes.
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
import type { MilitaryExpertReview } from "./contracts.ts";
import type { MilitaryExpertLiveProvider } from "./live-provider.ts";
import type { PersistMilitaryExpertDraftFn } from "./publish-db.ts";

export const LIVE_MILITARY_EXPERT_PIPELINE_PHASES = [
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

export type LiveMilitaryExpertPipelinePhase =
  (typeof LIVE_MILITARY_EXPERT_PIPELINE_PHASES)[number];

export type LiveMilitaryExpertCallRole = "military_expert_review";

export interface LiveMilitaryExpertRequest {
  expert_key: "military_expert";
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
  /**
   * ReviewScope for Military Expert live (must be in MILITARY_EXPERT.scopeCompatibility).
   * Defaults to "chapter". Cost ceiling still hard-caps excerpt size.
   */
  review_scope?: ReviewScope;
  /**
   * Optional 0-based CHAPTER heading indices chosen in the Execute UI.
   * When omitted, live falls back to first-N chapters for the ReviewScope.
   */
  chapter_indices?: number[];
}

export interface LiveMilitaryExpertExecutionOptions
  extends Omit<ExpertExecutionOptions, "executionMode" | "expertKey"> {
  expertKey: "military_expert";
  executionMode: "live";
  /** Test-only bypass of enablement flags. Never set from UI or Trigger. */
  allowUnwiredForTests?: boolean;
  provider?: MilitaryExpertLiveProvider;
  providerCallHooks?: ProviderCallHooks;
  pinned?: PinnedManuscriptIdentity;
  findActiveWorkflow?: ExpertExecutionOptions["findActiveWorkflow"];
  hardCapUsd?: number;
  ledger?: ExpertCostLedger;
  /** Override DB publish (tests). Default uses publish_military_expert_review_draft. */
  persistDraft?: PersistMilitaryExpertDraftFn;
}

export interface LiveMilitaryExpertExecutionResult extends ExecuteExpertResult {
  execution_mode: "live";
  expert_key: "military_expert";
  live_phases: readonly LiveMilitaryExpertPipelinePhase[];
  cost_calls: readonly ExpertCostCall[];
  review: MilitaryExpertReview | null;
  hard_cap_usd: number;
  blocked_by_hard_cap: boolean;
  draft_review_id?: string | null;
}

export type { ActiveExpertWorkflow };
