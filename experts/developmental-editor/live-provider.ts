/**
 * Developmental Editor live provider adapter for Execute Expert.
 * Reuses keep-alive / AbortSignal / cost-first usage. Hard-capped ≤ $2.
 */

import { clampManuscript } from "@/lib/ai/shared.ts";
import type { ProviderCallHooks } from "@/lib/ai/provider-call-hooks.ts";
import {
  ProviderExecutionAbortedError,
  runWithProviderExecutionKeepAlive,
} from "@/lib/ai/provider-execution.ts";
import { assertProviderCallAllowed } from "@/lib/editorial-workflow/provider-call-guard.ts";
import { noteLiveProviderInvocation } from "@/lib/execute-expert/dry-run-guard.ts";
import type { ExpertCostUsage } from "@/lib/execute-expert/cost.ts";
import {
  estimateCallCostUsd,
  usageFromAnthropicMessage,
} from "@/lib/editorial-generation/literary-agent-cost.ts";
import {
  DEVELOPMENTAL_EDITOR_LIVE_DEFAULT_MODEL,
  DEVELOPMENTAL_EDITOR_LIVE_HARD_CAP_USD,
  DEVELOPMENTAL_EDITOR_LIVE_MAX_TOKENS,
} from "./live-constants.ts";
import {
  estimateInputTokensForHardCap,
  estimateWorstCaseCallUsd,
} from "./live-hard-cap.ts";
import {
  assertDevelopmentalEditorLiveExecutionAllowed,
  DevelopmentalEditorLiveDisabledError,
  DevelopmentalEditorLiveHardCapError,
  isDevelopmentalEditorLiveExecutionAllowed,
} from "./live-flags.ts";
import type { LiveDevelopmentalEditorCallRole } from "./live-types.ts";

const MAX_INPUT_CHARS = Number(process.env.ANTHROPIC_MAX_INPUT_CHARS || 3_000_000);

interface AnthropicTextMessage {
  content: Array<{ type: string; text?: string }>;
}

export function resolveDevelopmentalEditorLiveModel(
  env: NodeJS.ProcessEnv = process.env,
): string {
  return (
    env.DEVELOPMENTAL_EDITOR_MODEL?.trim() ||
    env.ANTHROPIC_MODEL?.trim() ||
    DEVELOPMENTAL_EDITOR_LIVE_DEFAULT_MODEL
  );
}

export interface DevelopmentalEditorLiveProviderRequest {
  role: LiveDevelopmentalEditorCallRole;
  system: string;
  user: string;
}

export interface DevelopmentalEditorLiveProviderResponse {
  content: string;
  provider: "anthropic";
  model: string;
  usage: ExpertCostUsage;
  durationMs: number;
  costUsd: number | null;
  finishReason?: string | null;
}

export interface DevelopmentalEditorLiveProvider {
  readonly id: "disabled" | "mock" | "anthropic";
  readonly provider: "anthropic";
  readonly model: string;
  complete(
    request: DevelopmentalEditorLiveProviderRequest,
    hooks?: ProviderCallHooks & { accruedUsd?: number; hardCapUsd?: number },
  ): Promise<DevelopmentalEditorLiveProviderResponse>;
}

function textOf(response: AnthropicTextMessage): string {
  return response.content
    .filter(
      (block): block is { type: "text"; text: string } =>
        block.type === "text" && typeof block.text === "string",
    )
    .map((block) => block.text)
    .join("")
    .trim();
}

function usageToCost(model: string, usage: ExpertCostUsage): number | null {
  return estimateCallCostUsd(model, usage);
}

export function assertDevelopmentalEditorLiveHardCap(args: {
  system: string;
  user: string;
  model: string;
  accruedUsd?: number;
  hardCapUsd?: number;
  maxTokens?: number;
}): void {
  const hardCapUsd = args.hardCapUsd ?? DEVELOPMENTAL_EDITOR_LIVE_HARD_CAP_USD;
  if (!(hardCapUsd > 0) || hardCapUsd > DEVELOPMENTAL_EDITOR_LIVE_HARD_CAP_USD) {
    throw new DevelopmentalEditorLiveHardCapError({
      accruedUsd: args.accruedUsd ?? 0,
      nextCallHighUsd: hardCapUsd,
      hardCapUsd: DEVELOPMENTAL_EDITOR_LIVE_HARD_CAP_USD,
    });
  }
  const estimatedInputTokens = estimateInputTokensForHardCap(
    args.system.length + args.user.length,
    2_000,
  );
  const nextCallHighUsd = estimateWorstCaseCallUsd({
    model: args.model,
    estimatedInputTokens,
    maxOutputTokens: args.maxTokens ?? DEVELOPMENTAL_EDITOR_LIVE_MAX_TOKENS,
  });
  const accruedUsd = args.accruedUsd ?? 0;
  if (accruedUsd + nextCallHighUsd > hardCapUsd) {
    throw new DevelopmentalEditorLiveHardCapError({
      accruedUsd,
      nextCallHighUsd,
      hardCapUsd,
    });
  }
}

