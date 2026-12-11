/**
 * Live Developmental Editor pipeline for Execute Expert.
 * One hard-capped provider call → parse → normalize/validate → DB draft publish.
 * Authoritative remains false; Publishing Workflow Run is unchanged (LA-only).
 */

import {
  assertProviderCallAllowed,
  assertPublishAllowed,
} from "@/lib/editorial-workflow/provider-call-guard.ts";
import type { ExpertCostLedger } from "@/lib/execute-expert/cost.ts";
import {
  DEVELOPMENTAL_EDITOR_KEY,
  DEVELOPMENTAL_EDITOR_VERSION,
  type DevelopmentalBrief,
  type DevelopmentalEditorReview,
} from "./contracts.ts";
import {
  DEVELOPMENTAL_EDITOR_LIVE_CHAPTERS,
  DEVELOPMENTAL_EDITOR_LIVE_WHOLE_BOOK_MAX_CHARS,
  DEVELOPMENTAL_EDITOR_LIVE_HARD_CAP_USD,
} from "./live-constants.ts";
import { extractFirstNChaptersOrTruncate } from "./live-hard-cap.ts";
import {
  applyDevelopmentalEditorSystemOwnedFields,
  buildDevelopmentalEditorLiveSystemPrompt,
  buildDevelopmentalEditorLiveUserPrompt,
  extractDevelopmentalEditorJson,
} from "./live-model-output.ts";
import type { DevelopmentalEditorLiveProvider } from "./live-provider.ts";
import { assertDevelopmentalEditorLiveHardCap } from "./live-provider.ts";
import {
  LIVE_DEVELOPMENTAL_EDITOR_PIPELINE_PHASES,
  type LiveDevelopmentalEditorExecutionOptions,
  type LiveDevelopmentalEditorPipelinePhase,
  type LiveDevelopmentalEditorRequest,
} from "./live-types.ts";
import {
  defaultPersistDevelopmentalEditorDraft,
  type PersistDevelopmentalEditorDraftFn,
} from "./publish-db.ts";
import { publishDevelopmentalEditorReviewDraft } from "./publish-draft.ts";

export interface LiveDevelopmentalEditorPipelineSuccess {
  ok: true;
  review: DevelopmentalEditorReview;
  phases: readonly LiveDevelopmentalEditorPipelinePhase[];
  published_draft: true;
  published: true;
  draft_review_id: string;
}

export interface LiveDevelopmentalEditorPipelineFailure {
  ok: false;
  code:
    | "parse_failed"
    | "structured_output_invalid"
    | "validation_failed"
    | "publish_failed"
    | "hard_cap_exceeded";
  message: string;
  phases: readonly LiveDevelopmentalEditorPipelinePhase[];
  review: DevelopmentalEditorReview | null;
  validation_errors: string[];
  blocked_by_hard_cap: boolean;
}

export type LiveDevelopmentalEditorPipelineResult =
  | LiveDevelopmentalEditorPipelineSuccess
  | LiveDevelopmentalEditorPipelineFailure;

export function excerptManuscriptForDevelopmentalEditorLive(
  manuscriptText: string,
  chapters = DEVELOPMENTAL_EDITOR_LIVE_CHAPTERS,
): string {
  const whole = manuscriptText.trim();
  if (whole.length > 0 && whole.length <= DEVELOPMENTAL_EDITOR_LIVE_WHOLE_BOOK_MAX_CHARS) {
    return whole;
  }
  return extractFirstNChaptersOrTruncate(manuscriptText, chapters);
}

/** Empty live intake — never inject dry-run synthetic handoff fixtures into real manuscripts. */
export function emptyDevelopmentalEditorLiveBrief(): DevelopmentalBrief {
  return {
    expert_key: DEVELOPMENTAL_EDITOR_KEY,
    expert_version: DEVELOPMENTAL_EDITOR_VERSION,
    brief_version: "developmental_brief@v1",
    status: "intake_only",
    memo_recommendation: null,
    entry_count: 0,
    entries: [],
    memo_section_excerpts: [],
    next_best_action: "No Literary Agent handoff brief supplied; assess from manuscript excerpt only.",
  };
}

function resolveBrief(request: LiveDevelopmentalEditorRequest): DevelopmentalBrief {
  if (request.intake_brief) return request.intake_brief;
  return emptyDevelopmentalEditorLiveBrief();
}

async function walkPhase(
  phase: LiveDevelopmentalEditorPipelinePhase,
  options: LiveDevelopmentalEditorExecutionOptions,
): Promise<void> {
  await assertProviderCallAllowed(options.shouldCancel ?? options.providerCallHooks?.shouldCancel);
  await options.onPhase?.(phase);
  await options.onExecutionHeartbeat?.();
  await options.providerCallHooks?.onExecutionHeartbeat?.();
  if (phase === "publishing") {
    await assertPublishAllowed(options.shouldCancel ?? options.providerCallHooks?.shouldCancel);
  }
}

export async function runDevelopmentalEditorLivePipeline(args: {
  request: LiveDevelopmentalEditorRequest;
  options: LiveDevelopmentalEditorExecutionOptions;
  provider: DevelopmentalEditorLiveProvider;
  ledger: ExpertCostLedger;
  workflowId: string;
}): Promise<LiveDevelopmentalEditorPipelineResult> {
  const { request, options, provider, ledger, workflowId } = args;
  const hardCapUsd = options.hardCapUsd ?? DEVELOPMENTAL_EDITOR_LIVE_HARD_CAP_USD;
  const phases = LIVE_DEVELOPMENTAL_EDITOR_PIPELINE_PHASES;
  const persistDraft: PersistDevelopmentalEditorDraftFn =
    options.persistDraft ?? defaultPersistDevelopmentalEditorDraft;

  for (const phase of ["queued", "validating", "preparing"] as const) {
    await walkPhase(phase, options);
  }

  const brief = resolveBrief(request);
  await walkPhase("intake_from_handoff", options);

  const excerpt = excerptManuscriptForDevelopmentalEditorLive(request.manuscript_text);
  const system = buildDevelopmentalEditorLiveSystemPrompt();
  const user = buildDevelopmentalEditorLiveUserPrompt({
    brief,
    manuscriptExcerpt: excerpt,
  });

  try {
    assertDevelopmentalEditorLiveHardCap({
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
    { role: "developmental_editor_review", system, user },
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
    role: "developmental_editor_review",
    provider: response.provider,
    model: response.model,
    usage: response.usage,
    durationMs: response.durationMs,
    costUsd: response.costUsd,
  });

  const extracted = extractDevelopmentalEditorJson(response.content, {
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

  const bound = applyDevelopmentalEditorSystemOwnedFields(extracted.value, {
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
    prepared = publishDevelopmentalEditorReviewDraft(bound);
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
    },
  });

  if (!persisted.ok) {
    return {
      ok: false,
      code: persisted.code === "validation_failed" ? "validation_failed" : "publish_failed",
      message: persisted.message,
      phases,
      review: persisted.review ?? prepared.review,
      validation_errors: [persisted.message],
      blocked_by_hard_cap: false,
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
  };
}
