import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  extractMilitaryExpertJson,
  repairTruncatedMilitaryExpertJson,
} from "./live-model-output.ts";

describe("Military Expert live JSON extract / truncation repair", () => {
  it("parses complete identity JSON", () => {
    const raw = JSON.stringify({
      summary: "ok",
      strengths: ["a"],
      findings: [],
    });
    const result = extractMilitaryExpertJson(raw);
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.method, "identity");
    assert.equal(result.repaired, false);
  });

  it("repairs unterminated string truncation (production regression)", () => {
    // Mirrors production: Unterminated string in JSON mid-findings array.
    const truncated = [
      "{",
      '"summary":"Mixed operational credibility.",',
      '"strengths":["Command scenes"],',
      '"findings":[',
      "{",
      '"finding_id":"f1",',
      '"category":"command_and_organization",',
      '"title":"Rank issue",',
      '"observation":"A corporal appears to task a battalion without supervision",',
      '"realism_status":"confirmed_error",',
      '"manuscript_evidence":[{"excerpt":"Corporal Hale assigned platoons."}],',
      '"recommendation":"Assign tasking to a lieutenant.",',
      '"recommendation_type":"correct",',
      '"preservation_note":"Keep briefing tone.",',
      '"author_challenge_allowed":true,',
      '"confidence":"high",',
      '"severity":"major",',
      '"operational_impact":"Command credibility weakens.",',
      '"story_impact":"Reader trust dips.",',
      '"contrary_evidence":[],',
      '"uncertainty_note":"No contrary evidence was found in the supplied scope."',
      "},",
      "{",
      '"finding_id":"f2",',
      '"category":"operations_and_tactics",',
      '"title":"Truncated finding",',
      '"observation":"They slipped through the maintenance culvert without higher risk ackno',
    ].join("");

    assert.throws(() => JSON.parse(truncated));
    const repaired = repairTruncatedMilitaryExpertJson(truncated);
    assert.ok(repaired, "expected structural repair");
    assert.doesNotThrow(() => JSON.parse(repaired!));

    const extracted = extractMilitaryExpertJson(truncated, {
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
    const extracted = extractMilitaryExpertJson(truncated, {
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
    const extracted = extractMilitaryExpertJson(truncated);
    // May repair or fail truncated — either way must not surface raw SyntaxError alone.
    if (!extracted.ok) {
      assert.equal(extracted.failure_class, "truncated_json");
      assert.doesNotMatch(extracted.message, /^Unterminated string/);
    } else {
      assert.equal(extracted.repaired, true);
    }
  });
});
