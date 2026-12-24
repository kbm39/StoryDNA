/**
 * Manuscript-page Librarian live Execute Expert runner.
 * Publishing Workflow Run remains Literary Agent only — this is the Military path.
 */

import {
  LIBRARIAN_EXECUTE_ACK,
  LIBRARIAN_EXECUTE_DEFAULT_REVIEW_SCOPE,
  LIBRARIAN_EXECUTE_EXPERT_VERSION_ID,
  LIBRARIAN_EXECUTE_HARD_CAP_USD,
  LIBRARIAN_EXECUTE_REVIEW_SCOPES,
  LIBRARIAN_EXECUTE_UI_BANNERS,
  type LibrarianExecuteReviewScope,
} from "@/experts/librarian/execute-ui-constants.ts";
import {
  LIBRARIAN_KEY,
  type LibrarianReview,
} from "@/experts/librarian/contracts.ts";
import { isLibrarianLiveExecutionAllowed } from "@/experts/librarian/live-flags.ts";
import { listLibrarianChapterHeadings } from "@/experts/librarian/live-hard-cap.ts";
import { executeExpert } from "@/lib/execute-expert/execute.ts";
import type { ExecuteExpertResult } from "@/lib/execute-expert/types.ts";
import { isAllowedSecFetchSite } from "@/lib/line-editor-dry-draft/sec-fetch.ts";
import type {
  LibrarianExecuteFindingView,
  LibrarianExecuteSnapshot,
  LibrarianExecuteUiFailure,
  LibrarianExecuteUiResult,
  LibrarianExecuteUiSuccess,
} from "./types.ts";

type LiveLibrarianExecuteResult = ExecuteExpertResult & {
  review?: LibrarianReview | null;
  draft_review_id?: string | null;
};

export interface RunLibrarianExecuteArgs {
  manuscriptId: unknown;
  ack: unknown;
  reviewScope: unknown;
  /** Optional 0-based CHAPTER heading indices from the Execute UI. */
  chapterIndices?: unknown;
  secFetchSite?: string | null;
  loadSnapshot?: (
    manuscriptId: string,
  ) => Promise<LibrarianExecuteSnapshot | LibrarianExecuteUiFailure>;
  /** Test seam — bypasses provider; production uses public executeExpert. */
  execute?: typeof executeExpert;
}

function fail(
  error_code: LibrarianExecuteUiFailure["error_code"],
  error_message: string,
  cost_usd?: number,
): LibrarianExecuteUiFailure {
  return { ok: false, error_code, error_message, ...(cost_usd ? { cost_usd } : {}) };
}

function isSnapshot(
  value: LibrarianExecuteSnapshot | LibrarianExecuteUiFailure,
): value is LibrarianExecuteSnapshot {
  return !("ok" in value);
}

function parseReviewScope(
  value: unknown,
):
  | { ok: true; scope: LibrarianExecuteReviewScope }
  | { ok: false; code: "review_scope_required" | "review_scope_invalid"; message: string } {
  if (value == null || value === "") {
    return {
      ok: false,
      code: "review_scope_required",
      message:
        "Choose a ReviewScope (book, chapter, or scene) before running Librarian.",
    };
  }
  if (typeof value !== "string") {
    return {
      ok: false,
      code: "review_scope_invalid",
      message: "ReviewScope must be a string.",
    };
  }
  const scope = value.trim() as LibrarianExecuteReviewScope;
  if (
    !(LIBRARIAN_EXECUTE_REVIEW_SCOPES as readonly string[]).includes(scope)
  ) {
    return {
      ok: false,
      code: "review_scope_invalid",
      message: `ReviewScope "${value}" is not supported for Librarian. Use book, chapter, or scene.`,
    };
  }
  return { ok: true, scope };
}

