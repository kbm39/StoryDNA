import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { executeExpert } from "@/lib/execute-expert/execute.ts";
import {
  getLiveProviderInvocationCount,
  resetLiveProviderInvocationCountForTests,
} from "@/lib/execute-expert/dry-run-guard.ts";
import { MILITARY_EXPERT } from "./definition.ts";
import { MILITARY_EXPERT_VERSION } from "./contracts.ts";
import {
  FIXTURE_CONTENT_HASH,
  FIXTURE_MANUSCRIPT_ID,
  FIXTURE_MANUSCRIPT_VERSION_ID,
  buildValidMilitaryExpertReview,
} from "./fixtures.ts";
import { MILITARY_EXPERT_LIVE_HARD_CAP_USD } from "./live-constants.ts";
import { runMilitaryExpertLiveExecution } from "./live-execute.ts";
import {
  isMilitaryExpertLiveExecutionAllowed,
  militaryExpertLiveGateSnapshot,
} from "./live-flags.ts";
import {
  chaptersForMilitaryExpertReviewScope,
  resolveMilitaryExpertLiveReviewScope,
} from "./live-pipeline.ts";
import {
  createAnthropicMilitaryExpertLiveProvider,
  createDisabledMilitaryExpertLiveProvider,
  createMockMilitaryExpertLiveProvider,
} from "./live-provider.ts";
import { LIVE_MILITARY_EXPERT_PIPELINE_PHASES } from "./live-types.ts";
import { militaryExpertRuntimeDefinition } from "./runtime-definition.ts";

const LIVE_MANUSCRIPT = [
  "CHAPTER ONE",
  "",
  "The captain signed the op order and nodded to the XO.",
  "",
  "CHAPTER TWO",
  "",
  "By dawn the convoy was waiting at the ridge.",
].join("\n");

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const EXPERT_VERSION_ID = "b2c3d4e5-f6a7-8901-bcde-f12345678901";

function modelPayloadFromReview() {
  const review = buildValidMilitaryExpertReview({
    definition_hash: militaryExpertRuntimeDefinition().runtime_versions.definition_hash,
  });
  return {
    summary: review.summary,
    strengths: review.strengths,
    findings: review.findings,
    category_assessments: review.category_assessments,
    overall_realism_assessment: review.overall_realism_assessment,
    critical_issues: review.critical_issues,
    priority_actions: review.priority_actions,
    verification_requests: review.verification_requests,
    escalation_recommendations: review.escalation_recommendations,
    uncertainty_summary: review.uncertainty_summary,
    next_step: review.next_step,
    review_status: review.review_status,
  };
}

