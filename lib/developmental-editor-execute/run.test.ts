import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  DEVELOPMENTAL_EDITOR_EXECUTE_ACK,
  DEVELOPMENTAL_EDITOR_EXECUTE_EXPERT_VERSION_ID,
} from "@/experts/developmental-editor/execute-ui-constants.ts";
import {
  FIXTURE_CONTENT_HASH,
  FIXTURE_MANUSCRIPT_ID,
  FIXTURE_MANUSCRIPT_VERSION_ID,
} from "@/experts/developmental-editor/fixtures.ts";
import type { ExecuteExpertResult } from "@/lib/execute-expert/types.ts";
import { runDevelopmentalEditorExecuteForManuscript, selectChapterText } from "./run.ts";
import type { DevelopmentalEditorExecuteSnapshot } from "./types.ts";

const SNAPSHOT: DevelopmentalEditorExecuteSnapshot = {
  title: "Test Manuscript",
  manuscript_id: FIXTURE_MANUSCRIPT_ID,
  manuscript_version_id: FIXTURE_MANUSCRIPT_VERSION_ID,
  content_hash: FIXTURE_CONTENT_HASH,
  manuscript_text: "CHAPTER 1\n\nThe ferry left without her.",
  series_id: null,
  series_order: null,
  intake_brief: null,
};

function okResult(overrides?: Partial<ExecuteExpertResult>): ExecuteExpertResult {
  return {
    ok: true,
    execution_mode: "live",
    expert_key: "developmental_editor",
    expert_version: "v1.0.0-certified",
    expert_version_id: DEVELOPMENTAL_EDITOR_EXECUTE_EXPERT_VERSION_ID,
    workflow_id: "wf-de-test",
    workflow_type: "developmental_editor_review",
    workflow_definition_version: "developmental_editor_review@v1-certified",
    phases: ["completed"],
    manuscript_id: FIXTURE_MANUSCRIPT_ID,
    manuscript_version_id: FIXTURE_MANUSCRIPT_VERSION_ID,
    content_hash: FIXTURE_CONTENT_HASH,
    series_id: null,
    series_order: null,
    prior_authoritative_manuscript_versions: [],
    status: "completed",
    published: false,
    findings: [
      {
        finding_id: "f1",
        issue_type: "structure",
        severity: "high",
        observation: "Middle stalls after the ferry.",
        recommendation: "Force a worse choice each beat.",
        success_criterion: null,
        priority_rank: 1,
      },
    ],
    candidate_canon_delta: [],
    entity_ambiguities: [],
    validation: { ok: true, errors: [] },
    provenance: { provider: "anthropic", model: "claude-opus-4-8" },
    cost: {
      expert_key: "developmental_editor",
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

describe("runDevelopmentalEditorExecuteForManuscript", () => {
  it("requires spend ack", async () => {
    const result = await runDevelopmentalEditorExecuteForManuscript({
      manuscriptId: FIXTURE_MANUSCRIPT_ID,
      ack: "",
      loadSnapshot: async () => SNAPSHOT,
      execute: async () => okResult(),
    });
    assert.equal(result.ok, false);
    if (!result.ok) assert.equal(result.error_code, "ack_required");
  });

  it("calls executeExpert live and returns findings", async () => {
    const previous = process.env.ANTHROPIC_API_KEY;
    process.env.ANTHROPIC_API_KEY = "sk-test-present";
    try {
      let seen: unknown;
      const result = await runDevelopmentalEditorExecuteForManuscript({
        manuscriptId: FIXTURE_MANUSCRIPT_ID,
        ack: DEVELOPMENTAL_EDITOR_EXECUTE_ACK,
        loadSnapshot: async () => SNAPSHOT,
        execute: async (request) => {
          seen = request;
          return okResult();
        },
      });
      assert.equal(result.ok, true);
      assert.deepEqual(seen, {
        expert_key: "developmental_editor",
        expert_version_id: DEVELOPMENTAL_EDITOR_EXECUTE_EXPERT_VERSION_ID,
        manuscript_id: FIXTURE_MANUSCRIPT_ID,
        manuscript_version_id: FIXTURE_MANUSCRIPT_VERSION_ID,
        content_hash: FIXTURE_CONTENT_HASH,
        mode: "live",
        manuscript_text: SNAPSHOT.manuscript_text,
        series_id: null,
        series_order: null,
        prior_authoritative_manuscript_versions: [],
        intake_brief: undefined,
      });
      if (!result.ok) return;
      assert.equal(result.findings.length, 1);
      assert.equal(result.findings[0]?.issue_type, "structure");
      assert.equal(result.authoritative, false);
      assert.equal(result.used_handoff_brief, false);
    } finally {
      if (previous === undefined) delete process.env.ANTHROPIC_API_KEY;
      else process.env.ANTHROPIC_API_KEY = previous;
    }
  });

  it("blocks cross-site requests", async () => {
    const result = await runDevelopmentalEditorExecuteForManuscript({
      manuscriptId: FIXTURE_MANUSCRIPT_ID,
      ack: DEVELOPMENTAL_EDITOR_EXECUTE_ACK,
      secFetchSite: "cross-site",
      loadSnapshot: async () => SNAPSHOT,
      execute: async () => okResult(),
    });
    assert.equal(result.ok, false);
    if (!result.ok) assert.equal(result.error_code, "cross_site_forbidden");
  });
});

describe("selectChapterText", () => {
  const text = [
    "CHAPTER ONE: START",
    "",
    "First.",
    "",
    "CHAPTER TWO: MIDDLE",
    "",
    "Second.",
    "",
    "CHAPTER THREE: END",
    "",
    "Third.",
  ].join("\n");

  it("returns only the chosen chapters, in book order", () => {
    const out = selectChapterText(text, [2, 0]) ?? "";
    assert.ok(out.includes("First.") && out.includes("Third."));
    assert.ok(!out.includes("Second."));
    assert.ok(out.indexOf("First.") < out.indexOf("Third."));
  });

  it("returns null when no chosen chapter exists", () => {
    assert.equal(selectChapterText(text, [7]), null);
  });
});
