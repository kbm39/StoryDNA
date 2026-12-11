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
import { LINE_EDITOR } from "./definition.ts";
import { LINE_EDITOR_VERSION } from "./contracts.ts";

const LIVE_MANUSCRIPT = [
  "CHAPTER ONE",
  "",
  '"You\'re early," said the man in the green slicker.',
  '"And you\'re late," Mara said.',
  "",
  "CHAPTER TWO",
  "",
  "By morning the envelopes were gone from her coat.",
].join("\n");
import {
  FIXTURE_CONTENT_HASH,
  FIXTURE_MANUSCRIPT_ID,
  FIXTURE_MANUSCRIPT_VERSION_ID,
  buildValidLineEditorReview,
} from "./fixtures.ts";
import { LINE_EDITOR_LIVE_HARD_CAP_USD } from "./live-constants.ts";
import { runLineEditorLiveExecution } from "./live-execute.ts";
import {
  isLineEditorLiveExecutionAllowed,
  lineEditorLiveGateSnapshot,
} from "./live-flags.ts";
import { extractFirstNChaptersOrTruncate } from "./live-hard-cap.ts";
import {
  chaptersForLineEditorReviewScope,
  emptyLineEditorLiveBrief,
  resolveLineEditorLiveReviewScope,
} from "./live-pipeline.ts";
import {
  createAnthropicLineEditorLiveProvider,
  createDisabledLineEditorLiveProvider,
  createMockLineEditorLiveProvider,
} from "./live-provider.ts";
import { LIVE_LINE_EDITOR_PIPELINE_PHASES } from "./live-types.ts";
import { lineEditorRuntimeDefinition } from "./runtime-definition.ts";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const EXPERT_VERSION_ID = "a1b2c3d4-e5f6-7890-abcd-ef1234567890";

