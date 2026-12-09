/**
 * Live Developmental Editor execution on the generic Execute Expert foundation.
 */

import { randomUUID } from "node:crypto";
import {
  ProviderExecutionAbortedError,
  runWithProviderExecutionKeepAlive,
} from "@/lib/ai/provider-execution.ts";
import { WorkflowCancelledError } from "@/lib/editorial-workflow/types.ts";
import { createExpertCostLedger } from "@/lib/execute-expert/cost.ts";
import {
  DuplicateActiveWorkflowError,
  assertNoDuplicateActiveWorkflow,
} from "@/lib/execute-expert/duplicate.ts";
import { assertVersionPin, isValidContentHash } from "@/lib/execute-expert/pin.ts";
import { DEVELOPMENTAL_EDITOR_WORKFLOW_TYPE } from "@/lib/execute-expert/types.ts";
import {
  DEVELOPMENTAL_EDITOR_DEFINITION_VERSION,
  DEVELOPMENTAL_EDITOR_KEY,
  DEVELOPMENTAL_EDITOR_VERSION,
} from "./contracts.ts";
import { DEVELOPMENTAL_EDITOR_LIVE_HARD_CAP_USD } from "./live-constants.ts";
import {
  DevelopmentalEditorLiveDisabledError,
  DevelopmentalEditorLiveHardCapError,
  assertDevelopmentalEditorLiveExecutionAllowed,
} from "./live-flags.ts";
import { createDevelopmentalEditorLiveProvider } from "./live-provider.ts";
import { runDevelopmentalEditorLivePipeline } from "./live-pipeline.ts";
import {
  LIVE_DEVELOPMENTAL_EDITOR_PIPELINE_PHASES,
  type LiveDevelopmentalEditorExecutionOptions,
  type LiveDevelopmentalEditorExecutionResult,
  type LiveDevelopmentalEditorRequest,
} from "./live-types.ts";

function emptyLiveResult(
  request: LiveDevelopmentalEditorRequest,
  args: {
    workflowId: string;
    status: LiveDevelopmentalEditorExecutionResult["status"];
    code: NonNullable<LiveDevelopmentalEditorExecutionResult["error_code"]>;
    diagnostics: string[];
    runtimeMs: number;
    cost: LiveDevelopmentalEditorExecutionResult["cost"];
    costCalls?: LiveDevelopmentalEditorExecutionResult["cost_calls"];
    review?: LiveDevelopmentalEditorExecutionResult["review"];
    findings?: unknown[];
    hardCapUsd: number;
    blockedByHardCap?: boolean;
  },
): LiveDevelopmentalEditorExecutionResult {
  return {
    ok: false,
    execution_mode: "live",
    expert_key: DEVELOPMENTAL_EDITOR_KEY,
    expert_version: DEVELOPMENTAL_EDITOR_VERSION,
    expert_version_id: request.expert_version_id,
    workflow_id: args.workflowId,
    workflow_type: DEVELOPMENTAL_EDITOR_WORKFLOW_TYPE,
    workflow_definition_version: DEVELOPMENTAL_EDITOR_DEFINITION_VERSION,
    phases: LIVE_DEVELOPMENTAL_EDITOR_PIPELINE_PHASES,
    live_phases: LIVE_DEVELOPMENTAL_EDITOR_PIPELINE_PHASES,
    manuscript_id: request.manuscript_id,
    manuscript_version_id: request.manuscript_version_id,
    content_hash: request.content_hash,
    series_id: request.series_id ?? null,
    series_order: request.series_order ?? null,
    prior_authoritative_manuscript_versions:
      request.prior_authoritative_manuscript_versions ?? [],
    status: args.status,
    published: false,
    findings: args.findings ?? [],
    candidate_canon_delta: [],
    entity_ambiguities: [],
    validation: { ok: false, errors: args.diagnostics },
    provenance: {
      provider: args.cost.provider,
      model: args.cost.model,
    },
    cost: args.cost,
    cost_calls: args.costCalls ?? [],
    runtime_ms: args.runtimeMs,
    canon_writes: { accepted_facts: 0, accepted_bible_revisions: 0, persisted: false },
    read_model: null,
    error_code: args.code,
    diagnostics: args.diagnostics,
    review: args.review ?? null,
    hard_cap_usd: args.hardCapUsd,
    blocked_by_hard_cap: args.blockedByHardCap ?? false,
    draft_review_id: null,
  };
}

