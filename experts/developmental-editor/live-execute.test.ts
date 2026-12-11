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
import { DEVELOPMENTAL_EDITOR_VERSION } from "./contracts.ts";

const LIVE_MANUSCRIPT = [
  "CHAPTER ONE",
  "",
  "Rain stitched the harbor into gray thread. Mara checked the ferry schedule.",
  "",
  "CHAPTER TWO",
  "",
  "By morning the envelopes were gone, and the choice had already been made.",
].join("\n");
import {
  FIXTURE_CONTENT_HASH,
  FIXTURE_MANUSCRIPT_ID,
  FIXTURE_MANUSCRIPT_VERSION_ID,
  buildValidDevelopmentalEditorReview,
} from "./fixtures.ts";
import { DEVELOPMENTAL_EDITOR_LIVE_HARD_CAP_USD } from "./live-constants.ts";
import { runDevelopmentalEditorLiveExecution } from "./live-execute.ts";
import {
  developmentalEditorLiveGateSnapshot,
  isDevelopmentalEditorLiveExecutionAllowed,
} from "./live-flags.ts";
import { extractFirstNChaptersOrTruncate } from "./live-hard-cap.ts";
import { emptyDevelopmentalEditorLiveBrief } from "./live-pipeline.ts";
import {
  createMockDevelopmentalEditorLiveProvider,
  createDisabledDevelopmentalEditorLiveProvider,
  createAnthropicDevelopmentalEditorLiveProvider,
} from "./live-provider.ts";
import { LIVE_DEVELOPMENTAL_EDITOR_PIPELINE_PHASES } from "./live-types.ts";
import { developmentalEditorRuntimeDefinition } from "./runtime-definition.ts";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const EXPERT_VERSION_ID = "a1b2c3d4-e5f6-7890-abcd-ef1234567890";

function modelPayloadFromReview() {
  const review = buildValidDevelopmentalEditorReview({
    definition_hash: developmentalEditorRuntimeDefinition().runtime_versions.definition_hash,
  });
  return {
    priority: review.priority,
    summary: review.summary,
    strengths: review.strengths,
    findings: review.findings,
    priority_actions: review.priority_actions,
    deferred_to_specialists: review.deferred_to_specialists,
    next_step: review.next_step,
    review_status: review.review_status,
  };
}

