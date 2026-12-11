/**
 * Live Line Editor pipeline for Execute Expert.
 * One hard-capped provider call → parse → normalize/validate → DB draft publish.
 * Authoritative remains false; Publishing Workflow Run is unchanged (LA-only).
 */

import {
  assertProviderCallAllowed,
  assertPublishAllowed,
} from "@/lib/editorial-workflow/provider-call-guard.ts";
import type { ReviewScope } from "@/lib/ai/review-engine.ts";
import type { ExpertCostLedger } from "@/lib/execute-expert/cost.ts";
import {
  LINE_EDITOR_KEY,
  LINE_EDITOR_VERSION,
  type LineBrief,
  type LineEditorReview,
} from "./contracts.ts";
import { LINE_EDITOR } from "./definition.ts";
import {
  LINE_EDITOR_LIVE_CHAPTERS,
  LINE_EDITOR_LIVE_HARD_CAP_USD,
  LINE_EDITOR_LIVE_MAX_EXCERPT_CHARS,
} from "./live-constants.ts";
import {
  extractFirstNChaptersOrTruncate,
  extractSelectedChaptersOrTruncate,
} from "./live-hard-cap.ts";
import {
  applyLineEditorSystemOwnedFields,
  buildLineEditorLiveSystemPrompt,
  buildLineEditorLiveUserPrompt,
  extractLineEditorJson,
} from "./live-model-output.ts";
import type { LineEditorLiveProvider } from "./live-provider.ts";
import { assertLineEditorLiveHardCap } from "./live-provider.ts";
import {
  LIVE_LINE_EDITOR_PIPELINE_PHASES,
  type LiveLineEditorExecutionOptions,
  type LiveLineEditorPipelinePhase,
  type LiveLineEditorRequest,
} from "./live-types.ts";
import {
  defaultPersistLineEditorDraft,
  type PersistLineEditorDraftFn,
} from "./publish-db.ts";
import { publishLineEditorReviewDraft } from "./publish-draft.ts";

export function resolveLineEditorLiveReviewScope(
  requested?: ReviewScope,
): ReviewScope {
  const scope = requested ?? "chapter";
  if (!LINE_EDITOR.scopeCompatibility.includes(scope)) {
    throw new Error(
      `Line Editor review_scope "${scope}" is not in scopeCompatibility (${LINE_EDITOR.scopeCompatibility.join(", ")})`,
    );
  }
  return scope;
}

export function chaptersForLineEditorReviewScope(scope: ReviewScope): number {
  if (scope === "book") return LINE_EDITOR_LIVE_CHAPTERS;
  return 1;
}

export function maxExcerptCharsForLineEditorReviewScope(scope: ReviewScope): number {
  if (scope === "scene" || scope === "dialogue") {
    return Math.min(12_000, LINE_EDITOR_LIVE_MAX_EXCERPT_CHARS);
  }
  return LINE_EDITOR_LIVE_MAX_EXCERPT_CHARS;
}

export interface LiveLineEditorPipelineSuccess {
  ok: true;
  review: LineEditorReview;
  phases: readonly LiveLineEditorPipelinePhase[];
  published_draft: boolean;
  published: boolean;
  draft_review_id: string | null;
  /** Present when in-memory draft is valid but DB RPC persist failed. */
  persist_warning?: string | null;
}

export interface LiveLineEditorPipelineFailure {
  ok: false;
  code:
    | "parse_failed"
    | "structured_output_invalid"
    | "validation_failed"
    | "publish_failed"
    | "hard_cap_exceeded";
  message: string;
  phases: readonly LiveLineEditorPipelinePhase[];
  review: LineEditorReview | null;
  validation_errors: string[];
  blocked_by_hard_cap: boolean;
}

export type LiveLineEditorPipelineResult =
  | LiveLineEditorPipelineSuccess
  | LiveLineEditorPipelineFailure;

