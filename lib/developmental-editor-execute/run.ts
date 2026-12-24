/**
 * Manuscript-page Developmental Editor live Execute Expert runner.
 * Publishing Workflow Run remains Literary Agent only — this is the DE path.
 */

import { listLineEditorChapterHeadings } from "@/experts/line-editor/live-hard-cap.ts";
import {
  DEVELOPMENTAL_EDITOR_EXECUTE_ACK,
  DEVELOPMENTAL_EDITOR_EXECUTE_EXPERT_VERSION_ID,
  DEVELOPMENTAL_EDITOR_EXECUTE_HARD_CAP_USD,
  DEVELOPMENTAL_EDITOR_EXECUTE_UI_BANNERS,
} from "@/experts/developmental-editor/execute-ui-constants.ts";
import {
  DEVELOPMENTAL_EDITOR_KEY,
  type DevelopmentalEditorReview,
} from "@/experts/developmental-editor/contracts.ts";
import { isDevelopmentalEditorLiveExecutionAllowed } from "@/experts/developmental-editor/live-flags.ts";
import { executeExpert } from "@/lib/execute-expert/execute.ts";
import type { ExecuteExpertResult } from "@/lib/execute-expert/types.ts";
import { isAllowedSecFetchSite } from "@/lib/line-editor-dry-draft/sec-fetch.ts";
import type {
  DevelopmentalEditorExecuteFindingView,
  DevelopmentalEditorExecuteSnapshot,
  DevelopmentalEditorExecuteUiFailure,
  DevelopmentalEditorExecuteUiResult,
  DevelopmentalEditorExecuteUiSuccess,
} from "./types.ts";

type LiveDevelopmentalEditorExecuteResult = ExecuteExpertResult & {
  review?: DevelopmentalEditorReview | null;
  draft_review_id?: string | null;
};

export interface RunDevelopmentalEditorExecuteArgs {
  manuscriptId: unknown;
  ack: unknown;
  /** Read only these chapters (0-based). Omitted or empty means the whole book. */
  chapterIndices?: number[];
  secFetchSite?: string | null;
  loadSnapshot?: (
    manuscriptId: string,
  ) => Promise<DevelopmentalEditorExecuteSnapshot | DevelopmentalEditorExecuteUiFailure>;
  /** Test seam — bypasses provider; production uses public executeExpert. */
  execute?: typeof executeExpert;
}

function fail(
  error_code: DevelopmentalEditorExecuteUiFailure["error_code"],
  error_message: string,
  cost_usd?: number,
): DevelopmentalEditorExecuteUiFailure {
  return { ok: false, error_code, error_message, ...(cost_usd ? { cost_usd } : {}) };
}

function isSnapshot(
  value: DevelopmentalEditorExecuteSnapshot | DevelopmentalEditorExecuteUiFailure,
): value is DevelopmentalEditorExecuteSnapshot {
  return !("ok" in value);
}

function findingsFromResult(
  result: ExecuteExpertResult,
): DevelopmentalEditorExecuteFindingView[] {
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
        success_criterion?: string | null;
        priority_rank?: number | null;
      };
      return {
        id: f.finding_id ?? f.id ?? "finding",
        issue_type: f.issue_type ?? "other",
        severity: f.severity ?? null,
        observation: f.observation ?? "",
        recommendation: f.recommendation ?? null,
        success_criterion: f.success_criterion ?? null,
        priority_rank: f.priority_rank ?? null,
      };
    });
  }

  const readFindings = result.read_model?.findings;
  if (!readFindings) return [];
  return readFindings.map((f) => ({
    id: f.id,
    issue_type: String((f as { issue_type?: string }).issue_type ?? "other"),
    severity: (f as { severity?: string | null }).severity ?? null,
    observation: String((f as { observation?: string }).observation ?? ""),
    recommendation: (f as { recommendation?: string | null }).recommendation ?? null,
    success_criterion:
      (f as { success_criterion?: string | null }).success_criterion ?? null,
    priority_rank: (f as { priority_rank?: number | null }).priority_rank ?? null,
  }));
}