function validateLiveRequest(request: LiveDevelopmentalEditorRequest): string | null {
  if (request.expert_key !== DEVELOPMENTAL_EDITOR_KEY) {
    return "expert_key must be developmental_editor";
  }
  if (request.mode !== "live") return "mode must be live";
  if (!request.expert_version_id?.trim()) return "expert_version_id is required";
  if (!request.manuscript_id?.trim()) return "manuscript_id is required";
  if (!request.manuscript_version_id?.trim()) return "manuscript_version_id is required";
  if (!isValidContentHash(request.content_hash ?? "")) {
    return "content_hash must be a 64-character lowercase hex sha256";
  }
  if (typeof request.manuscript_text !== "string") return "manuscript_text is required";
  return null;
}

export async function runDevelopmentalEditorLiveExecution(args: {
  request: LiveDevelopmentalEditorRequest;
  options?: Partial<LiveDevelopmentalEditorExecutionOptions>;
}): Promise<LiveDevelopmentalEditorExecutionResult> {
  const started = Date.now();
  const request = args.request;
  const workflowId = args.options?.workflowId?.trim() || randomUUID();
  const hardCapUsd = args.options?.hardCapUsd ?? DEVELOPMENTAL_EDITOR_LIVE_HARD_CAP_USD;
  const ledger = createExpertCostLedger({
    expertKey: DEVELOPMENTAL_EDITOR_KEY,
    mode: "live",
  });
  const merged: LiveDevelopmentalEditorExecutionOptions = {
    ...args.options,
    expertKey: DEVELOPMENTAL_EDITOR_KEY,
    expertVersionId: request.expert_version_id,
    manuscriptId: request.manuscript_id,
    manuscriptVersionId: request.manuscript_version_id,
    contentHash: request.content_hash,
    executionMode: "live",
    seriesContext: args.options?.seriesContext ?? {
      series_id: request.series_id,
      series_order: request.series_order,
      prior_authoritative_manuscript_versions: request.prior_authoritative_manuscript_versions,
    },
    workflowId,
    allowUnwiredForTests: args.options?.allowUnwiredForTests,
    hardCapUsd,
  };

  const invalid = validateLiveRequest(request);
  if (invalid) {
    return emptyLiveResult(request, {
      workflowId,
      status: "failed",
      code: "invalid_request",
      diagnostics: [invalid],
      runtimeMs: Date.now() - started,
      cost: ledger.finalize(Date.now() - started),
      hardCapUsd,
    });
  }

  try {
    assertDevelopmentalEditorLiveExecutionAllowed({
      allowUnwiredForTests: merged.allowUnwiredForTests,
    });
  } catch (error) {
    const message =
      error instanceof DevelopmentalEditorLiveDisabledError
        ? error.message
        : "Live Developmental Editor execution is not enabled";
    return emptyLiveResult(request, {
      workflowId,
      status: "failed",
      code: "live_execution_not_wired",
      diagnostics: [message],
      runtimeMs: Date.now() - started,
      cost: ledger.finalize(Date.now() - started),
      hardCapUsd,
    });
  }

  if (merged.allowUnwiredForTests && !merged.provider) {
    return emptyLiveResult(request, {
      workflowId,
      status: "failed",
      code: "live_execution_not_wired",
      diagnostics: ["test live execution requires an injected mock provider"],
      runtimeMs: Date.now() - started,
      cost: ledger.finalize(Date.now() - started),
      hardCapUsd,
    });
  }

  const provider = merged.provider ?? createDevelopmentalEditorLiveProvider();

  try {
    assertVersionPin(request, merged.pinned);
  } catch {
    return emptyLiveResult(request, {
      workflowId,
      status: "failed",
      code: "version_pin_mismatch",
      diagnostics: ["manuscript version or content hash does not match the pinned identity"],
      runtimeMs: Date.now() - started,
      cost: ledger.finalize(Date.now() - started),
      hardCapUsd,
    });
  }

  try {
    await assertNoDuplicateActiveWorkflow(request, merged);
  } catch (error) {
    if (error instanceof DuplicateActiveWorkflowError) {
      return emptyLiveResult(request, {
        workflowId,
        status: "failed",
        code: "duplicate_active_workflow",
        diagnostics: [`active workflow already exists: ${error.existing.workflow_id}`],
        runtimeMs: Date.now() - started,
        cost: ledger.finalize(Date.now() - started),
        hardCapUsd,
      });
    }
    throw error;
  }

  try {
    const output = await runWithProviderExecutionKeepAlive(
      async () =>
        runDevelopmentalEditorLivePipeline({
          request,
          options: merged,
          provider,
          ledger,
          workflowId,
        }),
      {
        onExecutionHeartbeat:
          merged.onExecutionHeartbeat ?? merged.providerCallHooks?.onExecutionHeartbeat,
        shouldCancel: merged.shouldCancel ?? merged.providerCallHooks?.shouldCancel,
        abortSignal: merged.abortSignal ?? merged.providerCallHooks?.abortSignal,
        heartbeatIntervalMs: merged.heartbeatIntervalMs,
      },
    );

    const runtimeMs = Date.now() - started;
    const cost = ledger.finalize(runtimeMs);
    if (!output.ok) {
      const code =
        output.code === "parse_failed"
          ? "parse_failed"
          : output.code === "structured_output_invalid"
            ? "structured_output_invalid"
            : output.code === "hard_cap_exceeded"
              ? "hard_cap_exceeded"
              : output.code === "publish_failed"
                ? "publish_failed"
                : "validation_failed";
      return emptyLiveResult(request, {
        workflowId,
        status: "failed",
        code,
        diagnostics: output.validation_errors,
        runtimeMs,
        cost,
        costCalls: ledger.calls,
        review: output.review,
        findings: output.review?.findings ?? [],
        hardCapUsd,
        blockedByHardCap: output.blocked_by_hard_cap,
      });
    }

    return {
      ok: true,
      execution_mode: "live",
      expert_key: DEVELOPMENTAL_EDITOR_KEY,
      expert_version: DEVELOPMENTAL_EDITOR_VERSION,
      expert_version_id: request.expert_version_id,
      workflow_id: workflowId,
      workflow_type: DEVELOPMENTAL_EDITOR_WORKFLOW_TYPE,
      workflow_definition_version: DEVELOPMENTAL_EDITOR_DEFINITION_VERSION,
      phases: LIVE_DEVELOPMENTAL_EDITOR_PIPELINE_PHASES,
      live_phases: output.phases,
      manuscript_id: request.manuscript_id,
      manuscript_version_id: request.manuscript_version_id,
      content_hash: request.content_hash,
      series_id: request.series_id ?? null,
      series_order: request.series_order ?? null,
      prior_authoritative_manuscript_versions:
        request.prior_authoritative_manuscript_versions ?? [],
      status: "completed",
      published: true,
      findings: output.review.findings,
      candidate_canon_delta: [],
      entity_ambiguities: [],
      validation: { ok: true, errors: [] },
      provenance: { provider: cost.provider, model: cost.model },
      cost,
      cost_calls: ledger.calls,
      runtime_ms: runtimeMs,
      canon_writes: { accepted_facts: 0, accepted_bible_revisions: 0, persisted: false },
      read_model: null,
      review: output.review,
      hard_cap_usd: hardCapUsd,
      blocked_by_hard_cap: false,
      draft_review_id: output.draft_review_id,
    };
  } catch (error) {
    const runtimeMs = Date.now() - started;
    const cost = ledger.finalize(runtimeMs);
    if (error instanceof WorkflowCancelledError) {
      return emptyLiveResult(request, {
        workflowId,
        status: "cancelled",
        code: "cancelled",
        diagnostics: ["workflow cancelled before publication"],
        runtimeMs,
        cost,
        costCalls: ledger.calls,
        hardCapUsd,
      });
    }
    if (error instanceof ProviderExecutionAbortedError) {
      return emptyLiveResult(request, {
        workflowId,
        status: "cancelled",
        code: "aborted",
        diagnostics: ["execution aborted before publication"],
        runtimeMs,
        cost,
        costCalls: ledger.calls,
        hardCapUsd,
      });
    }
    if (error instanceof DevelopmentalEditorLiveHardCapError) {
      return emptyLiveResult(request, {
        workflowId,
        status: "failed",
        code: "hard_cap_exceeded",
        diagnostics: [error.message],
        runtimeMs,
        cost,
        costCalls: ledger.calls,
        hardCapUsd,
        blockedByHardCap: true,
      });
    }
    if (error instanceof DevelopmentalEditorLiveDisabledError) {
      return emptyLiveResult(request, {
        workflowId,
        status: "failed",
        code: "live_execution_not_wired",
        diagnostics: [error.message],
        runtimeMs,
        cost,
        costCalls: ledger.calls,
        hardCapUsd,
      });
    }
    throw error;
  }
}