export function excerptManuscriptForLineEditorLive(
  manuscriptText: string,
  args?: {
    chapters?: number;
    maxChars?: number;
    chapterIndices?: readonly number[];
  },
): string {
  const chapters = args?.chapters ?? LINE_EDITOR_LIVE_CHAPTERS;
  const maxChars = args?.maxChars ?? LINE_EDITOR_LIVE_MAX_EXCERPT_CHARS;
  if (args?.chapterIndices && args.chapterIndices.length > 0) {
    return extractSelectedChaptersOrTruncate(manuscriptText, args.chapterIndices, {
      maxChapters: chapters,
      maxChars,
    });
  }
  return extractFirstNChaptersOrTruncate(manuscriptText, chapters, maxChars);
}

/** Empty live intake — never inject dry-run synthetic handoff fixtures into real manuscripts. */
export function emptyLineEditorLiveBrief(): LineBrief {
  return {
    expert_key: LINE_EDITOR_KEY,
    expert_version: LINE_EDITOR_VERSION,
    brief_version: "line_brief@v1",
    status: "intake_only",
    memo_recommendation: null,
    entry_count: 0,
    entries: [],
    memo_section_excerpts: [],
    next_best_action: "No Literary Agent handoff brief supplied; assess from manuscript excerpt only.",
  };
}

function resolveBrief(request: LiveLineEditorRequest): LineBrief {
  if (request.intake_brief) return request.intake_brief;
  return emptyLineEditorLiveBrief();
}

async function walkPhase(
  phase: LiveLineEditorPipelinePhase,
  options: LiveLineEditorExecutionOptions,
): Promise<void> {
  await assertProviderCallAllowed(options.shouldCancel ?? options.providerCallHooks?.shouldCancel);
  await options.onPhase?.(phase);
  await options.onExecutionHeartbeat?.();
  await options.providerCallHooks?.onExecutionHeartbeat?.();
  if (phase === "publishing") {
    await assertPublishAllowed(options.shouldCancel ?? options.providerCallHooks?.shouldCancel);
  }
}

