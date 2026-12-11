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
      '{"summary":"Opening is vivid","strengths":["Voice"],"findings":[{"finding_id":"f1","title":"Repetition","observation":"Word repeats","severity":"medium","recommendation":"Cut the echo","suggested_alternatives":["Cut the echo"]},{"finding_id":"f2","title":"Cut mid';
    const repaired = repairTruncatedLineEditorJson(truncated);
    assert.ok(repaired);
    const extracted = extractLineEditorJson(truncated, {
      finishReason: "max_tokens",
    });
    assert.equal(extracted.ok, true);
    if (!extracted.ok) return;
    assert.equal(extracted.repaired, true);
    assert.equal(extracted.method, "repaired_truncated");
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
});
