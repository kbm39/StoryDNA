import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  applyLibrarianSystemOwnedFields,
  extractLibrarianJson,
  repairTruncatedLibrarianJson,
} from "./live-model-output.ts";

describe("Librarian live JSON extract / truncation repair", () => {
  it("parses complete identity JSON", () => {
    const raw = JSON.stringify({
      summary: "ok",
      strengths: ["a"],
      findings: [],
    });
    const result = extractLibrarianJson(raw);
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.method, "identity");
    assert.equal(result.repaired, false);
  });

  it("repairs unterminated string truncation (production regression)", () => {
    // Mirrors production: Unterminated string in JSON mid-findings array.
    const truncated = [
      "{",
      '"summary":"Mixed research accuracy.",',
      '"strengths":["Command scenes"],',
      '"findings":[',
      "{",
      '"finding_id":"f1",',
      '"category":"factual_accuracy",',
      '"title":"Rank issue",',
      '"observation":"A corporal appears to task a battalion without supervision",',
      '"accuracy_status":"confirmed_error",',
      '"manuscript_evidence":[{"excerpt":"Corporal Hale assigned platoons."}],',
      '"recommendation":"Assign tasking to a lieutenant.",',
      '"recommendation_type":"correct",',
      '"preservation_note":"Keep briefing tone.",',
      '"author_challenge_allowed":true,',
      '"confidence":"high",',
      '"severity":"major",',
      '"research_impact":"Period credibility weakens.",',
      '"story_impact":"Reader trust dips.",',
      '"contrary_evidence":[],',
      '"uncertainty_note":"No contrary evidence was found in the supplied scope."',
      "},",
      "{",
      '"finding_id":"f2",',
      '"category":"historical_context",',
      '"title":"Truncated finding",',
      '"observation":"They slipped through the maintenance culvert without higher risk ackno',
    ].join("");

    assert.throws(() => JSON.parse(truncated));
    const repaired = repairTruncatedLibrarianJson(truncated);
    assert.ok(repaired, "expected structural repair");
    assert.doesNotThrow(() => JSON.parse(repaired!));

    const extracted = extractLibrarianJson(truncated, {
      finishReason: "max_tokens",
    });
    assert.equal(extracted.ok, true);
    if (!extracted.ok) return;
    assert.equal(extracted.method, "repaired_truncated");
    assert.equal(extracted.repaired, true);
    const findings = (extracted.value as { findings: unknown[] }).findings;
    // Incomplete trailing finding pruned; complete f1 kept.
    assert.equal(findings.length, 1);
    assert.equal((findings[0] as { finding_id: string }).finding_id, "f1");
  });

  it("classifies unsalvageable truncation without leaking raw SyntaxError", () => {
    // Incomplete literal — structural closers cannot yield valid JSON.
    const truncated = '{"summary":tru';
    const extracted = extractLibrarianJson(truncated, {
      finishReason: "max_tokens",
    });
    assert.equal(extracted.ok, false);
    if (extracted.ok) return;
    assert.equal(extracted.failure_class, "truncated_json");
    assert.match(extracted.message, /truncated/i);
    assert.doesNotMatch(extracted.message, /Unterminated string/i);
  });

  it("detects Unterminated string even without finishReason", () => {
    const truncated =
      '{"summary":"x","strengths":["a"],"findings":[{"finding_id":"f1","observation":"cut';
    const extracted = extractLibrarianJson(truncated);
    // May repair or fail truncated — either way must not surface raw SyntaxError alone.
    if (!extracted.ok) {
      assert.equal(extracted.failure_class, "truncated_json");
      assert.doesNotMatch(extracted.message, /^Unterminated string/);
    } else {
      assert.equal(extracted.repaired, true);
    }
  });

  it("drops findings truncated after accuracy_status so complete siblings survive", () => {
    const truncated = [
      "{",
      '"summary":"Mixed.",',
      '"strengths":["Command"],',
      '"findings":[',
      "{",
      '"finding_id":"complete-1",',
      '"category":"factual_accuracy",',
      '"title":"Complete",',
      '"observation":"Plausible command chain.",',
      '"manuscript_evidence":[{"excerpt":"The XO nodded."}],',
      '"confidence":"medium",',
      '"severity":"informational",',
      '"accuracy_status":"accurate",',
      '"research_impact":"Supports credibility.",',
      '"story_impact":"None.",',
      '"recommendation":"No change.",',
      '"recommendation_type":"preserve",',
      '"preservation_note":"Keep tone.",',
      '"author_challenge_allowed":true',
      "},",
      "{",
      '"finding_id":"cut-2",',
      '"category":"historical_context",',
      '"title":"Incomplete",',
      '"observation":"Canal bypass looks unusual.",',
      '"accuracy_status":"probable_concern",',
      '"confidence":"med',
    ].join("");

    const extracted = extractLibrarianJson(truncated, {
      finishReason: "max_tokens",
    });
    assert.equal(extracted.ok, true);
    if (!extracted.ok) return;
    const findings = (extracted.value as { findings: Array<{ finding_id: string }> })
      .findings;
    assert.deepEqual(
      findings.map((finding) => finding.finding_id),
      ["complete-1"],
    );
  });

  it("coerces partial overall_accuracy_assessment arrays after truncation", () => {
    const review = applyLibrarianSystemOwnedFields(
      {
        summary: "Partial",
        strengths: ["a"],
        findings: [],
        overall_accuracy_assessment: {
          conclusion: "Cut mid object",
          confidence: "medium",
          // primary_* arrays missing — must not throw in normalize .map
        },
        next_step: "Retry",
      },
      {
        manuscript_id: "ms",
        manuscript_version_id: "mv",
        content_hash: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        repaired_truncated: true,
      },
    );
    assert.ok(Array.isArray(review.overall_accuracy_assessment.primary_strengths));
    assert.ok(Array.isArray(review.overall_accuracy_assessment.primary_concerns));
    assert.ok(Array.isArray(review.overall_accuracy_assessment.preservation_priorities));
    assert.equal(review.review_status, "partial");
  });

  it("soft-fills empty strengths and overall_accuracy on complete (non-truncated) parse", () => {
    const review = applyLibrarianSystemOwnedFields(
      {
        summary: "Mixed research accuracy with concerns.",
        strengths: [],
        findings: [],
        overall_accuracy_assessment: {
          confidence: "medium",
          // conclusion + primary_* omitted — must not hard-fail live validate
        },
        next_step: "Revise rank references.",
      },
      {
        manuscript_id: "ms",
        manuscript_version_id: "mv",
        content_hash: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        repaired_truncated: false,
      },
    );
    assert.ok(review.strengths.length > 0);
    assert.match(review.strengths[0]!, /Research depiction/i);
    assert.ok(review.overall_accuracy_assessment.conclusion.trim());
    assert.ok(Array.isArray(review.overall_accuracy_assessment.primary_strengths));
    assert.ok(review.overall_accuracy_assessment.primary_strengths.length > 0);
    assert.equal(review.review_status, "partial");
  });

  it("soft-fills missing strengths field (not just empty array)", () => {
    const review = applyLibrarianSystemOwnedFields(
      {
        summary: "Credible geography anchors with one concern.",
        findings: [],
        overall_accuracy_assessment: {
          conclusion: "Mixed research accuracy.",
          confidence: "medium",
          primary_strengths: ["Geography"],
          primary_concerns: ["Timing"],
          preservation_priorities: [],
        },
        next_step: "Confirm extraction timeline.",
      },
      {
        manuscript_id: "ms",
        manuscript_version_id: "mv",
        content_hash: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      },
    );
    assert.ok(review.strengths.length > 0);
  });

  it("soft-fills missing/undefined finding accuracy_status instead of hard-failing", () => {
    const review = applyLibrarianSystemOwnedFields(
      {
        summary: "Credible setting detail with residual research concerns uncertain in places.",
        strengths: ["Place names"],
        findings: [
          {
            finding_id: "f1",
            category: "factual_accuracy",
            title: "Unsourced absolute claim",
            observation: "Narrator asserts a unique historical first.",
            // accuracy_status omitted — previously validated as unsupported "undefined"
            confidence: "medium",
            severity: "moderate",
            research_impact: "Reader trust dips.",
            story_impact: "Slight credibility dip.",
            recommendation: "Soften absolute wording.",
            recommendation_type: "clarify",
            preservation_note: "Keep the research montage.",
            manuscript_evidence: [{ excerpt: "No city had ever tried this.", locator: "Ch 2" }],
            author_challenge_allowed: true,
          },
          {
            finding_id: "f2",
            category: "geography_and_setting",
            title: "Literal undefined status",
            observation: "Model emitted the string undefined.",
            accuracy_status: "undefined",
            confidence: "low",
            severity: "minor",
            research_impact: "Unclear.",
            story_impact: "Unclear.",
            recommendation: "Verify place anchors.",
            recommendation_type: "verify",
            preservation_note: "Keep atmosphere.",
            manuscript_evidence: [{ excerpt: "They reached the capital pier.", locator: "Ch 4" }],
            author_challenge_allowed: true,
          },
        ],
        overall_accuracy_assessment: {
          conclusion: "Mixed research accuracy with concerns.",
          confidence: "medium",
          primary_strengths: ["Geography"],
          primary_concerns: ["Unsupported claims"],
          preservation_priorities: [],
        },
        next_step: "Verify absolute claims.",
      },
      {
        manuscript_id: "ms",
        manuscript_version_id: "mv",
        content_hash: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      },
    );
    assert.equal(review.findings.length, 2);
    assert.equal(review.findings[0]!.accuracy_status, "insufficient_evidence");
    assert.equal(review.findings[1]!.accuracy_status, "insufficient_evidence");
    assert.equal(review.review_status, "partial");
    assert.notEqual(review.findings[0]!.accuracy_status as string, "undefined");
  });
});
