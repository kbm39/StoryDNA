/**
 * Manuscript-page Line Editor live Execute Expert runner.
 * Publishing Workflow Run remains Literary Agent only — this is the LE path.
 */

import {
  LINE_EDITOR_EXECUTE_ACK,
  LINE_EDITOR_EXECUTE_DEFAULT_REVIEW_SCOPE,
  LINE_EDITOR_EXECUTE_EXPERT_VERSION_ID,
  LINE_EDITOR_EXECUTE_HARD_CAP_USD,
  LINE_EDITOR_EXECUTE_REVIEW_SCOPES,
  LINE_EDITOR_EXECUTE_UI_BANNERS,
  type LineEditorExecuteReviewScope,
} from "@/experts/line-editor/execute-ui-constants.ts";
import {
  LINE_EDITOR_KEY,
  type LineEditorReview,
} from "@/experts/line-editor/contracts.ts";
import { isLineEditorLiveExecutionAllowed } from "@/experts/line-editor/live-flags.ts";
import { listLineEditorChapterHeadings } from "@/experts/line-editor/live-hard-cap.ts";
import { executeExpert } from "@/lib/execute-expert/execute.ts";
import type { ExecuteExpertResult } from "@/lib/execute-expert/types.ts";
import { isAllowedSecFetchSite } from "@/lib/line-editor-dry-draft/sec-fetch.ts";
import type {
  LineEditorExecuteFindingView,
  LineEditorExecuteSnapshot,
  LineEditorExecuteUiFailure,
  LineEditorExecuteUiResult,
  LineEditorExecuteUiSuccess,
} from "./types.ts";

type LiveLineEditorExecuteResult = ExecuteExpertResult & {
  review?: LineEditorReview | null;
  draft_review_id?: string | null;
};

export interface RunLineEditorExecuteArgs {
  manuscriptId: unknown;
  ack: unknown;
  reviewScope: unknown;
  /** Optional 0-based CHAPTER heading indices from the Execute UI. */
  chapterIndices?: unknown;
  secFetchSite?: string | null;
  loadSnapshot?: (
    manuscriptId: string,
  ) => Promise<LineEditorExecuteSnapshot | LineEditorExecuteUiFailure>;
  /** Test seam — bypasses provider; production uses public executeExpert. */
  execute?: typeof executeExpert;
}

function fail(
  error_code: LineEditorExecuteUiFailure["error_code"],
  error_message: string,
  cost_usd?: number,
): LineEditorExecuteUiFailure {
  return { ok: false, error_code, error_message, ...(cost_usd ? { cost_usd } : {}) };
}

function isSnapshot(
  value: LineEditorExecuteSnapshot | LineEditorExecuteUiFailure,
): value is LineEditorExecuteSnapshot {
  return !("ok" in value);
}

function parseReviewScope(
  value: unknown,
):
  | { ok: true; scope: LineEditorExecuteReviewScope }
  | { ok: false; code: "review_scope_required" | "review_scope_invalid"; message: string } {
  if (value == null || value === "") {
    return {
      ok: false,
      code: "review_scope_required",
      message:
        "Choose a ReviewScope (book, chapter, scene, or dialogue) before running Line Editor.",
    };
  }
  if (typeof value !== "string") {
    return {
      ok: false,
      code: "review_scope_invalid",
      message: "ReviewScope must be a string.",
    };
  }
  const scope = value.trim() as LineEditorExecuteReviewScope;
  if (
    !(LINE_EDITOR_EXECUTE_REVIEW_SCOPES as readonly string[]).includes(scope)
  ) {
    return {
      ok: false,
      code: "review_scope_invalid",
      message: `ReviewScope "${value}" is not supported for Line Editor. Use book, chapter, scene, or dialogue.`,
    };
  }
  return { ok: true, scope };
}

