import type { LineBrief, LineEditorReview } from "@/experts/line-editor/contracts.ts";
import type { LineEditorExecuteReviewScope } from "@/experts/line-editor/execute-ui-constants.ts";
import type { ExecuteExpertErrorCode } from "@/lib/execute-expert/types.ts";

export type LineEditorExecuteUiErrorCode =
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

export interface LineEditorExecuteUiFailure {
  ok: false;
  error_code: LineEditorExecuteUiErrorCode;
  error_message: string;
  /** What the failed call cost, when it reached the AI provider. */
  cost_usd?: number;
}

export interface LineEditorExecuteFindingView {
  id: string;
  issue_type: string;
  severity: string | null;
  observation: string;
  recommendation: string | null;
  suggested_alternatives: string[];
  success_criterion: string | null;
  priority_rank: number | null;
}

export interface LineEditorExecuteUiSuccess {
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
  review_scope: LineEditorExecuteReviewScope;
  hard_cap_usd: number;
  cost_usd: number;
  model: string | null;
  provider: string | null;
  runtime_ms: number;
  workflow_id: string;
  brief_entry_count: number;
  used_handoff_brief: boolean;
  summary: string | null;
  priority: string | null;
  findings: readonly LineEditorExecuteFindingView[];
  review: LineEditorReview | null;
  brief: LineBrief | null;
}

export type LineEditorExecuteUiResult =
  | LineEditorExecuteUiSuccess
  | LineEditorExecuteUiFailure;

export interface LineEditorExecuteSnapshot {
  title: string;
  manuscript_id: string;
  manuscript_version_id: string;
  content_hash: string;
  manuscript_text: string;
  series_id: string | null;
  series_order: number | null;
  intake_brief: LineBrief | null;
}
