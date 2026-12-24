/**
 * Manuscript-page Military Expert live Execute Expert runner.
 * Publishing Workflow Run remains Literary Agent only — this is the Military path.
 */

import {
  MILITARY_EXPERT_EXECUTE_ACK,
  MILITARY_EXPERT_EXECUTE_DEFAULT_REVIEW_SCOPE,
  MILITARY_EXPERT_EXECUTE_EXPERT_VERSION_ID,
  MILITARY_EXPERT_EXECUTE_HARD_CAP_USD,
  MILITARY_EXPERT_EXECUTE_REVIEW_SCOPES,
  MILITARY_EXPERT_EXECUTE_UI_BANNERS,
  type MilitaryExpertExecuteReviewScope,
} from "@/experts/military-expert/execute-ui-constants.ts";
import {
  MILITARY_EXPERT_KEY,
  type MilitaryExpertReview,
} from "@/experts/military-expert/contracts.ts";
import { isMilitaryExpertLiveExecutionAllowed } from "@/experts/military-expert/live-flags.ts";
import { listMilitaryExpertChapterHeadings } from "@/experts/military-expert/live-hard-cap.ts";
import { executeExpert } from "@/lib/execute-expert/execute.ts";
import type { ExecuteExpertResult } from "@/lib/execute-expert/types.ts";
import { isAllowedSecFetchSite } from "@/lib/line-editor-dry-draft/sec-fetch.ts";
import type {
  MilitaryExpertExecuteFindingView,
  MilitaryExpertExecuteSnapshot,
  MilitaryExpertExecuteUiFailure,
  MilitaryExpertExecuteUiResult,
  MilitaryExpertExecuteUiSuccess,
} from "./types.ts";

type LiveMilitaryExpertExecuteResult = ExecuteExpertResult & {
  review?: MilitaryExpertReview | null;
  draft_review_id?: string | null;
};

export interface RunMilitaryExpertExecuteArgs {
  manuscriptId: unknown;
  ack: unknown;
  reviewScope: unknown;
  /** Optional 0-based CHAPTER heading indices from the Execute UI. */
  chapterIndices?: unknown;
  secFetchSite?: string | null;
  loadSnapshot?: (
    manuscriptId: string,
  ) => Promise<MilitaryExpertExecuteSnapshot | MilitaryExpertExecuteUiFailure>;
  /** Test seam — bypasses provider; production uses public executeExpert. */
  execute?: typeof executeExpert;
}

function fail(
  error_code: MilitaryExpertExecuteUiFailure["error_code"],
  error_message: string,
  cost_usd?: number,
): MilitaryExpertExecuteUiFailure {
  return { ok: false, error_code, error_message, ...(cost_usd ? { cost_usd } : {}) };
}

function isSnapshot(
  value: MilitaryExpertExecuteSnapshot | MilitaryExpertExecuteUiFailure,
): value is MilitaryExpertExecuteSnapshot {
  return !("ok" in value);
}

function parseReviewScope(
  value: unknown,
):
  | { ok: true; scope: MilitaryExpertExecuteReviewScope }
  | { ok: false; code: "review_scope_required" | "review_scope_invalid"; message: string } {
  if (value == null || value === "") {
    return {
      ok: false,
      code: "review_scope_required",
      message:
        "Choose a ReviewScope (book, chapter, or scene) before running Military Expert.",
    };
  }
  if (typeof value !== "string") {
    return {
      ok: false,
      code: "review_scope_invalid",
      message: "ReviewScope must be a string.",
    };
  }
  const scope = value.trim() as MilitaryExpertExecuteReviewScope;
  if (
    !(MILITARY_EXPERT_EXECUTE_REVIEW_SCOPES as readonly string[]).includes(scope)
  ) {
    return {
      ok: false,
      code: "review_scope_invalid",
      message: `ReviewScope "${value}" is not supported for Military Expert. Use book, chapter, or scene.`,
    };
  }
  return { ok: true, scope };
}

