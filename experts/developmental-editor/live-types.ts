/**
 * Live Developmental Editor Execute Expert request/options/result shapes.
 */

import type { ProviderCallHooks } from "@/lib/ai/provider-call-hooks.ts";
import type { ExpertCostCall, ExpertCostLedger } from "@/lib/execute-expert/cost.ts";
import type {
  ActiveExpertWorkflow,
  ExecuteExpertResult,
  ExpertExecutionOptions,
  PinnedManuscriptIdentity,
  PriorAuthoritativeManuscriptVersion,
} from "@/lib/execute-expert/types.ts";
import type { DevelopmentalBrief, DevelopmentalEditorReview } from "./contracts.ts";
import type { DevelopmentalEditorLiveProvider } from "./live-provider.ts";
import type { PersistDevelopmentalEditorDraftFn } from "./publish-db.ts";

export const LIVE_DEVELOPMENTAL_EDITOR_PIPELINE_PHASES = [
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

export type LiveDevelopmentalEditorPipelinePhase =
  (typeof LIVE_DEVELOPMENTAL_EDITOR_PIPELINE_PHASES)[number];

export type LiveDevelopmentalEditorCallRole = "developmental_editor_review";

export interface LiveDevelopmentalEditorRequest {
  expert_key: "developmental_editor";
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
  /** Optional LA→DE intake brief; fixtures used when omitted. */
  intake_brief?: DevelopmentalBrief;
}

export interface LiveDevelopmentalEditorExecutionOptions
  extends Omit<ExpertExecutionOptions, "executionMode" | "expertKey"> {
  expertKey: "developmental_editor";
  executionMode: "live";
  /** Test-only bypass of enablement flags. Never set from UI or Trigger. */
  allowUnwiredForTests?: boolean;
  provider?: DevelopmentalEditorLiveProvider;
  providerCallHooks?: ProviderCallHooks;
  pinned?: PinnedManuscriptIdentity;
  findActiveWorkflow?: ExpertExecutionOptions["findActiveWorkflow"];
  hardCapUsd?: number;
  ledger?: ExpertCostLedger;
  /** Override DB publish (tests). Default uses publish_developmental_editor_review_draft. */
  persistDraft?: PersistDevelopmentalEditorDraftFn;
}

export interface LiveDevelopmentalEditorExecutionResult extends ExecuteExpertResult {
  execution_mode: "live";
  expert_key: "developmental_editor";
  live_phases: readonly LiveDevelopmentalEditorPipelinePhase[];
  cost_calls: readonly ExpertCostCall[];
  review: DevelopmentalEditorReview | null;
  hard_cap_usd: number;
  blocked_by_hard_cap: boolean;
  draft_review_id?: string | null;
}

export type { ActiveExpertWorkflow };
