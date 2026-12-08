/**
 * Manuscript-page Developmental Editor dry draft (hard-capped, non-authoritative).
 * Builds intake brief from Literary Agent Call C rows + memo; does not flip catalog.
 */

import {
  DEVELOPMENTAL_EDITOR_DRY_DRAFT_ACK,
  DEVELOPMENTAL_EDITOR_DRY_DRAFT_HARD_CAP_USD,
} from "@/experts/developmental-editor/dry-draft-constants.ts";
import {
  DevelopmentalEditorDryDraftHardCapError,
  runDevelopmentalEditorDryDraft,
} from "@/experts/developmental-editor/dry-draft.ts";
import { buildDevelopmentalBriefFromHandoffPlan } from "@/experts/developmental-editor/from-handoff.ts";
import { LiteraryAgentChapterExtractionError } from "@/experts/literary-agent/two-chapter-paid-audit.ts";
import { getEditorialIssues, getRevisionCandidates } from "@/lib/agent-revisions.ts";
import { buildLiteraryAgentHandoffPlanFromRecords } from "@/lib/literary-agent-handoff";
import { memoContentForDisplay } from "@/lib/review-display.ts";
import { getManuscriptMeta, getManuscriptText, listReviews } from "@/lib/reviews.ts";
import { isDevelopmentalEditorDryDraftUiAllowed } from "./allow.ts";
import { isAllowedSecFetchSite } from "./sec-fetch.ts";
import {
  DEVELOPMENTAL_EDITOR_DRY_DRAFT_UI_BANNERS,
  type DevelopmentalEditorDryDraftUiFailure,
  type DevelopmentalEditorDryDraftUiResult,
} from "./types.ts";

export interface RunDevelopmentalEditorDryDraftForManuscriptArgs {
  manuscriptId: unknown;
  ack: unknown;
  secFetchSite?: string | null;
  hardCapUsd?: number;
  chapters?: number;
  model?: string;
  /** Test seam */
  loadContext?: (manuscriptId: string) => Promise<ManuscriptDryDraftContext | DevelopmentalEditorDryDraftUiFailure>;
  runDraft?: typeof runDevelopmentalEditorDryDraft;
}

export interface ManuscriptDryDraftContext {
  title: string;
  manuscriptText: string;
  issues: Awaited<ReturnType<typeof getEditorialIssues>>;
  candidates: Awaited<ReturnType<typeof getRevisionCandidates>>;
  memoContent: string | null;
}

function fail(
  error_code: DevelopmentalEditorDryDraftUiFailure["error_code"],
  error_message: string,
): DevelopmentalEditorDryDraftUiFailure {
  return { ok: false, error_code, error_message };
}

async function defaultLoadContext(
  manuscriptId: string,
): Promise<ManuscriptDryDraftContext | DevelopmentalEditorDryDraftUiFailure> {
  const meta = await getManuscriptMeta(manuscriptId);
  if (!meta) {
    return fail("malformed_request", "Manuscript not found.");
  }
  const text = await getManuscriptText(manuscriptId);
  if (!text || !text.trim()) {
    return fail(
      "no_manuscript_text",
      "This manuscript has no extracted text to draft against.",
    );
  }
  const [issues, candidates, reviews] = await Promise.all([
    getEditorialIssues(manuscriptId),
    getRevisionCandidates(manuscriptId),
    listReviews(manuscriptId),
  ]);
  const commercial = reviews.find((r) => r.perspective === "commercial");
  const memoContent = commercial?.content
    ? memoContentForDisplay(commercial.content)
    : null;
  return {
    title: meta.title,
    manuscriptText: text,
    issues,
    candidates,
    memoContent,
  };
}

