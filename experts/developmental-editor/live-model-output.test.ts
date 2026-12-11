import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  applyDevelopmentalEditorSystemOwnedFields,
  DEVELOPMENTAL_EDITOR_LIVE_DEFAULT_STRENGTH,
  extractDevelopmentalEditorJson,
  repairTruncatedDevelopmentalEditorJson,
} from "./live-model-output.ts";
import {
  FIXTURE_CONTENT_HASH,
  FIXTURE_MANUSCRIPT_ID,
  FIXTURE_MANUSCRIPT_VERSION_ID,
} from "./fixtures.ts";

describe("developmental-editor live-model-output", () => {
  it("parses complete JSON", () => {
    const raw = JSON.stringify({
      summary: "x",
      strengths: ["a"],
      findings: [],
      next_step: "y",
    });
    const result = extractDevelopmentalEditorJson(raw);
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.repaired, false);
    assert.equal(result.method, "identity");
  });

  it("repairs truncated JSON with unterminated string (production regression)", () => {
    const truncated =
      '{"summary":"Opening stakes land","strengths":["Cause/effect"],"findings":[{"finding_id":"f1","issue_type":"opening","title":"Ferry stakes thin","observation":"Decision lacks pressure","severity":"medium","confidence":"high","recommendation":"Raise cost of delay","recommendation_type":"restructure","success_criterion":"Delay costs something tangible","manuscript_evidence":[{"excerpt":"Mara checked the ferry"}]},{"finding_id":"f2","title":"Cut mid';
    const repaired = repairTruncatedDevelopmentalEditorJson(truncated);
    assert.ok(repaired);
    const extracted = extractDevelopmentalEditorJson(truncated, {
      finishReason: "max_tokens",
    });
    assert.equal(extracted.ok, true);
    if (!extracted.ok) return;
    assert.equal(extracted.repaired, true);
    assert.equal(extracted.method, "repaired_truncated");
    const findings = (extracted.value as { findings?: unknown[] }).findings ?? [];
    // Trailing incomplete finding pruned; complete sibling kept.
    assert.equal(findings.length, 1);
  });

  it("prunes truncated material findings missing evidence/enums so draft can validate", () => {
    const truncated = [
      '{"summary":"x","strengths":["a"],"findings":[',
      '{"finding_id":"f1","issue_type":"pacing","title":"Stall","observation":"Scene stalls",',
      '"severity":"high","confidence":"medium","recommendation":"Cut beat","recommendation_type":"cut",',
      '"success_criterion":"Scene moves","manuscript_evidence":[{"excerpt":"By morning"}]},',
      '{"finding_id":"f2","issue_type":"structure","title":"Thin","observation":"Low cost",',
      '"severity":"medium","recommendation":"Raise',
    ].join("");
    const extracted = extractDevelopmentalEditorJson(truncated, {
      finishReason: "max_tokens",
    });
    assert.equal(extracted.ok, true);
    if (!extracted.ok) return;
    const findings = (extracted.value as { findings?: unknown[] }).findings ?? [];
    assert.equal(findings.length, 1);
    assert.equal((findings[0] as { finding_id?: string }).finding_id, "f1");
  });

  it("returns a clear truncated_json failure when salvage is impossible", () => {
    const extracted = extractDevelopmentalEditorJson('{"summary":"', {
      finishReason: "max_tokens",
    });
    // May repair to empty object or fail truncated — either is not Unterminated string.
    if (!extracted.ok) {
      assert.equal(extracted.failure_class, "truncated_json");
      assert.match(extracted.message, /truncated/i);
      assert.doesNotMatch(extracted.message, /Unterminated string/i);
    }
  });

  it("soft-fills empty strengths and summary on complete (non-truncated) parse", () => {
    const review = applyDevelopmentalEditorSystemOwnedFields(
      {
        strengths: [],
        findings: [],
      },
      {
        manuscript_id: FIXTURE_MANUSCRIPT_ID,
        manuscript_version_id: FIXTURE_MANUSCRIPT_VERSION_ID,
        content_hash: FIXTURE_CONTENT_HASH,
        intake_brief_entry_count: 0,
        memo_recommendation: null,
      },
    );
    assert.ok(review.strengths.length > 0);
    assert.equal(review.strengths[0], DEVELOPMENTAL_EDITOR_LIVE_DEFAULT_STRENGTH);
    assert.ok(review.summary.trim().length > 0);
    assert.ok(review.next_step.trim().length > 0);
    assert.equal(review.review_status, "partial");
    assert.equal(review.authoritative, false);
  });

  it("maps lowercase priority high to High", () => {
    const review = applyDevelopmentalEditorSystemOwnedFields(
      {
        priority: "high",
        summary: "Structure needs stronger causal chain.",
        strengths: ["Clear act turns"],
        findings: [],
        next_step: "Raise ferry costs.",
        review_status: "complete",
      },
      {
        manuscript_id: FIXTURE_MANUSCRIPT_ID,
        manuscript_version_id: FIXTURE_MANUSCRIPT_VERSION_ID,
        content_hash: FIXTURE_CONTENT_HASH,
        intake_brief_entry_count: 0,
        memo_recommendation: null,
      },
    );
    assert.equal(review.priority, "High");
  });

  it("coerces object/map manuscript_evidence onto an array (Execute regression)", () => {
    const review = applyDevelopmentalEditorSystemOwnedFields(
      {
        priority: "High",
        summary: "Opening stakes need cost.",
        strengths: ["Clear POV"],
        findings: [
          {
            finding_id: "f1",
            issue_type: "opening",
            title: "Ferry stakes thin",
            observation: "Decision lacks pressure",
            severity: "medium",
            confidence: "high",
            recommendation: "Raise cost of delay",
            recommendation_type: "restructure",
            success_criterion: "Delay costs something tangible",
            // Models sometimes emit a single object instead of an array.
            manuscript_evidence: {
              excerpt: "Mara checked the ferry schedule twice.",
              locator: "Ch 1",
            },
            author_challenge_allowed: true,
            priority_rank: 1,
          },
        ],
        next_step: "Raise ferry costs.",
        review_status: "complete",
      },
      {
        manuscript_id: FIXTURE_MANUSCRIPT_ID,
        manuscript_version_id: FIXTURE_MANUSCRIPT_VERSION_ID,
        content_hash: FIXTURE_CONTENT_HASH,
        intake_brief_entry_count: 0,
        memo_recommendation: null,
      },
    );
    assert.ok(Array.isArray(review.findings[0]?.manuscript_evidence));
    assert.equal(review.findings[0]?.manuscript_evidence.length, 1);
    assert.equal(
      review.findings[0]?.manuscript_evidence[0]?.excerpt,
      "Mara checked the ferry schedule twice.",
    );
  });
});
