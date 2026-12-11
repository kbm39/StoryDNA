import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  MILITARY_EXPERT_EXECUTE_ACK,
  MILITARY_EXPERT_EXECUTE_EXPERT_VERSION_ID,
} from "@/experts/military-expert/execute-ui-constants.ts";
import {
  FIXTURE_CONTENT_HASH,
  FIXTURE_MANUSCRIPT_ID,
  FIXTURE_MANUSCRIPT_VERSION_ID,
} from "@/experts/military-expert/fixtures.ts";
import type { ExecuteExpertResult } from "@/lib/execute-expert/types.ts";
import { runMilitaryExpertExecuteForManuscript } from "./run.ts";
import type { MilitaryExpertExecuteSnapshot } from "./types.ts";

const SNAPSHOT: MilitaryExpertExecuteSnapshot = {
  title: "Test Manuscript",
  manuscript_id: FIXTURE_MANUSCRIPT_ID,
  manuscript_version_id: FIXTURE_MANUSCRIPT_VERSION_ID,
  content_hash: FIXTURE_CONTENT_HASH,
  manuscript_text: "CHAPTER 1\n\nThe captain signed the op order.",
  series_id: null,
  series_order: null,
  intake_brief: null,
};

function okResult(overrides?: Partial<ExecuteExpertResult>): ExecuteExpertResult {
  return {
    ok: true,
    execution_mode: "live",
    expert_key: "military_expert",
    expert_version: "v1.0.0-certified",
    expert_version_id: MILITARY_EXPERT_EXECUTE_EXPERT_VERSION_ID,
    workflow_id: "wf-test",
    workflow_type: "military_expert_review",
    workflow_definition_version: "military_expert_review@v1-certified",
    phases: ["completed"],
    manuscript_id: FIXTURE_MANUSCRIPT_ID,
    manuscript_version_id: FIXTURE_MANUSCRIPT_VERSION_ID,
    content_hash: FIXTURE_CONTENT_HASH,
    series_id: null,
    series_order: null,
    prior_authoritative_manuscript_versions: [],
    status: "completed",
    published: true,
    findings: [
      {
        finding_id: "f1",
        category: "command_and_organization",
        realism_status: "probable_concern",
        severity: "moderate",
        observation: "Rank authority looks stretched.",
        recommendation: "Clarify who tasks the element.",
        operational_impact: "Command credibility weakens.",
      },
    ],
    candidate_canon_delta: [],
    entity_ambiguities: [],
    validation: { ok: true, errors: [] },
    provenance: { provider: "anthropic", model: "claude-opus-4-8" },
    cost: {
      expert_key: "military_expert",
      execution_mode: "live",
      provider: "anthropic",
      model: "claude-opus-4-8",
      call_count: 1,
      input_tokens: 10,
      output_tokens: 5,
      cached_tokens: 0,
      cache_creation_tokens: 0,
      total_cost_usd: 0.0123,
      runtime_ms: 12,
      token_counts: "exact",
      cost_status: "exact",
    },
    runtime_ms: 12,
    canon_writes: { accepted_facts: 0, accepted_bible_revisions: 0, persisted: false },
    read_model: null,
    ...overrides,
  };
}

