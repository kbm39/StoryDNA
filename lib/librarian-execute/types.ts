import type { LibrarianReview } from "@/experts/librarian/contracts.ts";
import type { LibrarianExecuteReviewScope } from "@/experts/librarian/execute-ui-constants.ts";
import type { ExecuteExpertErrorCode } from "@/lib/execute-expert/types.ts";

export type LibrarianExecuteUiErrorCode =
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

export interface LibrarianExecuteUiFailure {
  ok: false;
  error_code: LibrarianExecuteUiErrorCode;
  error_message: string;
  /** What the failed call cost, when it reached the AI provider. */
  cost_usd?: number;
}

export interface LibrarianExecuteFindingView {
  id: string;
  category: string;
  accuracy_status: string | null;
  severity: string | null;
  observation: string;
  recommendation: string | null;
  research_impact: string | null;
}

export interface LibrarianExecuteUiSuccess {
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
  review_scope: LibrarianExecuteReviewScope;
  hard_cap_usd: number;
  cost_usd: number;
  model: string | null;
  provider: string | null;
  runtime_ms: number;
  workflow_id: string;
  summary: string | null;
  findings: readonly LibrarianExecuteFindingView[];
  review: LibrarianReview | null;
}

export type LibrarianExecuteUiResult =
  | LibrarianExecuteUiSuccess
  | LibrarianExecuteUiFailure;

export interface LibrarianExecuteSnapshot {
  title: string;
  manuscript_id: string;
  manuscript_version_id: string;
  content_hash: string;
  manuscript_text: string;
  series_id: string | null;
  series_order: number | null;
  /** Always null — Librarian live does not require LA handoff brief. */
  intake_brief: null;
}
