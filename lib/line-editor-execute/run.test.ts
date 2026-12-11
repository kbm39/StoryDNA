import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  LINE_EDITOR_EXECUTE_ACK,
  LINE_EDITOR_EXECUTE_EXPERT_VERSION_ID,
} from "@/experts/line-editor/execute-ui-constants.ts";
import { FIXTURE_CONTENT_HASH, FIXTURE_MANUSCRIPT_ID, FIXTURE_MANUSCRIPT_VERSION_ID } from "@/experts/line-editor/fixtures.ts";
import type { ExecuteExpertResult } from "@/lib/execute-expert/types.ts";
import { runLineEditorExecuteForManuscript } from "./run.ts";
import type { LineEditorExecuteSnapshot } from "./types.ts";

const SNAPSHOT: LineEditorExecuteSnapshot = {
  title: "Test Manuscript",
  manuscript_id: FIXTURE_MANUSCRIPT_ID,
  manuscript_version_id: FIXTURE_MANUSCRIPT_VERSION_ID,
  content_hash: FIXTURE_CONTENT_HASH,
  manuscript_text: "CHAPTER 1\n\nThe rain whispered against the glass.",
  series_id: null,
  series_order: null,
  intake_brief: null,
};

function okResult(overrides?: Partial<ExecuteExpertResult>): ExecuteExpertResult {
  return {
    ok: true,
    execution_mode: "live",
    expert_key: "line_editor",
    expert_version: "v1.0.0-certified",
    expert_version_id: LINE_EDITOR_EXECUTE_EXPERT_VERSION_ID,
    workflow_id: "wf-test",
    workflow_type: "line_editor_review",
    workflow_definition_version: "line_editor_review@v1-certified",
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
        issue_type: "clarity",
        severity: "medium",
        observation: "Opening image is strong.",
        recommendation: "Keep the sensory beat.",
        suggested_alternatives: [
          "Keep the sensory beat; cut the summary that follows.",
          "Lead with the concrete image, then the reaction.",
        ],
        success_criterion: null,
        priority_rank: 1,
      },
    ],
    candidate_canon_delta: [],
    entity_ambiguities: [],
    validation: { ok: true, errors: [] },
    provenance: { provider: "anthropic", model: "claude-opus-4-8" },
    cost: {
      expert_key: "line_editor",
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

describe("runLineEditorExecuteForManuscript", () => {
  it("requires spend ack", async () => {
    const result = await runLineEditorExecuteForManuscript({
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
    const result = await runLineEditorExecuteForManuscript({
      manuscriptId: FIXTURE_MANUSCRIPT_ID,
      ack: LINE_EDITOR_EXECUTE_ACK,
      reviewScope: "",
      loadSnapshot: async () => SNAPSHOT,
      execute: async () => okResult(),
    });
    assert.equal(result.ok, false);
    if (!result.ok) assert.equal(result.error_code, "review_scope_required");
  });

  it("rejects unsupported ReviewScope", async () => {
    const result = await runLineEditorExecuteForManuscript({
      manuscriptId: FIXTURE_MANUSCRIPT_ID,
      ack: LINE_EDITOR_EXECUTE_ACK,
      reviewScope: "character",
      loadSnapshot: async () => SNAPSHOT,
      execute: async () => okResult(),
    });
    assert.equal(result.ok, false);
    if (!result.ok) assert.equal(result.error_code, "review_scope_invalid");
  });

  it("requires chapter selection for chapter/scene/dialogue when CHAPTER headings exist", async () => {
    const previous = process.env.ANTHROPIC_API_KEY;
    process.env.ANTHROPIC_API_KEY = "sk-test-present";
    try {
      const result = await runLineEditorExecuteForManuscript({
        manuscriptId: FIXTURE_MANUSCRIPT_ID,
        ack: LINE_EDITOR_EXECUTE_ACK,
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
      const result = await runLineEditorExecuteForManuscript({
        manuscriptId: FIXTURE_MANUSCRIPT_ID,
        ack: LINE_EDITOR_EXECUTE_ACK,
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

  it("calls executeExpert live with review_scope and chapter_indices", async () => {
    const previous = process.env.ANTHROPIC_API_KEY;
    process.env.ANTHROPIC_API_KEY = "sk-test-present";
    try {
      let seen: unknown;
      const result = await runLineEditorExecuteForManuscript({
        manuscriptId: FIXTURE_MANUSCRIPT_ID,
        ack: LINE_EDITOR_EXECUTE_ACK,
        reviewScope: "dialogue",
        chapterIndices: [0],
        loadSnapshot: async () => SNAPSHOT,
        execute: async (request) => {
          seen = request;
          return {
            ...okResult(),
            draft_review_id: "dddddddd-eeee-ffff-aaaa-bbbbbbbbbbbb",
          } as ExecuteExpertResult;
        },
      });
      assert.equal(result.ok, true);
      assert.deepEqual(seen, {
        expert_key: "line_editor",
        expert_version_id: LINE_EDITOR_EXECUTE_EXPERT_VERSION_ID,
        manuscript_id: FIXTURE_MANUSCRIPT_ID,
        manuscript_version_id: FIXTURE_MANUSCRIPT_VERSION_ID,
        content_hash: FIXTURE_CONTENT_HASH,
        mode: "live",
        manuscript_text: SNAPSHOT.manuscript_text,
        series_id: null,
        series_order: null,
        prior_authoritative_manuscript_versions: [],
        review_scope: "dialogue",
        chapter_indices: [0],
        intake_brief: undefined,
      });
      if (result.ok) {
        assert.equal(result.review_scope, "dialogue");
        assert.equal(result.findings.length, 1);
        assert.equal(result.findings[0]?.observation, "Opening image is strong.");
        assert.equal(result.findings[0]?.suggested_alternatives.length, 2);
        assert.equal(result.used_handoff_brief, false);
        assert.equal(result.draft_review_id, "dddddddd-eeee-ffff-aaaa-bbbbbbbbbbbb");
        assert.equal(result.persist_warning, null);
      }
    } finally {
      if (previous === undefined) delete process.env.ANTHROPIC_API_KEY;
      else process.env.ANTHROPIC_API_KEY = previous;
    }
  });

  it("blocks cross-site requests", async () => {
    const result = await runLineEditorExecuteForManuscript({
      manuscriptId: FIXTURE_MANUSCRIPT_ID,
      ack: LINE_EDITOR_EXECUTE_ACK,
      reviewScope: "chapter",
      chapterIndices: [0],
      secFetchSite: "cross-site",
      loadSnapshot: async () => SNAPSHOT,
      execute: async () => okResult(),
    });
    assert.equal(result.ok, false);
    if (!result.ok) assert.equal(result.error_code, "cross_site_forbidden");
  });

  it("returns a panel error when executeExpert throws (provider/stream failure)", async () => {
    const previous = process.env.ANTHROPIC_API_KEY;
    process.env.ANTHROPIC_API_KEY = "sk-test-present";
    try {
      const result = await runLineEditorExecuteForManuscript({
        manuscriptId: FIXTURE_MANUSCRIPT_ID,
        ack: LINE_EDITOR_EXECUTE_ACK,
        reviewScope: "chapter",
        chapterIndices: [0],
        loadSnapshot: async () => SNAPSHOT,
        execute: async () => {
          throw new Error("Anthropic stream aborted mid-response");
        },
      });
      assert.equal(result.ok, false);
      if (!result.ok) {
        assert.equal(result.error_code, "execute_failed");
        assert.match(result.error_message, /Anthropic stream aborted/);
      }
    } finally {
      if (previous === undefined) delete process.env.ANTHROPIC_API_KEY;
      else process.env.ANTHROPIC_API_KEY = previous;
    }
  });
});
