import type { MilitaryExpertReview } from "@/experts/military-expert/contracts.ts";
import type { MilitaryExpertExecuteReviewScope } from "@/experts/military-expert/execute-ui-constants.ts";
import type { ExecuteExpertErrorCode } from "@/lib/execute-expert/types.ts";

export type MilitaryExpertExecuteUiErrorCode =
  | ExecuteExpertErrorCode
  | "ack_required"
  | "cross_site_forbidden"
  | "api_key_missing"
  | "malformed_request"
  | "manuscript_not_found"
  | "version_not_found"
  | "content_hash_missing"
  | "no_manuscript_text"
  | "review_scope_required"
  | "review_scope_invalid"
  | "chapter_selection_required"
  | "chapter_selection_invalid"
  | "live_disabled"
  | "execute_failed";

export interface MilitaryExpertExecuteUiFailure {
  ok: false;
  error_code: MilitaryExpertExecuteUiErrorCode;
  error_message: string;
  /** What the failed call cost, when it reached the AI provider. */
  cost_usd?: number;
}

export interface MilitaryExpertExecuteFindingView {
  id: string;
  category: string;
  realism_status: string | null;
  severity: string | null;
  observation: string;
  recommendation: string | null;
  operational_impact: string | null;
}

export interface MilitaryExpertExecuteUiSuccess {
  ok: true;
  banners: readonly string[];
  authoritative: false;
  published: boolean;
  draft_review_id: string | null;
  /** Set when the draft validated but DB persist failed (e.g. missing migration RPC). */
  persist_warning: string | null;
  status: string;
  manuscript_id: string;
  manuscript_version_id: string;
  content_hash: string;
  title: string;
  review_scope: MilitaryExpertExecuteReviewScope;
  hard_cap_usd: number;
  cost_usd: number;
  model: string | null;
  provider: string | null;
  runtime_ms: number;
  workflow_id: string;
  summary: string | null;
  findings: readonly MilitaryExpertExecuteFindingView[];
  review: MilitaryExpertReview | null;
}

export type MilitaryExpertExecuteUiResult =
  | MilitaryExpertExecuteUiSuccess
  | MilitaryExpertExecuteUiFailure;

export interface MilitaryExpertExecuteSnapshot {
  title: string;
  manuscript_id: string;
  manuscript_version_id: string;
  content_hash: string;
  manuscript_text: string;
  series_id: string | null;
  series_order: number | null;
  /** Always null — Military Expert live does not require LA handoff brief. */
  intake_brief: null;
}
