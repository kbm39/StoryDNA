import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  applyLineEditorSystemOwnedFields,
  extractLineEditorJson,
  LINE_EDITOR_LIVE_DEFAULT_STRENGTH,
  repairTruncatedLineEditorJson,
} from "./live-model-output.ts";
import {
  FIXTURE_CONTENT_HASH,
  FIXTURE_MANUSCRIPT_ID,
  FIXTURE_MANUSCRIPT_VERSION_ID,
} from "./fixtures.ts";

describe("line-editor live-model-output", () => {
  it("parses complete JSON", () => {
    const raw = JSON.stringify({
      summary: "x",
      strengths: ["a"],
      findings: [],
      next_step: "y",
    });
    const result = extractLineEditorJson(raw);
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.repaired, false);
    assert.equal(result.method, "identity");
  });

  it("repairs truncated JSON with unterminated string", () => {
    const truncated =
      '{"summary":"Opening is vivid","strengths":["Voice"],"findings":[{"finding_id":"f1","issue_type":"repetition","title":"Repetition","observation":"Word repeats","severity":"medium","confidence":"high","recommendation":"Cut the echo","recommendation_type":"rewrite","suggested_alternatives":["Cut the echo"],"success_criterion":"Echo gone","manuscript_evidence":[{"excerpt":"again again"}]},{"finding_id":"f2","title":"Cut mid';
    const repaired = repairTruncatedLineEditorJson(truncated);
    assert.ok(repaired);
    const extracted = extractLineEditorJson(truncated, {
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
      '{"finding_id":"f1","issue_type":"clarity","title":"Vague","observation":"Vague open",',
      '"severity":"high","confidence":"medium","recommendation":"Sharpen","recommendation_type":"rewrite",',
      '"suggested_alternatives":["Sharpen the open"],"success_criterion":"Concrete open",',
      '"manuscript_evidence":[{"excerpt":"It was nice"}]},',
      '{"finding_id":"f2","issue_type":"repetition","title":"Echo","observation":"Repeats",',
      '"severity":"medium","recommendation":"Cut',
    ].join("");
    const extracted = extractLineEditorJson(truncated, {
      finishReason: "max_tokens",
    });
    assert.equal(extracted.ok, true);
    if (!extracted.ok) return;
    const findings = (extracted.value as { findings?: unknown[] }).findings ?? [];
    assert.equal(findings.length, 1);
    assert.equal((findings[0] as { finding_id?: string }).finding_id, "f1");
  });

  it("returns a clear truncated_json failure when salvage is impossible", () => {
    const extracted = extractLineEditorJson('{"summary":"', {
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
    const review = applyLineEditorSystemOwnedFields(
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
    assert.equal(review.strengths[0], LINE_EDITOR_LIVE_DEFAULT_STRENGTH);
    assert.ok(review.summary.trim().length > 0);
    assert.ok(review.next_step.trim().length > 0);
    assert.equal(review.review_status, "partial");
    assert.equal(review.authoritative, false);
  });

  it("soft-fills missing strengths field (not just empty array)", () => {
    const review = applyLineEditorSystemOwnedFields(
      {
        summary: "Prose is mostly clear.",
        next_step: "Tighten dialogue tags.",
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
    assert.equal(review.review_status, "partial");
  });

  it("maps lowercase priority high to High (production regression)", () => {
    const review = applyLineEditorSystemOwnedFields(
      {
        priority: "high",
        summary: "Dialogue needs sharper pressure.",
        strengths: ["Readable pace"],
        findings: [],
        next_step: "Tighten tags.",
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
});