describe("runMilitaryExpertExecuteForManuscript", () => {
  it("requires spend ack", async () => {
    const result = await runMilitaryExpertExecuteForManuscript({
      manuscriptId: FIXTURE_MANUSCRIPT_ID,
      ack: "",
      reviewScope: "chapter",
      loadSnapshot: async () => SNAPSHOT,
      execute: async () => okResult(),
    });
    assert.equal(result.ok, false);
    if (!result.ok) assert.equal(result.error_code, "ack_required");
  });

  it("requires ReviewScope", async () => {
    const result = await runMilitaryExpertExecuteForManuscript({
      manuscriptId: FIXTURE_MANUSCRIPT_ID,
      ack: MILITARY_EXPERT_EXECUTE_ACK,
      reviewScope: "",
      loadSnapshot: async () => SNAPSHOT,
      execute: async () => okResult(),
    });
    assert.equal(result.ok, false);
    if (!result.ok) assert.equal(result.error_code, "review_scope_required");
  });

  it("requires chapter selection for chapter/scene when CHAPTER headings exist", async () => {
    const previous = process.env.ANTHROPIC_API_KEY;
    process.env.ANTHROPIC_API_KEY = "sk-test-present";
    try {
      const result = await runMilitaryExpertExecuteForManuscript({
        manuscriptId: FIXTURE_MANUSCRIPT_ID,
        ack: MILITARY_EXPERT_EXECUTE_ACK,
        reviewScope: "chapter",
        chapterIndices: [],
        secFetchSite: "same-origin",
        loadSnapshot: async () => SNAPSHOT,
        execute: async () => okResult(),
      });
      assert.equal(result.ok, false);
      if (!result.ok) assert.equal(result.error_code, "chapter_selection_required");
    } finally {
      if (previous === undefined) delete process.env.ANTHROPIC_API_KEY;
      else process.env.ANTHROPIC_API_KEY = previous;
    }
  });

  it("allows chapter/scene without picks when manuscript has no CHAPTER headings", async () => {
    const previous = process.env.ANTHROPIC_API_KEY;
    process.env.ANTHROPIC_API_KEY = "sk-test-present";
    try {
      let captured: unknown = null;
      const result = await runMilitaryExpertExecuteForManuscript({
        manuscriptId: FIXTURE_MANUSCRIPT_ID,
        ack: MILITARY_EXPERT_EXECUTE_ACK,
        reviewScope: "chapter",
        chapterIndices: [],
        secFetchSite: "same-origin",
        loadSnapshot: async () => ({
          ...SNAPSHOT,
          manuscript_text: "No headings here — just continuous prose for excerpt fallback.",
        }),
        execute: async (request) => {
          captured = request;
          return okResult();
        },
      });
      assert.equal(result.ok, true);
      assert.equal(
        (captured as { chapter_indices?: number[] } | null)?.chapter_indices,
        undefined,
      );
    } finally {
      if (previous === undefined) delete process.env.ANTHROPIC_API_KEY;
      else process.env.ANTHROPIC_API_KEY = previous;
    }
  });

  it("calls executeExpert in live mode with review_scope and chapter_indices", async () => {
    const previous = process.env.ANTHROPIC_API_KEY;
    process.env.ANTHROPIC_API_KEY = "sk-test-present";
    try {
      let captured: unknown = null;
      const result = await runMilitaryExpertExecuteForManuscript({
        manuscriptId: FIXTURE_MANUSCRIPT_ID,
        ack: MILITARY_EXPERT_EXECUTE_ACK,
        reviewScope: "scene",
        chapterIndices: [0],
        secFetchSite: "same-origin",
        loadSnapshot: async () => SNAPSHOT,
        execute: async (request) => {
          captured = request;
          return {
            ...okResult(),
            draft_review_id: "draft-1",
          } as ExecuteExpertResult;
        },
      });
      assert.equal(result.ok, true);
      if (!result.ok) return;
      assert.equal(result.review_scope, "scene");
      assert.equal(result.authoritative, false);
      assert.equal(result.persist_warning, null);
      assert.equal(result.findings.length, 1);
      assert.equal(result.findings[0]?.category, "command_and_organization");
      assert.deepEqual(captured, {
        expert_key: "military_expert",
        expert_version_id: MILITARY_EXPERT_EXECUTE_EXPERT_VERSION_ID,
        manuscript_id: FIXTURE_MANUSCRIPT_ID,
        manuscript_version_id: FIXTURE_MANUSCRIPT_VERSION_ID,
        content_hash: FIXTURE_CONTENT_HASH,
        mode: "live",
        manuscript_text: SNAPSHOT.manuscript_text,
        series_id: null,
        series_order: null,
        prior_authoritative_manuscript_versions: [],
        review_scope: "scene",
        chapter_indices: [0],
      });
    } finally {
      if (previous === undefined) delete process.env.ANTHROPIC_API_KEY;
      else process.env.ANTHROPIC_API_KEY = previous;
    }
  });
});