describe("Military Expert live Execute Expert", () => {
  it("opens live gates and honors ReviewScope compatibility", async () => {
    const gates = militaryExpertLiveGateSnapshot();
    assert.equal(gates.runtime_enabled, true);
    assert.equal(gates.registry_execution_wired, true);
    assert.equal(gates.catalog_selectable, true);
    assert.equal(isMilitaryExpertLiveExecutionAllowed(), true);
    assert.deepEqual(MILITARY_EXPERT.scopeCompatibility, ["book", "chapter", "scene"]);
    assert.equal(resolveMilitaryExpertLiveReviewScope(), "chapter");
    assert.equal(resolveMilitaryExpertLiveReviewScope("book"), "book");
    assert.equal(chaptersForMilitaryExpertReviewScope("book"), 2);
    assert.equal(chaptersForMilitaryExpertReviewScope("scene"), 1);
    assert.throws(() => resolveMilitaryExpertLiveReviewScope("dialogue"));

    const blank = await executeExpert({
      expert_key: "military_expert",
      expert_version_id: EXPERT_VERSION_ID,
      manuscript_id: FIXTURE_MANUSCRIPT_ID,
      manuscript_version_id: FIXTURE_MANUSCRIPT_VERSION_ID,
      content_hash: FIXTURE_CONTENT_HASH,
      mode: "live",
      manuscript_text: "",
    });
    assert.equal(blank.ok, false);
    assert.equal(blank.error_code, "invalid_request");
  });

  it("keeps the disabled adapter closed without an API key", async () => {
    resetLiveProviderInvocationCountForTests();
    const previous = process.env.ANTHROPIC_API_KEY;
    delete process.env.ANTHROPIC_API_KEY;
    try {
      const disabled = createDisabledMilitaryExpertLiveProvider();
      await assert.rejects(() =>
        disabled.complete({ role: "military_expert_review", system: "s", user: "u" }),
      );
      const anthropic = createAnthropicMilitaryExpertLiveProvider();
      await assert.rejects(() =>
        anthropic.complete({ role: "military_expert_review", system: "s", user: "u" }),
      );
      assert.equal(getLiveProviderInvocationCount(), 0);
    } finally {
      if (previous === undefined) delete process.env.ANTHROPIC_API_KEY;
      else process.env.ANTHROPIC_API_KEY = previous;
    }
  });

  it("runs the live pipeline with ReviewScope and a mock provider under the $2 hard cap", async () => {
    resetLiveProviderInvocationCountForTests();
    const phases: string[] = [];
    const persistCalls: unknown[] = [];
    const result = await runMilitaryExpertLiveExecution({
      request: {
        expert_key: "military_expert",
        expert_version_id: EXPERT_VERSION_ID,
        manuscript_id: FIXTURE_MANUSCRIPT_ID,
        manuscript_version_id: FIXTURE_MANUSCRIPT_VERSION_ID,
        content_hash: FIXTURE_CONTENT_HASH,
        mode: "live",
        manuscript_text: LIVE_MANUSCRIPT,
        review_scope: "chapter",
      },
      options: {
        expertKey: "military_expert",
        manuscriptId: FIXTURE_MANUSCRIPT_ID,
        manuscriptVersionId: FIXTURE_MANUSCRIPT_VERSION_ID,
        contentHash: FIXTURE_CONTENT_HASH,
        executionMode: "live",
        allowUnwiredForTests: true,
        hardCapUsd: MILITARY_EXPERT_LIVE_HARD_CAP_USD,
        provider: createMockMilitaryExpertLiveProvider({
          complete: async () => ({
            content: JSON.stringify(modelPayloadFromReview()),
            usage: { inputTokens: 80, outputTokens: 40, cachedTokens: 0, cacheCreationTokens: 0 },
          }),
        }),
        persistDraft: async (args) => {
          persistCalls.push(args);
          return {
            ok: true,
            authoritative: false,
            rpc_name: "publish_military_expert_review_draft",
            review: args.review,
            review_id: "draft-military-001",
            persisted: true,
          };
        },
        onPhase: (phase) => {
          phases.push(phase);
        },
      },
    });

    assert.equal(result.ok, true);
    assert.equal(result.expert_version, MILITARY_EXPERT_VERSION);
    assert.equal(result.published, true);
    assert.equal(result.draft_review_id, "draft-military-001");
    assert.equal(result.hard_cap_usd, MILITARY_EXPERT_LIVE_HARD_CAP_USD);
    assert.equal(result.blocked_by_hard_cap, false);
    assert.ok(result.cost.total_cost_usd < MILITARY_EXPERT_LIVE_HARD_CAP_USD);
    assert.equal(persistCalls.length, 1);
    assert.deepEqual(result.live_phases, [...LIVE_MILITARY_EXPERT_PIPELINE_PHASES]);
    assert.ok(phases.includes("live_review"));
    assert.ok(phases.includes("publishing"));
    assert.equal(getLiveProviderInvocationCount(), 1);
  });

  it("repairs truncated provider JSON instead of surfacing Unterminated string", async () => {
    resetLiveProviderInvocationCountForTests();
    const complete = modelPayloadFromReview();
    const completeJson = JSON.stringify(complete);
    // Cut mid-string inside the last finding observation (production shape).
    const cutAt = completeJson.lastIndexOf('"observation":"') + '"observation":"'.length + 12;
    const truncated = completeJson.slice(0, Math.max(cutAt, Math.floor(completeJson.length * 0.55)));
    assert.throws(() => JSON.parse(truncated));

    const result = await runMilitaryExpertLiveExecution({
      request: {
        expert_key: "military_expert",
        expert_version_id: EXPERT_VERSION_ID,
        manuscript_id: FIXTURE_MANUSCRIPT_ID,
        manuscript_version_id: FIXTURE_MANUSCRIPT_VERSION_ID,
        content_hash: FIXTURE_CONTENT_HASH,
        mode: "live",
        manuscript_text: LIVE_MANUSCRIPT,
        review_scope: "book",
      },
      options: {
        expertKey: "military_expert",
        manuscriptId: FIXTURE_MANUSCRIPT_ID,
        manuscriptVersionId: FIXTURE_MANUSCRIPT_VERSION_ID,
        contentHash: FIXTURE_CONTENT_HASH,
        executionMode: "live",
        allowUnwiredForTests: true,
        hardCapUsd: MILITARY_EXPERT_LIVE_HARD_CAP_USD,
        provider: createMockMilitaryExpertLiveProvider({
          complete: async () => ({
            content: truncated,
            usage: {
              inputTokens: 200,
              outputTokens: 800,
              cachedTokens: 0,
              cacheCreationTokens: 0,
            },
            finishReason: "max_tokens",
          }),
        }),
        persistDraft: async (args) => ({
          ok: true,
          authoritative: false,
          rpc_name: "publish_military_expert_review_draft",
          review: args.review,
          review_id: "draft-military-truncated-001",
          persisted: true,
        }),
      },
    });

    assert.ok(
      (result.diagnostics ?? []).every(
        (line) => !/Unterminated string/i.test(line),
      ),
      `diagnostics leaked raw parse error: ${result.diagnostics?.join(" | ")}`,
    );
    // Prefer salvage+publish; if validation still fails, keep a clear non-SyntaxError path.
    if (!result.ok) {
      assert.ok(
        result.error_code === "validation_failed" ||
          result.error_code === "parse_failed" ||
          result.error_code === "structured_output_invalid",
        `unexpected error_code=${result.error_code}`,
      );
      return;
    }
    assert.equal(result.published, true);
    assert.ok(Array.isArray(result.findings));
    assert.equal(result.review?.review_status, "partial");
  });

  it("soft-degrades DB publish_failed into an in-memory completed draft", async () => {
    resetLiveProviderInvocationCountForTests();
    const result = await runMilitaryExpertLiveExecution({
      request: {
        expert_key: "military_expert",
        expert_version_id: EXPERT_VERSION_ID,
        manuscript_id: FIXTURE_MANUSCRIPT_ID,
        manuscript_version_id: FIXTURE_MANUSCRIPT_VERSION_ID,
        content_hash: FIXTURE_CONTENT_HASH,
        mode: "live",
        manuscript_text: LIVE_MANUSCRIPT,
        review_scope: "chapter",
      },
      options: {
        expertKey: "military_expert",
        manuscriptId: FIXTURE_MANUSCRIPT_ID,
        manuscriptVersionId: FIXTURE_MANUSCRIPT_VERSION_ID,
        contentHash: FIXTURE_CONTENT_HASH,
        executionMode: "live",
        allowUnwiredForTests: true,
        hardCapUsd: MILITARY_EXPERT_LIVE_HARD_CAP_USD,
        provider: createMockMilitaryExpertLiveProvider({
          complete: async () => ({
            content: JSON.stringify(modelPayloadFromReview()),
            usage: { inputTokens: 80, outputTokens: 40, cachedTokens: 0, cacheCreationTokens: 0 },
          }),
        }),
        persistDraft: async (args) => ({
          ok: false,
          authoritative: false,
          rpc_name: "publish_military_expert_review_draft",
          code: "publish_failed",
          message: "Could not find the function public.publish_military_expert_review_draft",
          review: args.review,
        }),
      },
    });

    assert.equal(result.ok, true, result.diagnostics?.join("; "));
    assert.equal(result.published, false);
    assert.equal(result.draft_review_id, null);
    assert.ok(result.review);
    assert.match(result.diagnostics?.[0] ?? "", /publish_military_expert_review_draft/);
  });

  it("keeps execute.ts live import path present", () => {
    const source = readFileSync(join(ROOT, "lib/execute-expert/execute.ts"), "utf8");
    assert.match(source, /createMilitaryExpertExecuteAdapter/);
    assert.match(source, /isMilitaryExpertLiveExecutionAllowed/);
    assert.match(source, /runMilitaryExpertLiveExecution/);
  });
});