export async function runLineEditorLivePipeline(args: {
  request: LiveLineEditorRequest;
  options: LiveLineEditorExecutionOptions;
  provider: LineEditorLiveProvider;
  ledger: ExpertCostLedger;
  workflowId: string;
}): Promise<LiveLineEditorPipelineResult> {
  const { request, options, provider, ledger, workflowId } = args;
  const hardCapUsd = options.hardCapUsd ?? LINE_EDITOR_LIVE_HARD_CAP_USD;
  const phases = LIVE_LINE_EDITOR_PIPELINE_PHASES;
  const persistDraft: PersistLineEditorDraftFn =
    options.persistDraft ?? defaultPersistLineEditorDraft;

  for (const phase of ["queued", "validating", "preparing"] as const) {
    await walkPhase(phase, options);
  }

  const brief = resolveBrief(request);
  await walkPhase("intake_from_handoff", options);

  let reviewScope: ReviewScope;
  try {
    reviewScope = resolveLineEditorLiveReviewScope(request.review_scope);
  } catch (error) {
    const message = error instanceof Error ? error.message : "invalid review_scope";
    return {
      ok: false,
      code: "validation_failed",
      message,
      phases,
      review: null,
      validation_errors: [message],
      blocked_by_hard_cap: false,
    };
  }

  const selectedCount = Array.isArray(request.chapter_indices)
    ? request.chapter_indices.length
    : 0;
  const chapterBudget = Math.min(
    LINE_EDITOR_LIVE_CHAPTERS,
    Math.max(chaptersForLineEditorReviewScope(reviewScope), selectedCount || 0),
  );
  const excerpt = excerptManuscriptForLineEditorLive(request.manuscript_text, {
    chapters: chapterBudget,
    maxChars: maxExcerptCharsForLineEditorReviewScope(reviewScope),
    chapterIndices: request.chapter_indices,
  });
  const system = buildLineEditorLiveSystemPrompt();
  const user = buildLineEditorLiveUserPrompt({
    brief,
    manuscriptExcerpt: excerpt,
  });

  try {
    assertLineEditorLiveHardCap({
      system,
      user,
      model: provider.model,
      accruedUsd: ledger.finalize(0).total_cost_usd,
      hardCapUsd,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "hard cap blocked live call";
    return {
      ok: false,
      code: "hard_cap_exceeded",
      message,
      phases,
      review: null,
      validation_errors: [message],
      blocked_by_hard_cap: true,
    };
  }

  await walkPhase("live_review", options);
  const response = await provider.complete(
    { role: "line_editor_review", system, user },
    {
      shouldCancel: options.shouldCancel ?? options.providerCallHooks?.shouldCancel,
      abortSignal: options.abortSignal ?? options.providerCallHooks?.abortSignal,
      onExecutionHeartbeat:
        options.onExecutionHeartbeat ?? options.providerCallHooks?.onExecutionHeartbeat,
      accruedUsd: ledger.finalize(0).total_cost_usd,
      hardCapUsd,
    },
  );

  ledger.record({
    role: "line_editor_review",
    provider: response.provider,
    model: response.model,
    usage: response.usage,
    durationMs: response.durationMs,
    costUsd: response.costUsd,
  });

  const extracted = extractLineEditorJson(response.content, {
    finishReason: response.finishReason,
  });
  if (!extracted.ok) {
    const code =
      extracted.failure_class === "truncated_json"
        ? "structured_output_invalid"
        : "parse_failed";
    return {
      ok: false,
      code,
      message: extracted.message,
      phases,
      review: null,
      validation_errors: [extracted.message],
      blocked_by_hard_cap: false,
    };
  }

  const bound = applyLineEditorSystemOwnedFields(extracted.value, {
    manuscript_id: request.manuscript_id,
    manuscript_version_id: request.manuscript_version_id,
    content_hash: request.content_hash,
    intake_brief_entry_count: brief.entry_count,
    memo_recommendation: brief.memo_recommendation,
    repaired_truncated: extracted.repaired,
  });

  await walkPhase("normalize", options);
  await walkPhase("validate", options);

  let prepared;
  try {
    prepared = publishLineEditorReviewDraft(bound);
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "malformed review findings threw during draft publish";
    return {
      ok: false,
      code: "validation_failed",
      message,
      phases,
      review: bound,
      validation_errors: [message],
      blocked_by_hard_cap: false,
    };
  }

  if (!prepared.ok) {
    return {
      ok: false,
      code: "validation_failed",
      message: prepared.validation.errors.join("; ") || "validation failed",
      phases,
      review: bound,
      validation_errors: prepared.validation.errors,
      blocked_by_hard_cap: false,
    };
  }

  await walkPhase("publishing", options);

  const persisted = await persistDraft({
    review: prepared.review,
    workflowId,
    provider: response.provider,
    model: response.model,
    metadata: {
      hard_cap_usd: hardCapUsd,
      source: "live_execute_expert",
      review_scope: reviewScope,
    },
  });

  if (!persisted.ok) {
    if (persisted.code === "validation_failed") {
      return {
        ok: false,
        code: "validation_failed",
        message: persisted.message,
        phases,
        review: persisted.review ?? prepared.review,
        validation_errors: [persisted.message],
        blocked_by_hard_cap: false,
      };
    }
    // Soft-degrade: keep the paid in-memory draft when DB RPC/migration is missing.
    await options.onPhase?.("completed");
    await options.onExecutionHeartbeat?.();
    await options.providerCallHooks?.onExecutionHeartbeat?.();
    return {
      ok: true,
      review: prepared.review,
      phases,
      published_draft: false,
      published: false,
      draft_review_id: null,
      persist_warning: persisted.message,
    };
  }

  // Draft is already committed — do not re-check cancel on completed (would misreport
  // a persisted review as cancelled/unpublished).
  await options.onPhase?.("completed");
  await options.onExecutionHeartbeat?.();
  await options.providerCallHooks?.onExecutionHeartbeat?.();

  return {
    ok: true,
    review: persisted.review,
    phases,
    published_draft: true,
    published: true,
    draft_review_id: persisted.review_id,
    persist_warning: null,
  };
}