function parseChapterIndices(
  value: unknown,
  scope: LibrarianExecuteReviewScope,
  options?: { hasChapterHeadings?: boolean },
):
  | { ok: true; indices: number[] | undefined }
  | {
      ok: false;
      code: "chapter_selection_required" | "chapter_selection_invalid";
      message: string;
    } {
  const hasChapterHeadings = options?.hasChapterHeadings ?? true;
  const requirePick =
    hasChapterHeadings && (scope === "chapter" || scope === "scene");

  if (value == null || value === "") {
    if (requirePick) {
      return {
        ok: false,
        code: "chapter_selection_required",
        message:
          "Select at least one chapter for chapter/scene ReviewScope before running Librarian.",
      };
    }
    // No CHAPTER headings (or book scope): fall back to truncated excerpt / first-N.
    return { ok: true, indices: undefined };
  }
  if (!Array.isArray(value)) {
    return {
      ok: false,
      code: "chapter_selection_invalid",
      message: "Chapter selection must be an array of chapter indices.",
    };
  }
  const indices: number[] = [];
  for (const item of value) {
    if (typeof item !== "number" || !Number.isInteger(item) || item < 0) {
      return {
        ok: false,
        code: "chapter_selection_invalid",
        message: "Chapter selection indices must be non-negative integers.",
      };
    }
    indices.push(item);
  }
  const unique = [...new Set(indices)].sort((a, b) => a - b);
  if (unique.length === 0) {
    if (requirePick) {
      return {
        ok: false,
        code: "chapter_selection_required",
        message:
          "Select at least one chapter for chapter/scene ReviewScope before running Librarian.",
      };
    }
    return { ok: true, indices: undefined };
  }
  if (scope === "scene" && unique.length !== 1) {
    return {
      ok: false,
      code: "chapter_selection_invalid",
      message: "Scene ReviewScope requires exactly one selected chapter.",
    };
  }
  if ((scope === "book" || scope === "chapter") && unique.length > 2) {
    return {
      ok: false,
      code: "chapter_selection_invalid",
      message: `${scope === "book" ? "Book" : "Chapter"} ReviewScope allows at most 2 chapters under the live hard cap.`,
    };
  }
  return { ok: true, indices: unique };
}

function findingsFromResult(
  result: ExecuteExpertResult,
): LibrarianExecuteFindingView[] {
  const fromFindings = result.findings;
  if (Array.isArray(fromFindings) && fromFindings.length > 0) {
    return fromFindings.map((raw) => {
      const f = raw as {
        finding_id?: string;
        id?: string;
        category?: string;
        accuracy_status?: string | null;
        severity?: string | null;
        observation?: string;
        recommendation?: string | null;
        research_impact?: string | null;
      };
      return {
        id: f.finding_id ?? f.id ?? "finding",
        category: f.category ?? "overall_research_accuracy",
        accuracy_status: f.accuracy_status ?? null,
        severity: f.severity ?? null,
        observation: f.observation ?? "",
        recommendation: f.recommendation ?? null,
        research_impact: f.research_impact ?? null,
      };
    });
  }

  const readFindings = result.read_model?.findings;
  if (!readFindings) return [];
  return readFindings.map((f) => ({
    id: f.id,
    category: String((f as { category?: string }).category ?? "overall_research_accuracy"),
    accuracy_status: (f as { accuracy_status?: string | null }).accuracy_status ?? null,
    severity: (f as { severity?: string | null }).severity ?? null,
    observation: String((f as { observation?: string }).observation ?? ""),
    recommendation: (f as { recommendation?: string | null }).recommendation ?? null,
    research_impact:
      (f as { research_impact?: string | null }).research_impact ?? null,
  }));
}