export async function runDevelopmentalEditorExecuteForManuscript(
  args: RunDevelopmentalEditorExecuteArgs,
): Promise<DevelopmentalEditorExecuteUiResult> {
  if (!isAllowedSecFetchSite(args.secFetchSite ?? null)) {
    return fail(
      "cross_site_forbidden",
      "Cross-site requests are not allowed for Developmental Editor Execute Expert.",
    );
  }

  if (args.ack !== DEVELOPMENTAL_EDITOR_EXECUTE_ACK) {
    return fail(
      "ack_required",
      `Spend acknowledgement required. Check the box to send ${DEVELOPMENTAL_EDITOR_EXECUTE_ACK}.`,
    );
  }

  if (typeof args.manuscriptId !== "string" || !args.manuscriptId.trim()) {
    return fail("malformed_request", "A manuscript id is required.");
  }
  const manuscriptId = args.manuscriptId.trim();

  if (!isDevelopmentalEditorLiveExecutionAllowed()) {
    return fail(
      "live_disabled",
      "Live Developmental Editor Execute Expert is not enabled in this environment.",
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
      const { loadDevelopmentalEditorExecuteSnapshot } = await import("./load.ts");
      return loadDevelopmentalEditorExecuteSnapshot(id);
    });
  const loadedWhole = await loader(manuscriptId);
  if (!isSnapshot(loadedWhole)) return loadedWhole;
  let loaded = loadedWhole;
  if (Array.isArray(args.chapterIndices) && args.chapterIndices.length > 0) {
    const text = selectChapterText(loadedWhole.manuscript_text, args.chapterIndices);
    if (!text) return fail("malformed_request", "Those chapters were not found in the current draft.");
    loaded = { ...loadedWhole, manuscript_text: text };
  }

  const runExecute = args.execute ?? executeExpert;
  let result: ExecuteExpertResult;
  try {
    result = await runExecute(
      {
        expert_key: DEVELOPMENTAL_EDITOR_KEY,
        expert_version_id: DEVELOPMENTAL_EDITOR_EXECUTE_EXPERT_VERSION_ID,
        manuscript_id: loaded.manuscript_id,
        manuscript_version_id: loaded.manuscript_version_id,
        content_hash: loaded.content_hash,
        mode: "live",
        manuscript_text: loaded.manuscript_text,
        series_id: loaded.series_id,
        series_order: loaded.series_order,
        prior_authoritative_manuscript_versions: [],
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
    return fail(
      "execute_failed",
      error instanceof Error
        ? error.message
        : "Developmental Editor Execute Expert failed unexpectedly.",
    );
  }

  if (!result.ok) {
    // Always leave a trace in the server logs so failures can be diagnosed.
    console.error("[developmental-editor] run failed", {
      manuscript_id: loaded.manuscript_id,
      error_code: result.error_code,
      diagnostics: result.diagnostics,
    });
    // Never throw away a review the author paid for: if the model's review came
    // back but failed a check or could not be saved, show it with a warning.
    const salvaged = (result as { review?: DevelopmentalEditorReview | null }).review ?? null;
    if (
      salvaged &&
      (result.error_code === "validation_failed" || result.error_code === "publish_failed") &&
      (salvaged.summary || (salvaged.findings ?? []).length > 0)
    ) {
      return {
        ok: true,
        banners: DEVELOPMENTAL_EDITOR_EXECUTE_UI_BANNERS,
        authoritative: false,
        published: false,
        persist_warning:
          "This review was not saved because it failed a quality check: " +
          (result.diagnostics ?? []).join("; "),
        draft_review_id: null,
        status: "draft",
        manuscript_id: loaded.manuscript_id,
        manuscript_version_id: loaded.manuscript_version_id,
        content_hash: loaded.content_hash,
        title: loaded.title,
        hard_cap_usd: DEVELOPMENTAL_EDITOR_EXECUTE_HARD_CAP_USD,
        cost_usd: result.cost.total_cost_usd,
        model: result.provenance.model ?? null,
        provider: result.provenance.provider ?? null,
        runtime_ms: result.runtime_ms,
        workflow_id: result.workflow_id,
        brief_entry_count: loaded.intake_brief?.entry_count ?? 0,
        used_handoff_brief: Boolean(loaded.intake_brief),
        summary: salvaged.summary ?? null,
        priority: salvaged.priority ?? null,
        findings: (salvaged.findings ?? []).map((f, i) => ({
          id: f.finding_id || `finding-${i + 1}`,
          issue_type: String(f.issue_type ?? "other"),
          severity: f.severity ?? null,
          observation: [f.title, f.observation].filter(Boolean).join(": "),
          recommendation: f.recommendation ?? null,
          success_criterion: f.success_criterion ?? null,
          priority_rank: f.priority_rank ?? i + 1,
        })) as DevelopmentalEditorExecuteUiSuccess["findings"],
        review: salvaged,
        brief: loaded.intake_brief,
      } as DevelopmentalEditorExecuteUiSuccess;
    }
    const message =
      result.diagnostics?.[0] ??
      (result.error_code
        ? `Developmental Editor Execute Expert failed (${result.error_code}).`
        : "Developmental Editor Execute Expert failed.");
    return fail(
      (result.error_code as DevelopmentalEditorExecuteUiFailure["error_code"]) ??
        "execute_failed",
      message,
      result.cost?.total_cost_usd,
    );
  }

  const live = result as LiveDevelopmentalEditorExecuteResult;
  const review = live.review ?? null;
  const success: DevelopmentalEditorExecuteUiSuccess = {
    ok: true,
    banners: DEVELOPMENTAL_EDITOR_EXECUTE_UI_BANNERS,
    authoritative: false,
    published: Boolean(live.published),
    draft_review_id:
      typeof live.draft_review_id === "string" ? live.draft_review_id : null,
    status: live.status,
    manuscript_id: loaded.manuscript_id,
    manuscript_version_id: loaded.manuscript_version_id,
    content_hash: loaded.content_hash,
    title: loaded.title,
    hard_cap_usd: DEVELOPMENTAL_EDITOR_EXECUTE_HARD_CAP_USD,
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

/** The text of the chosen chapters, in book order, or null when none are found. */
export function selectChapterText(text: string, chapterIndices: readonly number[]): string | null {
  const wanted = new Set(chapterIndices);
  const parts = listLineEditorChapterHeadings(text)
    .filter((h) => wanted.has(h.index))
    .map((h) => text.slice(h.start, h.end).trim());
  return parts.length ? parts.join("\n\n") : null;
}