export async function runDevelopmentalEditorDryDraftForManuscript(
  args: RunDevelopmentalEditorDryDraftForManuscriptArgs,
): Promise<DevelopmentalEditorDryDraftUiResult> {
  if (!isDevelopmentalEditorDryDraftUiAllowed()) {
    return fail(
      "dry_draft_ui_not_allowed",
      "Developmental Editor dry draft is available only in local development. It is not a Production execution path.",
    );
  }

  if (!isAllowedSecFetchSite(args.secFetchSite ?? null)) {
    return fail(
      "cross_site_forbidden",
      "Cross-site requests are not allowed for Developmental Editor dry draft.",
    );
  }

  if (args.ack !== DEVELOPMENTAL_EDITOR_DRY_DRAFT_ACK) {
    return fail(
      "ack_required",
      `Spend acknowledgement required. Check the box to send ${DEVELOPMENTAL_EDITOR_DRY_DRAFT_ACK}.`,
    );
  }

  if (typeof args.manuscriptId !== "string" || !args.manuscriptId.trim()) {
    return fail("malformed_request", "A manuscript id is required.");
  }
  const manuscriptId = args.manuscriptId.trim();

  if (!process.env.ANTHROPIC_API_KEY) {
    return fail(
      "api_key_missing",
      "ANTHROPIC_API_KEY is not set in this environment.",
    );
  }

  const loader = args.loadContext ?? defaultLoadContext;
  const loaded = await loader(manuscriptId);
  if ("ok" in loaded && loaded.ok === false) return loaded;

  const ctx = loaded as ManuscriptDryDraftContext;
  if (ctx.issues.length === 0 && !ctx.memoContent) {
    return fail(
      "no_intake_brief",
      "No Literary Agent issues or memo available to build a Developmental intake brief.",
    );
  }

  const plan = buildLiteraryAgentHandoffPlanFromRecords({
    issues: ctx.issues,
    candidates: ctx.candidates,
    memoContent: ctx.memoContent,
  });
  const brief = buildDevelopmentalBriefFromHandoffPlan(plan);
  if (brief.entry_count === 0) {
    return fail(
      "no_intake_brief",
      "The Literary Agent handoff did not route any Developmental Editor items.",
    );
  }

  const runDraft = args.runDraft ?? runDevelopmentalEditorDryDraft;
  try {
    const result = await runDraft({
      ack: DEVELOPMENTAL_EDITOR_DRY_DRAFT_ACK,
      hardCapUsd: args.hardCapUsd ?? DEVELOPMENTAL_EDITOR_DRY_DRAFT_HARD_CAP_USD,
      chapters: args.chapters,
      model: args.model,
      manuscriptText: ctx.manuscriptText,
      brief,
      title: ctx.title,
    });

    if (result.blockedByHardCap) {
      return fail(
        "hard_cap_blocked",
        result.error ?? "Hard cap blocked the Developmental dry draft call.",
      );
    }
    if (!result.ok || !result.draftContent) {
      const message = result.error ?? "Developmental dry draft failed.";
      if (/CHAPTER headings/i.test(message)) {
        return fail("chapter_headings_required", message);
      }
      return fail("dry_draft_failed", message);
    }

    return {
      ok: true,
      banners: DEVELOPMENTAL_EDITOR_DRY_DRAFT_UI_BANNERS,
      authoritative: false,
      status: "dry_draft_non_authoritative",
      manuscriptId,
      title: ctx.title,
      briefEntryCount: brief.entry_count,
      memoRecommendation: brief.memo_recommendation,
      chapters: result.chapters,
      model: result.model,
      wordCount: result.wordCount,
      hardCapUsd: result.hardCapUsd,
      costUsd: result.costUsd,
      accruedUsd: result.accruedUsd,
      usage: result.usage,
      draftChars: result.draftChars,
      draftContent: result.draftContent,
      draftPreview: result.draftPreview ?? result.draftContent.slice(0, 600),
      artifactPath: result.artifactPath,
      brief,
    };
  } catch (e) {
    if (e instanceof LiteraryAgentChapterExtractionError) {
      return fail(
        "chapter_headings_required",
        e.message,
      );
    }
    if (e instanceof DevelopmentalEditorDryDraftHardCapError) {
      return fail("hard_cap_blocked", e.message);
    }
    return fail(
      "dry_draft_failed",
      e instanceof Error ? e.message : String(e),
    );
  }
}