function parseChapterIndices(
  value: unknown,
  scope: MilitaryExpertExecuteReviewScope,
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
          "Select at least one chapter for chapter/scene ReviewScope before running Military Expert.",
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
          "Select at least one chapter for chapter/scene ReviewScope before running Military Expert.",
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
): MilitaryExpertExecuteFindingView[] {
  const fromFindings = result.findings;
  if (Array.isArray(fromFindings) && fromFindings.length > 0) {
    return fromFindings.map((raw) => {
      const f = raw as {
        finding_id?: string;
        id?: string;
        category?: string;
        realism_status?: string | null;
        severity?: string | null;
        observation?: string;
        recommendation?: string | null;
        operational_impact?: string | null;
      };
      return {
        id: f.finding_id ?? f.id ?? "finding",
        category: f.category ?? "overall_operational_realism",
        realism_status: f.realism_status ?? null,
        severity: f.severity ?? null,
        observation: f.observation ?? "",
        recommendation: f.recommendation ?? null,
        operational_impact: f.operational_impact ?? null,
      };
    });
  }

  const readFindings = result.read_model?.findings;
  if (!readFindings) return [];
  return readFindings.map((f) => ({
    id: f.id,
    category: String((f as { category?: string }).category ?? "overall_operational_realism"),
    realism_status: (f as { realism_status?: string | null }).realism_status ?? null,
    severity: (f as { severity?: string | null }).severity ?? null,
    observation: String((f as { observation?: string }).observation ?? ""),
    recommendation: (f as { recommendation?: string | null }).recommendation ?? null,
    operational_impact:
      (f as { operational_impact?: string | null }).operational_impact ?? null,
  }));
}

export async function runMilitaryExpertExecuteForManuscript(
  args: RunMilitaryExpertExecuteArgs,
): Promise<MilitaryExpertExecuteUiResult> {
  if (!isAllowedSecFetchSite(args.secFetchSite ?? null)) {
    return fail(
      "cross_site_forbidden",
      "Cross-site requests are not allowed for Military Expert Execute Expert.",
    );
  }

  if (args.ack !== MILITARY_EXPERT_EXECUTE_ACK) {
    return fail(
      "ack_required",
      `Spend acknowledgement required. Check the box to send ${MILITARY_EXPERT_EXECUTE_ACK}.`,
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

  if (!isMilitaryExpertLiveExecutionAllowed()) {
    return fail(
      "live_disabled",
      "Live Military Expert Execute Expert is not enabled in this environment.",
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
      const { loadMilitaryExpertExecuteSnapshot } = await import("./load.ts");
      return loadMilitaryExpertExecuteSnapshot(id);
    });
  const loaded = await loader(manuscriptId);
  if (!isSnapshot(loaded)) return loaded;

  const hasChapterHeadings =
    listMilitaryExpertChapterHeadings(loaded.manuscript_text).length > 0;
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
        expert_key: MILITARY_EXPERT_KEY,
        expert_version_id: MILITARY_EXPERT_EXECUTE_EXPERT_VERSION_ID,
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
        : "Military Expert Execute Expert failed unexpectedly.",
    );
  }

  if (!result.ok) {
    const message =
      result.diagnostics?.[0] ??
      (result.error_code
        ? `Military Expert Execute Expert failed (${result.error_code}).`
        : "Military Expert Execute Expert failed.");
    return fail(
      (result.error_code as MilitaryExpertExecuteUiFailure["error_code"]) ??
        "execute_failed",
      message,
      result.cost?.total_cost_usd,
    );
  }

  const live = result as LiveMilitaryExpertExecuteResult;
  const review = live.review ?? null;
  const persistWarning =
    !live.published && Array.isArray(result.diagnostics) && result.diagnostics.length > 0
      ? result.diagnostics[0]!
      : null;
  const success: MilitaryExpertExecuteUiSuccess = {
    ok: true,
    banners: MILITARY_EXPERT_EXECUTE_UI_BANNERS,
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
    hard_cap_usd: MILITARY_EXPERT_EXECUTE_HARD_CAP_USD,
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

export { MILITARY_EXPERT_EXECUTE_DEFAULT_REVIEW_SCOPE };