function parseChapterIndices(
  value: unknown,
  scope: LineEditorExecuteReviewScope,
  options?: { hasChapterHeadings?: boolean },
):
  | { ok: true; indices: number[] | undefined }
  | {
      ok: false;
      code: "chapter_selection_required" | "chapter_selection_invalid";
      message: string;
    } {
  const hasChapterHeadings = options?.hasChapterHeadings ?? true;
  const singleChapterScope = scope === "scene" || scope === "dialogue";
  const requirePick =
    hasChapterHeadings && (scope === "chapter" || singleChapterScope);

  if (value == null || value === "") {
    if (requirePick) {
      return {
        ok: false,
        code: "chapter_selection_required",
        message:
          "Select at least one chapter for chapter/scene/dialogue ReviewScope before running Line Editor.",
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
          "Select at least one chapter for chapter/scene/dialogue ReviewScope before running Line Editor.",
      };
    }
    return { ok: true, indices: undefined };
  }
  if (singleChapterScope && unique.length !== 1) {
    return {
      ok: false,
      code: "chapter_selection_invalid",
      message: `${scope === "dialogue" ? "Dialogue" : "Scene"} ReviewScope requires exactly one selected chapter.`,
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
): LineEditorExecuteFindingView[] {
  const fromFindings = result.findings;
  if (Array.isArray(fromFindings) && fromFindings.length > 0) {
    return fromFindings.map((raw) => {
      const f = raw as {
        finding_id?: string;
        id?: string;
        issue_type?: string;
        severity?: string | null;
        observation?: string;
        recommendation?: string | null;
        suggested_alternatives?: string[] | null;
        success_criterion?: string | null;
        priority_rank?: number | null;
      };
      const alternatives = Array.isArray(f.suggested_alternatives)
        ? f.suggested_alternatives.filter(
            (item): item is string => typeof item === "string" && item.trim().length > 0,
          )
        : [];
      return {
        id: f.finding_id ?? f.id ?? "finding",
        issue_type: f.issue_type ?? "other",
        severity: f.severity ?? null,
        observation: f.observation ?? "",
        recommendation: f.recommendation ?? null,
        suggested_alternatives: alternatives,
        success_criterion: f.success_criterion ?? null,
        priority_rank: f.priority_rank ?? null,
      };
    });
  }

  const readFindings = result.read_model?.findings;
  if (!readFindings) return [];
  return readFindings.map((f) => {
    const rawAlternatives = (f as { suggested_alternatives?: string[] | null })
      .suggested_alternatives;
    const alternatives = Array.isArray(rawAlternatives)
      ? rawAlternatives.filter(
          (item): item is string => typeof item === "string" && item.trim().length > 0,
        )
      : [];
    return {
      id: f.id,
      issue_type: String((f as { issue_type?: string }).issue_type ?? "other"),
      severity: (f as { severity?: string | null }).severity ?? null,
      observation: String((f as { observation?: string }).observation ?? ""),
      recommendation: (f as { recommendation?: string | null }).recommendation ?? null,
      suggested_alternatives: alternatives,
      success_criterion:
        (f as { success_criterion?: string | null }).success_criterion ?? null,
      priority_rank: (f as { priority_rank?: number | null }).priority_rank ?? null,
    };
  });
}

export async function runLineEditorExecuteForManuscript(
  args: RunLineEditorExecuteArgs,
): Promise<LineEditorExecuteUiResult> {
  if (!isAllowedSecFetchSite(args.secFetchSite ?? null)) {
    return fail(
      "cross_site_forbidden",
      "Cross-site requests are not allowed for Line Editor Execute Expert.",
    );
  }

  if (args.ack !== LINE_EDITOR_EXECUTE_ACK) {
    return fail(
      "ack_required",
      `Spend acknowledgement required. Check the box to send ${LINE_EDITOR_EXECUTE_ACK}.`,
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

  if (!isLineEditorLiveExecutionAllowed()) {
    return fail(
      "live_disabled",
      "Live Line Editor Execute Expert is not enabled in this environment.",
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
      const { loadLineEditorExecuteSnapshot } = await import("./load.ts");
      return loadLineEditorExecuteSnapshot(id);
    });
  const loaded = await loader(manuscriptId);
  if (!isSnapshot(loaded)) return loaded;

  const hasChapterHeadings =
    listLineEditorChapterHeadings(loaded.manuscript_text).length > 0;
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
        expert_key: LINE_EDITOR_KEY,
        expert_version_id: LINE_EDITOR_EXECUTE_EXPERT_VERSION_ID,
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
        intake_brief: loaded.intake_brief ?? undefined,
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
    // Provider/stream throws must stay in-panel — never reject the server action.
    return fail(
      "execute_failed",
      error instanceof Error
        ? error.message
        : "Line Editor Execute Expert failed unexpectedly.",
    );
  }

  if (!result.ok) {
    const message =
      result.diagnostics?.[0] ??
      (result.error_code
        ? `Line Editor Execute Expert failed (${result.error_code}).`
        : "Line Editor Execute Expert failed.");
    return fail(
      (result.error_code as LineEditorExecuteUiFailure["error_code"]) ??
        "execute_failed",
      message,
      result.cost?.total_cost_usd,
    );
  }

  const live = result as LiveLineEditorExecuteResult;
  const review = live.review ?? null;
  const persistWarning =
    !live.published && Array.isArray(result.diagnostics) && result.diagnostics.length > 0
      ? result.diagnostics[0]!
      : null;
  const success: LineEditorExecuteUiSuccess = {
    ok: true,
    banners: LINE_EDITOR_EXECUTE_UI_BANNERS,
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
    hard_cap_usd: LINE_EDITOR_EXECUTE_HARD_CAP_USD,
    cost_usd: result.cost.total_cost_usd,
    model: result.provenance.model ?? null,
    provider: result.provenance.provider ?? null,
    runtime_ms: result.runtime_ms,
    workflow_id: result.workflow_id,
    brief_entry_count: loaded.intake_brief?.entry_count ?? 0,
    used_handoff_brief: Boolean(loaded.intake_brief),
    summary: review?.summary ?? null,
    priority: review?.priority ?? null,
    findings: findingsFromResult(result),
    review,
    brief: loaded.intake_brief,
  };
  return success;
}

export { LINE_EDITOR_EXECUTE_DEFAULT_REVIEW_SCOPE };
