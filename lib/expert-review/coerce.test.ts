import assert from "node:assert/strict";
import { describe, it } from "node:test";
import * as LE from "@/experts/line-editor/fixtures.ts";
import * as ME from "@/experts/military-expert/fixtures.ts";
import { LINE_REVIEW_STATUSES } from "@/experts/line-editor/contracts.ts";
import { MILITARY_EXPERT_ESCALATION_EXPERTS } from "@/experts/military-expert/contracts.ts";
import { runLineEditorLiveExecution } from "@/experts/line-editor/live-execute.ts";
import { createMockLineEditorLiveProvider } from "@/experts/line-editor/live-provider.ts";
import { runMilitaryExpertLiveExecution } from "@/experts/military-expert/live-execute.ts";
import { createMockMilitaryExpertLiveProvider } from "@/experts/military-expert/live-provider.ts";
import { softFillLibrarianFinding } from "@/experts/librarian/repair.ts";
import { applyDevelopmentalEditorSystemOwnedFields } from "@/experts/developmental-editor/live-model-output.ts";
import { applyLibrarianSystemOwnedFields } from "@/experts/librarian/live-model-output.ts";
import { LINE_EDITOR_EXECUTE_ACK } from "@/experts/line-editor/execute-ui-constants.ts";
import { runLineEditorExecuteForManuscript } from "@/lib/line-editor-execute/run.ts";
import { coerceEscalationExpert, coerceReviewStatus } from "./coerce.ts";

const TEXT = "CHAPTER ONE\n\nThe captain signed the order.\n\nCHAPTER TWO\n\nBy dawn the convoy was gone.";
const VERSION_ID = "a1b2c3d4-e5f6-7890-abcd-ef1234567890";
const usage = { inputTokens: 8000, outputTokens: 4000, cachedTokens: 0, cacheCreationTokens: 0 };

function setup(key: "line_editor" | "military_expert") {
  const ids = {
    manuscript_id: LE.FIXTURE_MANUSCRIPT_ID,
    manuscript_version_id: LE.FIXTURE_MANUSCRIPT_VERSION_ID,
    content_hash: LE.FIXTURE_CONTENT_HASH,
  };
  return {
    request: { expert_key: key, expert_version_id: VERSION_ID, ...ids, mode: "live" as const, manuscript_text: TEXT, review_scope: "chapter" as const },
    options: {
      expertKey: key,
      manuscriptId: ids.manuscript_id,
      manuscriptVersionId: ids.manuscript_version_id,
      contentHash: ids.content_hash,
      executionMode: "live" as const,
      allowUnwiredForTests: true,
      hardCapUsd: 2,
    },
  };
}

function runLine(payload: object) {
  const s = setup("line_editor");
  return runLineEditorLiveExecution({
    request: s.request,
    options: {
      ...s.options,
      provider: createMockLineEditorLiveProvider({ complete: async () => ({ content: JSON.stringify(payload), usage }) }),
      persistDraft: async (a) => ({ ok: true, authoritative: false, rpc_name: "publish_line_editor_review_draft", review: a.review, review_id: "r", persisted: true }),
    },
  } as Parameters<typeof runLineEditorLiveExecution>[0]);
}

function runMilitary(payload: object) {
  const s = setup("military_expert");
  return runMilitaryExpertLiveExecution({
    request: s.request,
    options: {
      ...s.options,
      provider: createMockMilitaryExpertLiveProvider({ complete: async () => ({ content: JSON.stringify(payload), usage }) }),
      persistDraft: async (a) => ({ ok: true, authoritative: false, rpc_name: "publish_military_expert_review_draft", review: a.review, review_id: "r", persisted: true }),
    },
  } as Parameters<typeof runMilitaryExpertLiveExecution>[0]);
}