function modelPayloadFromReview() {
  const review = buildValidLineEditorReview({
    definition_hash: lineEditorRuntimeDefinition().runtime_versions.definition_hash,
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

describe("Line Editor live Execute Expert", () => {
  it("opens live gates and honors ReviewScope compatibility", async () => {
    const gates = lineEditorLiveGateSnapshot();
    assert.equal(gates.runtime_enabled, true);
    assert.equal(gates.registry_execution_wired, true);
    assert.equal(gates.catalog_selectable, true);
    assert.equal(isLineEditorLiveExecutionAllowed(), true);
    assert.deepEqual(LINE_EDITOR.scopeCompatibility, ["book", "chapter", "scene", "dialogue"]);
    assert.equal(resolveLineEditorLiveReviewScope(), "chapter");
    assert.equal(resolveLineEditorLiveReviewScope("book"), "book");
    assert.equal(chaptersForLineEditorReviewScope("book"), 2);
    assert.equal(chaptersForLineEditorReviewScope("dialogue"), 1);
    assert.throws(() => resolveLineEditorLiveReviewScope("character"));

    const blank = await executeExpert({
      expert_key: "line_editor",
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
      const disabled = createDisabledLineEditorLiveProvider();
      await assert.rejects(() =>
        disabled.complete({ role: "line_editor_review", system: "s", user: "u" }),
      );
      const anthropic = createAnthropicLineEditorLiveProvider();
      await assert.rejects(() =>
        anthropic.complete({ role: "line_editor_review", system: "s", user: "u" }),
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
    const result = await runLineEditorLiveExecution({
      request: {
        expert_key: "line_editor",
        expert_version_id: EXPERT_VERSION_ID,
        manuscript_id: FIXTURE_MANUSCRIPT_ID,
        manuscript_version_id: FIXTURE_MANUSCRIPT_VERSION_ID,
        content_hash: FIXTURE_CONTENT_HASH,
        mode: "live",
        manuscript_text: LIVE_MANUSCRIPT,
        review_scope: "chapter",
      },
      options: {
        expertKey: "line_editor",
        manuscriptId: FIXTURE_MANUSCRIPT_ID,
        manuscriptVersionId: FIXTURE_MANUSCRIPT_VERSION_ID,
        contentHash: FIXTURE_CONTENT_HASH,
        executionMode: "live",
        allowUnwiredForTests: true,
        hardCapUsd: LINE_EDITOR_LIVE_HARD_CAP_USD,
        provider: createMockLineEditorLiveProvider({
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
            rpc_name: "publish_line_editor_review_draft",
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
    assert.equal(result.expert_version, LINE_EDITOR_VERSION);
    assert.equal(result.hard_cap_usd, LINE_EDITOR_LIVE_HARD_CAP_USD);
    assert.equal(result.blocked_by_hard_cap, false);
    assert.deepEqual([...result.live_phases], [...LIVE_LINE_EDITOR_PIPELINE_PHASES]);
    assert.deepEqual(phases, [...LIVE_LINE_EDITOR_PIPELINE_PHASES]);
    assert.equal(getLiveProviderInvocationCount(), 1);
    assert.equal(result.cost.call_count, 1);
    assert.ok(result.review);
    assert.equal(result.review?.authoritative, false);
  });

  it("keeps published=true when cancel arrives after a successful draft RPC", async () => {
    resetLiveProviderInvocationCountForTests();
    let cancelAfterPublish = false;
    const result = await runLineEditorLiveExecution({
      request: {
        expert_key: "line_editor",
        expert_version_id: EXPERT_VERSION_ID,
        manuscript_id: FIXTURE_MANUSCRIPT_ID,
        manuscript_version_id: FIXTURE_MANUSCRIPT_VERSION_ID,
        content_hash: FIXTURE_CONTENT_HASH,
        mode: "live",
        manuscript_text: LIVE_MANUSCRIPT,
        review_scope: "chapter",
      },
      options: {
        expertKey: "line_editor",
        manuscriptId: FIXTURE_MANUSCRIPT_ID,
        manuscriptVersionId: FIXTURE_MANUSCRIPT_VERSION_ID,
        contentHash: FIXTURE_CONTENT_HASH,
        executionMode: "live",
        allowUnwiredForTests: true,
        hardCapUsd: LINE_EDITOR_LIVE_HARD_CAP_USD,
        shouldCancel: async () => cancelAfterPublish,
        provider: createMockLineEditorLiveProvider({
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
            rpc_name: "publish_line_editor_review_draft",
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

  it("wires execute.ts to the Line Editor live runner", () => {
    const execute = readFileSync(join(ROOT, "lib/execute-expert/execute.ts"), "utf8");
    assert.match(execute, /runLineEditorLiveExecution/);
    assert.match(execute, /isLineEditorLiveExecutionAllowed/);
  });

  it("always enforces maxChars even when CHAPTER headings are present", () => {
    const longChapter = ["CHAPTER ONE", "", "x".repeat(20_000)].join("\n");
    const excerpt = extractFirstNChaptersOrTruncate(longChapter, 2, 12_000);
    assert.ok(excerpt.length <= 12_000);
  });

  it("uses an empty live brief instead of dry-run synthetic handoff fixtures", () => {
    const brief = emptyLineEditorLiveBrief();
    assert.equal(brief.status, "intake_only");
    assert.equal(brief.entry_count, 0);
    assert.deepEqual(brief.entries, []);
    assert.equal(brief.memo_recommendation, null);
  });

  it("soft-degrades DB publish_failed into an in-memory completed draft", async () => {
    resetLiveProviderInvocationCountForTests();
    const result = await runLineEditorLiveExecution({
      request: {
        expert_key: "line_editor",
        expert_version_id: EXPERT_VERSION_ID,
        manuscript_id: FIXTURE_MANUSCRIPT_ID,
        manuscript_version_id: FIXTURE_MANUSCRIPT_VERSION_ID,
        content_hash: FIXTURE_CONTENT_HASH,
        mode: "live",
        manuscript_text: LIVE_MANUSCRIPT,
        review_scope: "chapter",
      },
      options: {
        expertKey: "line_editor",
        manuscriptId: FIXTURE_MANUSCRIPT_ID,
        manuscriptVersionId: FIXTURE_MANUSCRIPT_VERSION_ID,
        contentHash: FIXTURE_CONTENT_HASH,
        executionMode: "live",
        allowUnwiredForTests: true,
        hardCapUsd: LINE_EDITOR_LIVE_HARD_CAP_USD,
        provider: createMockLineEditorLiveProvider({
          complete: async () => ({
            content: JSON.stringify(modelPayloadFromReview()),
            usage: { inputTokens: 40, outputTokens: 20, cachedTokens: 0, cacheCreationTokens: 0 },
          }),
        }),
        persistDraft: async (args) => ({
          ok: false,
          authoritative: false,
          rpc_name: "publish_line_editor_review_draft",
          code: "publish_failed",
          message: "Could not find the function public.publish_line_editor_review_draft",
          review: args.review,
        }),
      },
    });

    assert.equal(result.ok, true, result.diagnostics?.join("; "));
    assert.equal(result.published, false);
    assert.equal(result.draft_review_id, null);
    assert.ok(result.review);
    assert.match(result.diagnostics?.[0] ?? "", /publish_line_editor_review_draft/);
  });

  it("drops a malformed finding instead of failing the whole review (Amendment 004 salvage)", async () => {
    resetLiveProviderInvocationCountForTests();
    let persistedFindings: unknown[] | null = null;
    const result = await runLineEditorLiveExecution({
      request: {
        expert_key: "line_editor",
        expert_version_id: EXPERT_VERSION_ID,
        manuscript_id: FIXTURE_MANUSCRIPT_ID,
        manuscript_version_id: FIXTURE_MANUSCRIPT_VERSION_ID,
        content_hash: FIXTURE_CONTENT_HASH,
        mode: "live",
        manuscript_text: LIVE_MANUSCRIPT,
        review_scope: "chapter",
      },
      options: {
        expertKey: "line_editor",
        manuscriptId: FIXTURE_MANUSCRIPT_ID,
        manuscriptVersionId: FIXTURE_MANUSCRIPT_VERSION_ID,
        contentHash: FIXTURE_CONTENT_HASH,
        executionMode: "live",
        allowUnwiredForTests: true,
        hardCapUsd: LINE_EDITOR_LIVE_HARD_CAP_USD,
        provider: createMockLineEditorLiveProvider({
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
            rpc_name: "publish_line_editor_review_draft",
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
    assert.equal(result.published, false);
    assert.equal(result.cost.call_count, 1);
  });
});
