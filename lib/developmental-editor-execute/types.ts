import type {
  DevelopmentalBrief,
  DevelopmentalEditorReview,
} from "@/experts/developmental-editor/contracts.ts";
import type { ExecuteExpertErrorCode } from "@/lib/execute-expert/types.ts";

export type DevelopmentalEditorExecuteUiErrorCode =
  | ExecuteExpertErrorCode
  | "ack_required"
  | "cross_site_forbidden"
  | "api_key_missing"
  | "malformed_request"
  | "manuscript_not_found"
  | "version_not_found"
  | "content_hash_missing"
  | "no_manuscript_text"
  | "live_disabled"
  | "execute_failed";

export interface DevelopmentalEditorExecuteUiFailure {
  ok: false;
  error_code: DevelopmentalEditorExecuteUiErrorCode;
  error_message: string;
  /** What the failed call cost, when it reached the AI provider. */
  cost_usd?: number;
}

export interface DevelopmentalEditorExecuteFindingView {
  id: string;
  issue_type: string;
  severity: string | null;
  observation: string;
  recommendation: string | null;
  success_criterion: string | null;
  priority_rank: number | null;
}

export interface DevelopmentalEditorExecuteUiSuccess {
  ok: true;
  /** Set when the review came back but could not be saved; findings are still shown. */
  persist_warning?: string | null;
  banners: readonly string[];
  authoritative: false;
  published: boolean;
  draft_review_id: string | null;
  status: string;
  manuscript_id: string;
  manuscript_version_id: string;
  content_hash: string;
  title: string;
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
  findings: readonly DevelopmentalEditorExecuteFindingView[];
  review: DevelopmentalEditorReview | null;
  brief: DevelopmentalBrief | null;
}

export type DevelopmentalEditorExecuteUiResult =
  | DevelopmentalEditorExecuteUiSuccess
  | DevelopmentalEditorExecuteUiFailure;

export interface DevelopmentalEditorExecuteSnapshot {
  title: string;
  manuscript_id: string;
  manuscript_version_id: string;
  content_hash: string;
  manuscript_text: string;
  series_id: string | null;
  series_order: number | null;
  intake_brief: DevelopmentalBrief | null;
}