describe("Developmental Editor live Execute Expert", () => {
  it("opens live gates and routes public executeExpert past live_execution_not_wired", async () => {
    const gates = developmentalEditorLiveGateSnapshot();
    assert.equal(gates.runtime_enabled, true);
    assert.equal(gates.registry_execution_wired, true);
    assert.equal(gates.catalog_available, true);
    assert.equal(gates.catalog_certified, true);
    assert.equal(gates.catalog_selectable, true);
    assert.equal(isDevelopmentalEditorLiveExecutionAllowed(), true);

    const blank = await executeExpert({
      expert_key: "developmental_editor",
      expert_version_id: EXPERT_VERSION_ID,
      manuscript_id: FIXTURE_MANUSCRIPT_ID,
      manuscript_version_id: FIXTURE_MANUSCRIPT_VERSION_ID,
      content_hash: FIXTURE_CONTENT_HASH,
      mode: "live",
      manuscript_text: "",
    });
    assert.equal(blank.ok, false);
    assert.equal(blank.error_code, "invalid_request");
    assert.doesNotMatch(blank.error_code ?? "", /live_execution_not_wired/);
  });

  it("keeps the disabled adapter closed without an API key", async () => {
    resetLiveProviderInvocationCountForTests();
    const previous = process.env.ANTHROPIC_API_KEY;
    delete process.env.ANTHROPIC_API_KEY;
    try {
      const disabled = createDisabledDevelopmentalEditorLiveProvider();
      await assert.rejects(() =>
        disabled.complete({
          role: "developmental_editor_review",
          system: "s",
          user: "u",
        }),
      );
      const anthropic = createAnthropicDevelopmentalEditorLiveProvider();
      await assert.rejects(() =>
        anthropic.complete({
          role: "developmental_editor_review",
          system: "s",
          user: "u",
        }),
      );
      assert.equal(getLiveProviderInvocationCount(), 0);
    } finally {
      if (previous === undefined) delete process.env.ANTHROPIC_API_KEY;
      else process.env.ANTHROPIC_API_KEY = previous;
    }
  });

  it("runs the live pipeline with a mock provider under the $2 hard cap", async () => {
    resetLiveProviderInvocationCountForTests();
    const phases: string[] = [];
    const persistCalls: unknown[] = [];
    const result = await runDevelopmentalEditorLiveExecution({
      request: {
        expert_key: "developmental_editor",
        expert_version_id: EXPERT_VERSION_ID,
        manuscript_id: FIXTURE_MANUSCRIPT_ID,
        manuscript_version_id: FIXTURE_MANUSCRIPT_VERSION_ID,
        content_hash: FIXTURE_CONTENT_HASH,
        mode: "live",
        manuscript_text: LIVE_MANUSCRIPT,
      },
      options: {
        expertKey: "developmental_editor",
        manuscriptId: FIXTURE_MANUSCRIPT_ID,
        manuscriptVersionId: FIXTURE_MANUSCRIPT_VERSION_ID,
        contentHash: FIXTURE_CONTENT_HASH,
        executionMode: "live",
        allowUnwiredForTests: true,
        hardCapUsd: DEVELOPMENTAL_EDITOR_LIVE_HARD_CAP_USD,
        provider: createMockDevelopmentalEditorLiveProvider({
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
            rpc_name: "publish_developmental_editor_review_draft",
            review: args.review,
            review_id: "dddddddd-eeee-ffff-aaaa-bbbbbbbbbbbb",
            persisted: true,
          };
        },
        onPhase: (phase) => {
          phases.push(phase);
        },
      },
    });

    assert.equal(result.ok, true, result.diagnostics?.join("; "));
    assert.equal(result.published, true);
    assert.equal(result.draft_review_id, "dddddddd-eeee-ffff-aaaa-bbbbbbbbbbbb");
    assert.equal(persistCalls.length, 1);
    assert.equal(result.expert_version, DEVELOPMENTAL_EDITOR_VERSION);
    assert.equal(result.hard_cap_usd, DEVELOPMENTAL_EDITOR_LIVE_HARD_CAP_USD);
    assert.equal(result.blocked_by_hard_cap, false);
    assert.deepEqual([...result.live_phases], [...LIVE_DEVELOPMENTAL_EDITOR_PIPELINE_PHASES]);
    assert.deepEqual(phases, [...LIVE_DEVELOPMENTAL_EDITOR_PIPELINE_PHASES]);
    assert.equal(getLiveProviderInvocationCount(), 1);
    assert.equal(result.cost.call_count, 1);
    assert.ok(result.review);
    assert.equal(result.review?.authoritative, false);
  });

  it("keeps published=true when cancel arrives after a successful draft RPC", async () => {
    resetLiveProviderInvocationCountForTests();
    let cancelAfterPublish = false;
    const result = await runDevelopmentalEditorLiveExecution({
      request: {
        expert_key: "developmental_editor",
        expert_version_id: EXPERT_VERSION_ID,
        manuscript_id: FIXTURE_MANUSCRIPT_ID,
        manuscript_version_id: FIXTURE_MANUSCRIPT_VERSION_ID,
        content_hash: FIXTURE_CONTENT_HASH,
        mode: "live",
        manuscript_text: LIVE_MANUSCRIPT,
      },
      options: {
        expertKey: "developmental_editor",
        manuscriptId: FIXTURE_MANUSCRIPT_ID,
        manuscriptVersionId: FIXTURE_MANUSCRIPT_VERSION_ID,
        contentHash: FIXTURE_CONTENT_HASH,
        executionMode: "live",
        allowUnwiredForTests: true,
        hardCapUsd: DEVELOPMENTAL_EDITOR_LIVE_HARD_CAP_USD,
        shouldCancel: async () => cancelAfterPublish,
        provider: createMockDevelopmentalEditorLiveProvider({
          complete: async () => ({
            content: JSON.stringify(modelPayloadFromReview()),
            usage: { inputTokens: 40, outputTokens: 20, cachedTokens: 0, cacheCreationTokens: 0 },
          }),
        }),
        persistDraft: async (args) => {
          cancelAfterPublish = true;
          return {
            ok: true,
            authoritative: false,
            rpc_name: "publish_developmental_editor_review_draft",
            review: args.review,
            review_id: "cccccccc-dddd-eeee-ffff-111111111111",
            persisted: true,
          };
        },
      },
    });
    assert.equal(result.ok, true, result.diagnostics?.join("; "));
    assert.equal(result.published, true);
    assert.equal(result.draft_review_id, "cccccccc-dddd-eeee-ffff-111111111111");
    assert.notEqual(result.error_code, "cancelled");
  });

  it("returns publish_failed when the draft DB RPC fails", async () => {
    resetLiveProviderInvocationCountForTests();
    const result = await runDevelopmentalEditorLiveExecution({
      request: {
        expert_key: "developmental_editor",
        expert_version_id: EXPERT_VERSION_ID,
        manuscript_id: FIXTURE_MANUSCRIPT_ID,
        manuscript_version_id: FIXTURE_MANUSCRIPT_VERSION_ID,
        content_hash: FIXTURE_CONTENT_HASH,
        mode: "live",
        manuscript_text: LIVE_MANUSCRIPT,
      },
      options: {
        expertKey: "developmental_editor",
        manuscriptId: FIXTURE_MANUSCRIPT_ID,
        manuscriptVersionId: FIXTURE_MANUSCRIPT_VERSION_ID,
        contentHash: FIXTURE_CONTENT_HASH,
        executionMode: "live",
        allowUnwiredForTests: true,
        hardCapUsd: DEVELOPMENTAL_EDITOR_LIVE_HARD_CAP_USD,
        provider: createMockDevelopmentalEditorLiveProvider({
          complete: async () => ({
            content: JSON.stringify(modelPayloadFromReview()),
            usage: { inputTokens: 40, outputTokens: 20, cachedTokens: 0, cacheCreationTokens: 0 },
          }),
        }),
        persistDraft: async (args) => ({
          ok: false,
          authoritative: false,
          rpc_name: "publish_developmental_editor_review_draft",
          code: "publish_failed",
          message: "boom",
          review: args.review,
        }),
      },
    });
    assert.equal(result.ok, false);
    assert.equal(result.published, false);
    assert.equal(result.error_code, "publish_failed");
  });

  it("wires execute.ts to the Developmental Editor live runner", () => {
    const execute = readFileSync(join(ROOT, "lib/execute-expert/execute.ts"), "utf8");
    assert.match(execute, /runDevelopmentalEditorLiveExecution/);
    assert.match(execute, /isDevelopmentalEditorLiveExecutionAllowed/);
  });

  it("always enforces maxChars even when CHAPTER headings are present", () => {
    const longChapter = ["CHAPTER ONE", "", "x".repeat(20_000)].join("\n");
    const excerpt = extractFirstNChaptersOrTruncate(longChapter, 2, 8_000);
    assert.ok(excerpt.length <= 8_000);
  });

  it("uses an empty live brief instead of dry-run synthetic handoff fixtures", () => {
    const brief = emptyDevelopmentalEditorLiveBrief();
    assert.equal(brief.status, "intake_only");
    assert.equal(brief.entry_count, 0);
    assert.deepEqual(brief.entries, []);
    assert.equal(brief.memo_recommendation, null);
  });

  it("drops a malformed finding instead of failing the whole review (Amendment 004 salvage)", async () => {
    resetLiveProviderInvocationCountForTests();
    let persistedFindings: unknown[] | null = null;
    const result = await runDevelopmentalEditorLiveExecution({
      request: {
        expert_key: "developmental_editor",
        expert_version_id: EXPERT_VERSION_ID,
        manuscript_id: FIXTURE_MANUSCRIPT_ID,
        manuscript_version_id: FIXTURE_MANUSCRIPT_VERSION_ID,
        content_hash: FIXTURE_CONTENT_HASH,
        mode: "live",
        manuscript_text: LIVE_MANUSCRIPT,
      },
      options: {
        expertKey: "developmental_editor",
        manuscriptId: FIXTURE_MANUSCRIPT_ID,
        manuscriptVersionId: FIXTURE_MANUSCRIPT_VERSION_ID,
        contentHash: FIXTURE_CONTENT_HASH,
        executionMode: "live",
        allowUnwiredForTests: true,
        hardCapUsd: DEVELOPMENTAL_EDITOR_LIVE_HARD_CAP_USD,
        provider: createMockDevelopmentalEditorLiveProvider({
          complete: async () => ({
            content: JSON.stringify({
              ...modelPayloadFromReview(),
              findings: [{ title: null, severity: "high" }],
            }),
            usage: { inputTokens: 40, outputTokens: 20, cachedTokens: 0, cacheCreationTokens: 0 },
          }),
        }),
        persistDraft: async (args) => {
          persistedFindings = (args.review as { findings: unknown[] }).findings;
          return {
            ok: false,
            authoritative: false,
            rpc_name: "publish_developmental_editor_review_draft",
            code: "publish_failed",
            message: "captured",
            review: args.review,
          };
        },
      },
    });

    // Validation no longer rejects the run: the malformed finding is dropped and the
    // review reaches the persistence step (stubbed here to stop the test).
    assert.deepEqual(persistedFindings, []);
    assert.equal(result.error_code, "publish_failed");
    assert.equal(result.cost.call_count, 1);
  });

  it("salvages truncated unterminated JSON instead of leaking SyntaxError", async () => {
    resetLiveProviderInvocationCountForTests();
    const truncated = [
      '{"priority":"High","summary":"Opening pressure is thin","strengths":["Clear geography"],',
      '"findings":[{"finding_id":"f1","issue_type":"opening","title":"Ferry cost","observation":"Delay is free",',
      '"severity":"medium","confidence":"high","recommendation":"Raise cost","recommendation_type":"expand_causality",',
      '"success_criterion":"Delay costs something","manuscript_evidence":[{"excerpt":"Mara checked the ferry"}]},',
      '{"finding_id":"f2","title":"Cut mid-string',
    ].join("");
    const result = await runDevelopmentalEditorLiveExecution({
      request: {
        expert_key: "developmental_editor",
        expert_version_id: EXPERT_VERSION_ID,
        manuscript_id: FIXTURE_MANUSCRIPT_ID,
        manuscript_version_id: FIXTURE_MANUSCRIPT_VERSION_ID,
        content_hash: FIXTURE_CONTENT_HASH,
        mode: "live",
        manuscript_text: LIVE_MANUSCRIPT,
      },
      options: {
        expertKey: "developmental_editor",
        manuscriptId: FIXTURE_MANUSCRIPT_ID,
        manuscriptVersionId: FIXTURE_MANUSCRIPT_VERSION_ID,
        contentHash: FIXTURE_CONTENT_HASH,
        executionMode: "live",
        allowUnwiredForTests: true,
        hardCapUsd: DEVELOPMENTAL_EDITOR_LIVE_HARD_CAP_USD,
        provider: createMockDevelopmentalEditorLiveProvider({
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
          rpc_name: "publish_developmental_editor_review_draft",
          review: args.review,
          review_id: "draft-de-truncated-001",
          persisted: true,
        }),
      },
    });

    assert.ok(
      (result.diagnostics ?? []).every((line) => !/Unterminated string/i.test(line)),
      `diagnostics leaked raw parse error: ${result.diagnostics?.join(" | ")}`,
    );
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
    assert.equal(result.review?.review_status, "partial");
  });
});
