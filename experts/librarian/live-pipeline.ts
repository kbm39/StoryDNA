/**
 * Live Librarian pipeline for Execute Expert.
 * One hard-capped provider call → parse → normalize/validate → DB draft publish.
 * Authoritative remains false; Publishing Workflow Run is unchanged (LA-only).
 * No Literary Agent handoff brief — manuscript excerpt only.
 */

import {
  assertProviderCallAllowed,
  assertPublishAllowed,
} from "@/lib/editorial-workflow/provider-call-guard.ts";
import type { ReviewScope } from "@/lib/ai/review-engine.ts";
import type { ExpertCostLedger } from "@/lib/execute-expert/cost.ts";
import type { LibrarianReview, LibrarianReviewScope } from "./contracts.ts";
import { LIBRARIAN } from "./definition.ts";
import {
  LIBRARIAN_LIVE_CHAPTERS,
  LIBRARIAN_LIVE_HARD_CAP_USD,
  LIBRARIAN_LIVE_MAX_EXCERPT_CHARS,
} from "./live-constants.ts";
import {
  extractFirstNChaptersOrTruncate,
  extractSelectedChaptersOrTruncate,
} from "./live-hard-cap.ts";
import {
  applyLibrarianSystemOwnedFields,
  buildLibrarianLiveSystemPrompt,
  buildLibrarianLiveUserPrompt,
  extractLibrarianJson,
} from "./live-model-output.ts";
import type { LibrarianLiveProvider } from "./live-provider.ts";
import { assertLibrarianLiveHardCap } from "./live-provider.ts";
import {
  LIVE_LIBRARIAN_PIPELINE_PHASES,
  type LiveLibrarianExecutionOptions,
  type LiveLibrarianPipelinePhase,
  type LiveLibrarianRequest,
} from "./live-types.ts";
import {
  defaultPersistLibrarianDraft,
  type PersistLibrarianDraftFn,
} from "./publish-db.ts";
import { publishLibrarianReviewDraft } from "./publish-draft.ts";

export function resolveLibrarianLiveReviewScope(
  requested?: ReviewScope,
): ReviewScope {
  const scope = requested ?? "chapter";
  if (!LIBRARIAN.scopeCompatibility.includes(scope)) {
    throw new Error(
      `Librarian review_scope "${scope}" is not in scopeCompatibility (${LIBRARIAN.scopeCompatibility.join(", ")})`,
    );
  }
  return scope;
}

export function chaptersForLibrarianReviewScope(scope: ReviewScope): number {
  if (scope === "book") return LIBRARIAN_LIVE_CHAPTERS;
  return 1;
}

export function maxExcerptCharsForLibrarianReviewScope(scope: ReviewScope): number {
  if (scope === "scene") {
    return Math.min(12_000, LIBRARIAN_LIVE_MAX_EXCERPT_CHARS);
  }
  return LIBRARIAN_LIVE_MAX_EXCERPT_CHARS;
}

function contractReviewScopeForLive(scope: ReviewScope): LibrarianReviewScope {
  if (scope === "scene") return "scene";
  if (scope === "book") return "full_manuscript";
  return "sample";
}

export interface LiveLibrarianPipelineSuccess {
  ok: true;
  review: LibrarianReview;
  phases: readonly LiveLibrarianPipelinePhase[];
  published_draft: boolean;
  published: boolean;
  draft_review_id: string | null;
  /** Present when in-memory draft is valid but DB RPC persist failed. */
  persist_warning?: string | null;
}

export interface LiveLibrarianPipelineFailure {
  ok: false;
  code:
    | "parse_failed"
    | "structured_output_invalid"
    | "validation_failed"
    | "publish_failed"
    | "hard_cap_exceeded";
  message: string;
  phases: readonly LiveLibrarianPipelinePhase[];
  review: LibrarianReview | null;
  validation_errors: string[];
  blocked_by_hard_cap: boolean;
}

