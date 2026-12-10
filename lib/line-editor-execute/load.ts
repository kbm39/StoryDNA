import "server-only";

import { buildLineBriefFromHandoffPlan } from "@/experts/line-editor/from-handoff.ts";
import { getEditorialIssues, getRevisionCandidates } from "@/lib/agent-revisions.ts";
import { isValidContentHash } from "@/lib/execute-expert/pin.ts";
import { buildLiteraryAgentHandoffPlanFromRecords } from "@/lib/literary-agent-handoff";
import { memoContentForDisplay } from "@/lib/review-display.ts";
import {
  getManuscriptMeta,
  getManuscriptReviewContext,
  listReviews,
} from "@/lib/reviews.ts";
import type {
  LineEditorExecuteSnapshot,
  LineEditorExecuteUiFailure,
} from "./types.ts";

function fail(
  error_code: LineEditorExecuteUiFailure["error_code"],
  error_message: string,
): LineEditorExecuteUiFailure {
  return { ok: false, error_code, error_message };
}

/**
 * Load manuscript pin + text for Line Editor Execute Expert.
 * Attaches LA→Line intake brief when a handoff plan has line items; otherwise null
 * (live pipeline uses an empty brief).
 */
export async function loadLineEditorExecuteSnapshot(
  manuscriptId: string,
): Promise<LineEditorExecuteSnapshot | LineEditorExecuteUiFailure> {
  const meta = await getManuscriptMeta(manuscriptId);
  if (!meta) {
    return fail("manuscript_not_found", "Manuscript not found.");
  }

  const ctx = await getManuscriptReviewContext(manuscriptId);
  if (!ctx?.extractedText?.trim()) {
    return fail(
      "no_manuscript_text",
      "This manuscript has no extracted text for Line Editor Execute Expert.",
    );
  }
  if (!ctx.manuscriptVersionId) {
    return fail(
      "version_not_found",
      "This manuscript has no current version to pin for Execute Expert.",
    );
  }
  const contentHash = (ctx.contentHash ?? "").trim();
  if (!isValidContentHash(contentHash)) {
    return fail(
      "content_hash_missing",
      "This manuscript version has no valid content hash.",
    );
  }

  let intake_brief: LineEditorExecuteSnapshot["intake_brief"] = null;
  try {
    const [issues, candidates, reviews] = await Promise.all([
      getEditorialIssues(manuscriptId),
      getRevisionCandidates(manuscriptId),
      listReviews(manuscriptId),
    ]);
    const commercial = reviews.find((r) => r.perspective === "commercial");
    const memoContent = commercial?.content
      ? memoContentForDisplay(commercial.content)
      : null;
    if (issues.length > 0 || memoContent) {
      const plan = buildLiteraryAgentHandoffPlanFromRecords({
        issues,
        candidates,
        memoContent,
      });
      const brief = buildLineBriefFromHandoffPlan(plan);
      if (brief.entry_count > 0) {
        intake_brief = brief;
      }
    }
  } catch {
    // Handoff brief is optional for live Execute Expert.
    intake_brief = null;
  }

  return {
    title: meta.title || "Untitled manuscript",
    manuscript_id: meta.id,
    manuscript_version_id: ctx.manuscriptVersionId,
    content_hash: contentHash,
    manuscript_text: ctx.extractedText,
    series_id: meta.series_id ?? null,
    series_order: meta.series_order ?? null,
    intake_brief,
  };
}