describe("a wrong label never costs the author a report", () => {
  it("settles the review status", () => {
    const s = (v: unknown, n = 3) => coerceReviewStatus(v, LINE_REVIEW_STATUSES, n);
    assert.equal(s("non_authoritative_draft"), "complete");
    assert.equal(s("Complete"), "complete");
    assert.equal(s("partial"), "partial");
    assert.equal(s("Partial review of two chapters"), "partial");
    assert.equal(s(undefined, 0), "complete");
    assert.equal(s("non_authoritative_draft", 0), "partial");
  });

  it("finds the expert a model meant", () => {
    const e = (v: unknown) => coerceEscalationExpert(v, MILITARY_EXPERT_ESCALATION_EXPERTS);
    for (const v of ["police_procedure_expert", "law_enforcement_expert", "law_enforcement_corrections_expert", "law_enforcement_procedure_expert", "police_procedure_and_legal_expert"])
      assert.equal(e(v), "police_expert", v);
    assert.equal(e("Legal Expert"), "legal_expert");
    assert.equal(e("diplomatic_protocol_expert"), null);
    assert.equal(e(undefined), null);
  });

  for (const status of ["non_authoritative_draft", "Non-authoritative draft", "Non-authoritative line review complete; awaiting author response."])
    it(`keeps a Line Editor report labelled "${status}"`, async () => {
      const review = LE.buildValidLineEditorReview();
      const r = await runLine({ ...review, review_status: status });
      assert.equal(r.ok, true, r.diagnostics?.join("; "));
      assert.equal(r.review?.review_status, "complete");
      assert.equal(r.review?.findings.length, review.findings.length);
    });

  it("settles the status for the Developmental Editor and the Librarian", () => {
    const ids = { manuscript_id: "m", manuscript_version_id: "v", content_hash: "a".repeat(64) };
    const raw = { summary: "s", next_step: "n", strengths: ["x"], findings: [{}], review_status: "non_authoritative_draft", overall_accuracy_assessment: { conclusion: "c", confidence: "high", primary_strengths: ["x"], primary_concerns: [], preservation_priorities: [] } };
    const dev = applyDevelopmentalEditorSystemOwnedFields(raw, { ...ids, intake_brief_entry_count: 0, memo_recommendation: null });
    const lib = applyLibrarianSystemOwnedFields(raw, ids as Parameters<typeof applyLibrarianSystemOwnedFields>[1]);
    assert.equal(dev.review_status, "complete");
    assert.ok(["complete", "partial"].includes(lib.review_status));
  });

  for (const name of ["police_procedure_expert", "law_enforcement_expert", "diplomatic_protocol_expert"])
    it(`keeps a Military Expert report that passes a note to "${name}"`, async () => {
      const review = ME.buildValidMilitaryExpertReview();
      const findings = review.findings.map((f) => ({ ...f, escalation_expert: name }));
      const r = await runMilitary({ ...review, findings });
      assert.equal(r.ok, true, r.diagnostics?.join("; "));
      assert.equal(r.review?.findings.length, findings.length);
      for (const f of r.review!.findings) assert.notEqual(f.escalation_expert, name);
    });

  it("names an expert where the rules require one", async () => {
    const review = ME.buildValidMilitaryExpertReview();
    const findings = review.findings.map((f) => ({ ...f, realism_status: "outside_expertise", escalation_expert: "diplomatic_protocol_expert" }));
    const r = await runMilitary({ ...review, findings });
    assert.equal(r.ok, true, r.diagnostics?.join("; "));
    assert.equal(r.review?.findings[0]?.escalation_expert, "librarian");
  });

  it("drops only the Military Expert note that still fails", async () => {
    const review = ME.buildValidMilitaryExpertReview();
    const good = review.findings[0]!;
    const bad = { ...good, finding_id: "bad", severity: "not_a_severity" };
    const r = await runMilitary({ ...review, findings: [good, bad] });
    assert.equal(r.ok, true, r.diagnostics?.join("; "));
    assert.deepEqual(r.review?.findings.map((f) => f.finding_id), [good.finding_id]);
    assert.equal(r.review?.review_status, "partial");
  });

  it("still rejects a Military Expert report with no usable note", async () => {
    const review = ME.buildValidMilitaryExpertReview();
    const r = await runMilitary({ ...review, findings: [{ ...review.findings[0]!, severity: "not_a_severity" }] });
    assert.equal(r.ok, false);
    assert.ok((r.cost?.total_cost_usd ?? 0) > 0);
  });

  it("sends the Librarian's note to the expert it meant", () => {
    const { finding } = softFillLibrarianFinding({ escalation_expert: "law_enforcement_expert" }, 0);
    assert.equal(finding?.escalation_expert, "police_expert");
  });
});

describe("a failed section reports what it cost", () => {
  it("returns the cost with the error", async () => {
    const previous = process.env.ANTHROPIC_API_KEY;
    process.env.ANTHROPIC_API_KEY = "sk-test-present";
    try {
      const r = await runLineEditorExecuteForManuscript({
        manuscriptId: LE.FIXTURE_MANUSCRIPT_ID,
        ack: LINE_EDITOR_EXECUTE_ACK,
        reviewScope: "chapter",
        chapterIndices: [0],
        loadSnapshot: async () => ({
          title: "T", manuscript_id: LE.FIXTURE_MANUSCRIPT_ID, manuscript_version_id: LE.FIXTURE_MANUSCRIPT_VERSION_ID,
          content_hash: LE.FIXTURE_CONTENT_HASH, manuscript_text: TEXT, series_id: null, series_order: null, intake_brief: null,
        }),
        execute: (async () => ({ ok: false, error_code: "validation_failed", diagnostics: ["bad"], cost: { total_cost_usd: 0.31 } })) as never,
      });
      assert.equal(r.ok, false);
      if (!r.ok) assert.equal(r.cost_usd, 0.31);
    } finally {
      if (previous === undefined) delete process.env.ANTHROPIC_API_KEY;
      else process.env.ANTHROPIC_API_KEY = previous;
    }
  });
});