export function createDisabledDevelopmentalEditorLiveProvider(): DevelopmentalEditorLiveProvider {
  const model = resolveDevelopmentalEditorLiveModel();
  return {
    id: "disabled",
    provider: "anthropic",
    model,
    async complete() {
      throw new DevelopmentalEditorLiveDisabledError(
        "Developmental Editor live provider adapter is present but disabled",
      );
    },
  };
}

export function createMockDevelopmentalEditorLiveProvider(args: {
  model?: string;
  complete: (
    request: DevelopmentalEditorLiveProviderRequest,
    ctx: { signal: AbortSignal },
  ) => Promise<{
    content: string;
    usage?: Partial<ExpertCostUsage>;
    durationMs?: number;
    model?: string;
  }>;
}): DevelopmentalEditorLiveProvider {
  const model = args.model ?? "mock-developmental-editor-model";
  return {
    id: "mock",
    provider: "anthropic",
    model,
    async complete(request, hooks) {
      await assertProviderCallAllowed(hooks?.shouldCancel);
      await hooks?.onBeforeProviderCall?.();
      noteLiveProviderInvocation("live");
      const started = Date.now();
      return runWithProviderExecutionKeepAlive(
        async ({ signal }) => {
          if (signal.aborted) throw new ProviderExecutionAbortedError();
          const result = await args.complete(request, { signal });
          if (signal.aborted) throw new ProviderExecutionAbortedError();
          const usage: ExpertCostUsage = {
            inputTokens: result.usage?.inputTokens ?? 100,
            outputTokens: result.usage?.outputTokens ?? 50,
            cachedTokens: result.usage?.cachedTokens ?? 0,
            cacheCreationTokens: result.usage?.cacheCreationTokens ?? 0,
          };
          const resolvedModel = result.model ?? model;
          return {
            content: result.content,
            provider: "anthropic" as const,
            model: resolvedModel,
            usage,
            durationMs: result.durationMs ?? Date.now() - started,
            costUsd: usageToCost(resolvedModel, usage),
          };
        },
        {
          onExecutionHeartbeat: hooks?.onExecutionHeartbeat,
          shouldCancel: hooks?.shouldCancel,
          abortSignal: hooks?.abortSignal,
        },
      );
    },
  };
}

export function createAnthropicDevelopmentalEditorLiveProvider(args?: {
  allowUnwiredForTests?: boolean;
  model?: string;
  maxTokens?: number;
}): DevelopmentalEditorLiveProvider {
  const model = args?.model?.trim() || resolveDevelopmentalEditorLiveModel();
  const maxTokens = args?.maxTokens ?? DEVELOPMENTAL_EDITOR_LIVE_MAX_TOKENS;
  return {
    id: "anthropic",
    provider: "anthropic",
    model,
    async complete(request, hooks) {
      assertDevelopmentalEditorLiveExecutionAllowed({
        allowUnwiredForTests: args?.allowUnwiredForTests,
      });
      if (!process.env.ANTHROPIC_API_KEY?.trim()) {
        throw new DevelopmentalEditorLiveDisabledError("ANTHROPIC_API_KEY is not set");
      }
      assertDevelopmentalEditorLiveHardCap({
        system: request.system,
        user: request.user,
        model,
        accruedUsd: hooks?.accruedUsd,
        hardCapUsd: hooks?.hardCapUsd,
        maxTokens,
      });
      await assertProviderCallAllowed(hooks?.shouldCancel);
      await hooks?.onBeforeProviderCall?.();
      noteLiveProviderInvocation("live");
      const started = Date.now();
      const { default: Anthropic } = await import("@anthropic-ai/sdk");
      const client = new Anthropic();
      const { text: clamped } = clampManuscript(request.user, MAX_INPUT_CHARS);
      return runWithProviderExecutionKeepAlive(
        async ({ signal }) => {
          const stream = client.messages.stream(
            {
              model,
              max_tokens: maxTokens,
              system: request.system,
              messages: [{ role: "user", content: clamped }],
            },
            { signal },
          );
          const response = await stream.finalMessage();
          const usage = usageFromAnthropicMessage(response.usage);
          const resolvedModel = response.model || model;
          return {
            content: textOf(response),
            provider: "anthropic" as const,
            model: resolvedModel,
            usage,
            durationMs: Date.now() - started,
            costUsd: usageToCost(resolvedModel, usage),
            finishReason: response.stop_reason ?? null,
          };
        },
        {
          onExecutionHeartbeat: hooks?.onExecutionHeartbeat,
          shouldCancel: hooks?.shouldCancel,
          abortSignal: hooks?.abortSignal,
        },
      );
    },
  };
}

export function createDevelopmentalEditorLiveProvider(args?: {
  allowUnwiredForTests?: boolean;
}): DevelopmentalEditorLiveProvider {
  if (args?.allowUnwiredForTests) {
    throw new DevelopmentalEditorLiveDisabledError(
      "Test live execution must inject a mock provider; refusing to construct a paid adapter",
    );
  }
  if (!isDevelopmentalEditorLiveExecutionAllowed()) {
    return createDisabledDevelopmentalEditorLiveProvider();
  }
  return createAnthropicDevelopmentalEditorLiveProvider(args);
}