export async function runLibrarianExecuteForManuscript(
  args: RunLibrarianExecuteArgs,
): Promise<LibrarianExecuteUiResult> {
  if (!isAllowedSecFetchSite(args.secFetchSite ?? null)) {
    return fail(
      "cross_site_forbidden",
      "Cross-site requests are not allowed for Librarian Execute Expert.",
    );
  }

  if (args.ack !== LIBRARIAN_EXECUTE_ACK) {
    return fail(
      "ack_required",
      `Spend acknowledgement required. Check the box to send ${LIBRARIAN_EXECUTE_ACK}.`,
    );
  }

  if (typeof args.manuscriptId !== "string" || !args.manuscriptId.trim()) {
    return fail("malformed_request", "A manuscript id is required.");
  }
  const manuscriptId = args.manuscriptId.trim();

  const scopeResult = parseReviewScope(args.reviewScope);
  if (!scopeResult.ok) {
    return fail(scopeResult.code, scopeResult.message);
  }
  const reviewScope = scopeResult.scope;

  if (!isLibrarianLiveExecutionAllowed()) {
    return fail(
      "live_disabled",
      "Live Librarian Execute Expert is not enabled in this environment.",
    );
  }

  if (!process.env.ANTHROPIC_API_KEY) {
    return fail(
      "api_key_missing",
      "ANTHROPIC_API_KEY is not set in this environment.",
    );
  }

  const loader =
    args.loadSnapshot ??
    (async (id: string) => {
      const { loadLibrarianExecuteSnapshot } = await import("./load.ts");
      return loadLibrarianExecuteSnapshot(id);
    });
  const loaded = await loader(manuscriptId);
  if (!isSnapshot(loaded)) return loaded;

  const hasChapterHeadings =
    listLibrarianChapterHeadings(loaded.manuscript_text).length > 0;
  const chapterResult = parseChapterIndices(args.chapterIndices, reviewScope, {
    hasChapterHeadings,
  });
  if (!chapterResult.ok) {
    return fail(chapterResult.code, chapterResult.message);
  }
  const chapterIndices = chapterResult.indices;

  const runExecute = args.execute ?? executeExpert;
  let result: ExecuteExpertResult;
  try {
    result = await runExecute(
      {
        expert_key: LIBRARIAN_KEY,
        expert_version_id: LIBRARIAN_EXECUTE_EXPERT_VERSION_ID,
        manuscript_id: loaded.manuscript_id,
        manuscript_version_id: loaded.manuscript_version_id,
        content_hash: loaded.content_hash,
        mode: "live",
        manuscript_text: loaded.manuscript_text,
        series_id: loaded.series_id,
        series_order: loaded.series_order,
        prior_authoritative_manuscript_versions: [],
        review_scope: reviewScope,
        ...(chapterIndices && chapterIndices.length > 0
          ? { chapter_indices: chapterIndices }
          : {}),
      },
      {
        pinned: {
          manuscript_id: loaded.manuscript_id,
          manuscript_version_id: loaded.manuscript_version_id,
          content_hash: loaded.content_hash,
        },
      },
    );
  } catch (error) {
    return fail(
      "execute_failed",
      error instanceof Error
        ? error.message
        : "Librarian Execute Expert failed unexpectedly.",
    );
  }

  if (!result.ok) {
    const message =
      result.diagnostics?.[0] ??
      (result.error_code
        ? `Librarian Execute Expert failed (${result.error_code}).`
        : "Librarian Execute Expert failed.");
    return fail(
      (result.error_code as LibrarianExecuteUiFailure["error_code"]) ??
        "execute_failed",
      message,
      result.cost?.total_cost_usd,
    );
  }

  const live = result as LiveLibrarianExecuteResult;
  const review = live.review ?? null;
  const persistWarning =
    !live.published && Array.isArray(result.diagnostics) && result.diagnostics.length > 0
      ? result.diagnostics[0]!
      : null;
  const success: LibrarianExecuteUiSuccess = {
    ok: true,
    banners: LIBRARIAN_EXECUTE_UI_BANNERS,
    authoritative: false,
    published: Boolean(live.published),
    draft_review_id:
      typeof live.draft_review_id === "string" ? live.draft_review_id : null,
    persist_warning: persistWarning,
    status: live.status,
    manuscript_id: loaded.manuscript_id,
    manuscript_version_id: loaded.manuscript_version_id,
    content_hash: loaded.content_hash,
    title: loaded.title,
    review_scope: reviewScope,
    hard_cap_usd: LIBRARIAN_EXECUTE_HARD_CAP_USD,
    cost_usd: result.cost.total_cost_usd,
    model: result.provenance.model ?? null,
    provider: result.provenance.provider ?? null,
    runtime_ms: result.runtime_ms,
    workflow_id: result.workflow_id,
    summary: review?.summary ?? null,
    findings: findingsFromResult(result),
    review,
  };
  return success;
}

export { LIBRARIAN_EXECUTE_DEFAULT_REVIEW_SCOPE };