export type LiveLibrarianPipelineResult =
  | LiveLibrarianPipelineSuccess
  | LiveLibrarianPipelineFailure;

export function excerptManuscriptForLibrarianLive(
  manuscriptText: string,
  args?: {
    chapters?: number;
    maxChars?: number;
    chapterIndices?: readonly number[];
  },
): string {
  const chapters = args?.chapters ?? LIBRARIAN_LIVE_CHAPTERS;
  const maxChars = args?.maxChars ?? LIBRARIAN_LIVE_MAX_EXCERPT_CHARS;
  if (args?.chapterIndices && args.chapterIndices.length > 0) {
    return extractSelectedChaptersOrTruncate(manuscriptText, args.chapterIndices, {
      maxChapters: chapters,
      maxChars,
    });
  }
  return extractFirstNChaptersOrTruncate(manuscriptText, chapters, maxChars);
}

async function walkPhase(
  phase: LiveLibrarianPipelinePhase,
  options: LiveLibrarianExecutionOptions,
): Promise<void> {
  await assertProviderCallAllowed(options.shouldCancel ?? options.providerCallHooks?.shouldCancel);
  await options.onPhase?.(phase);
  await options.onExecutionHeartbeat?.();
  await options.providerCallHooks?.onExecutionHeartbeat?.();
  if (phase === "publishing") {
    await assertPublishAllowed(options.shouldCancel ?? options.providerCallHooks?.shouldCancel);
  }
}

export async function runLibrarianLivePipeline(args: {
  request: LiveLibrarianRequest;
  options: LiveLibrarianExecutionOptions;
  provider: LibrarianLiveProvider;
  ledger: ExpertCostLedger;
  workflowId: string;
}): Promise<LiveLibrarianPipelineResult> {
  const { request, options, provider, ledger, workflowId } = args;
  const hardCapUsd = options.hardCapUsd ?? LIBRARIAN_LIVE_HARD_CAP_USD;
  const phases = LIVE_LIBRARIAN_PIPELINE_PHASES;
  const persistDraft: PersistLibrarianDraftFn =
    options.persistDraft ?? defaultPersistLibrarianDraft;

  for (const phase of ["queued", "validating", "preparing"] as const) {
    await walkPhase(phase, options);
  }

  // Keep LE phase name for parity; no LA handoff brief — resolve empty.
  await walkPhase("intake_from_handoff", options);

  let reviewScope: ReviewScope;
  try {
    reviewScope = resolveLibrarianLiveReviewScope(request.review_scope);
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
    LIBRARIAN_LIVE_CHAPTERS,
    Math.max(chaptersForLibrarianReviewScope(reviewScope), selectedCount || 0),
  );
  const excerpt = excerptManuscriptForLibrarianLive(request.manuscript_text, {
    chapters: chapterBudget,
    maxChars: maxExcerptCharsForLibrarianReviewScope(reviewScope),
    chapterIndices: request.chapter_indices,
  });
  const contractScope = contractReviewScopeForLive(reviewScope);
  const system = buildLibrarianLiveSystemPrompt();
  const user = buildLibrarianLiveUserPrompt({
    manuscriptExcerpt: excerpt,
    reviewScope: contractScope,
  });

  try {
    assertLibrarianLiveHardCap({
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
    { role: "librarian_review", system, user },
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
    role: "librarian_review",
    provider: response.provider,
    model: response.model,
    usage: response.usage,
    durationMs: response.durationMs,
    costUsd: response.costUsd,
  });

  const extracted = extractLibrarianJson(response.content, {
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

  const bound = applyLibrarianSystemOwnedFields(extracted.value, {
    manuscript_id: request.manuscript_id,
    manuscript_version_id: request.manuscript_version_id,
    content_hash: request.content_hash,
    review_scope: contractScope,
    repaired_truncated: extracted.repaired,
  });

  await walkPhase("normalize", options);
  await walkPhase("validate", options);

  let prepared;
  try {
    prepared = publishLibrarianReviewDraft(bound);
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
