/**
 * Military Expert live provider adapter for Execute Expert.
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
  MILITARY_EXPERT_LIVE_DEFAULT_MODEL,
  MILITARY_EXPERT_LIVE_HARD_CAP_USD,
  MILITARY_EXPERT_LIVE_MAX_TOKENS,
} from "./live-constants.ts";
import {
  estimateInputTokensForHardCap,
  estimateWorstCaseCallUsd,
} from "./live-hard-cap.ts";
import {
  assertMilitaryExpertLiveExecutionAllowed,
  MilitaryExpertLiveDisabledError,
  MilitaryExpertLiveHardCapError,
  isMilitaryExpertLiveExecutionAllowed,
} from "./live-flags.ts";
import type { LiveMilitaryExpertCallRole } from "./live-types.ts";

const MAX_INPUT_CHARS = Number(process.env.ANTHROPIC_MAX_INPUT_CHARS || 3_000_000);

interface AnthropicTextMessage {
  content: Array<{ type: string; text?: string }>;
}

export function resolveMilitaryExpertLiveModel(
  env: NodeJS.ProcessEnv = process.env,
): string {
  return (
    env.MILITARY_EXPERT_MODEL?.trim() ||
    env.ANTHROPIC_MODEL?.trim() ||
    MILITARY_EXPERT_LIVE_DEFAULT_MODEL
  );
}

export interface MilitaryExpertLiveProviderRequest {
  role: LiveMilitaryExpertCallRole;
  system: string;
  user: string;
}

export interface MilitaryExpertLiveProviderResponse {
  content: string;
  provider: "anthropic";
  model: string;
  usage: ExpertCostUsage;
  durationMs: number;
  costUsd: number | null;
  finishReason?: string | null;
}

export interface MilitaryExpertLiveProvider {
  readonly id: "disabled" | "mock" | "anthropic";
  readonly provider: "anthropic";
  readonly model: string;
  complete(
    request: MilitaryExpertLiveProviderRequest,
    hooks?: ProviderCallHooks & { accruedUsd?: number; hardCapUsd?: number },
  ): Promise<MilitaryExpertLiveProviderResponse>;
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

export function assertMilitaryExpertLiveHardCap(args: {
  system: string;
  user: string;
  model: string;
  accruedUsd?: number;
  hardCapUsd?: number;
  maxTokens?: number;
}): void {
  const hardCapUsd = args.hardCapUsd ?? MILITARY_EXPERT_LIVE_HARD_CAP_USD;
  if (!(hardCapUsd > 0) || hardCapUsd > MILITARY_EXPERT_LIVE_HARD_CAP_USD) {
    throw new MilitaryExpertLiveHardCapError({
      accruedUsd: args.accruedUsd ?? 0,
      nextCallHighUsd: hardCapUsd,
      hardCapUsd: MILITARY_EXPERT_LIVE_HARD_CAP_USD,
    });
  }
  const estimatedInputTokens = estimateInputTokensForHardCap(
    args.system.length + args.user.length,
    2_000,
  );
  const nextCallHighUsd = estimateWorstCaseCallUsd({
    model: args.model,
    estimatedInputTokens,
    maxOutputTokens: args.maxTokens ?? MILITARY_EXPERT_LIVE_MAX_TOKENS,
  });
  const accruedUsd = args.accruedUsd ?? 0;
  if (accruedUsd + nextCallHighUsd > hardCapUsd) {
    throw new MilitaryExpertLiveHardCapError({
      accruedUsd,
      nextCallHighUsd,
      hardCapUsd,
    });
  }
}

export function createDisabledMilitaryExpertLiveProvider(): MilitaryExpertLiveProvider {
  const model = resolveMilitaryExpertLiveModel();
  return {
    id: "disabled",
    provider: "anthropic",
    model,
    async complete() {
      throw new MilitaryExpertLiveDisabledError(
        "Military Expert live provider adapter is present but disabled",
      );
    },
  };
}

export function createMockMilitaryExpertLiveProvider(args: {
  model?: string;
  complete: (
    request: MilitaryExpertLiveProviderRequest,
    ctx: { signal: AbortSignal },
  ) => Promise<{
    content: string;
    usage?: Partial<ExpertCostUsage>;
    durationMs?: number;
    model?: string;
  }>;
}): MilitaryExpertLiveProvider {
  const model = args.model ?? "mock-military-expert-model";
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

export function createAnthropicMilitaryExpertLiveProvider(args?: {
  allowUnwiredForTests?: boolean;
  model?: string;
  maxTokens?: number;
}): MilitaryExpertLiveProvider {
  const model = args?.model?.trim() || resolveMilitaryExpertLiveModel();
  const maxTokens = args?.maxTokens ?? MILITARY_EXPERT_LIVE_MAX_TOKENS;
  return {
    id: "anthropic",
    provider: "anthropic",
    model,
    async complete(request, hooks) {
      assertMilitaryExpertLiveExecutionAllowed({
        allowUnwiredForTests: args?.allowUnwiredForTests,
      });
      if (!process.env.ANTHROPIC_API_KEY?.trim()) {
        throw new MilitaryExpertLiveDisabledError("ANTHROPIC_API_KEY is not set");
      }
      assertMilitaryExpertLiveHardCap({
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

export function createMilitaryExpertLiveProvider(args?: {
  allowUnwiredForTests?: boolean;
}): MilitaryExpertLiveProvider {
  if (args?.allowUnwiredForTests) {
    throw new MilitaryExpertLiveDisabledError(
      "Test live execution must inject a mock provider; refusing to construct a paid adapter",
    );
  }
  if (!isMilitaryExpertLiveExecutionAllowed()) {
    return createDisabledMilitaryExpertLiveProvider();
  }
  return createAnthropicMilitaryExpertLiveProvider(args);
}
