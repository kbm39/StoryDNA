import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildValidLibrarianReview } from "./fixtures.ts";
import {
  repairLibrarianReview,
  softFillLibrarianFinding,
  softFillLibrarianFindings,
} from "./repair.ts";
import { librarianRuntimeDefinition } from "./runtime-definition.ts";
import { publishLibrarianReviewDraft } from "./publish-draft.ts";

describe("Librarian finding enum soft-fill", () => {
  it("coerces missing accuracy_status to insufficient_evidence", () => {
    const result = softFillLibrarianFinding(
      {
        finding_id: "f1",
        category: "factual_accuracy",
        title: "Claim",
        observation: "Something happened.",
        confidence: "medium",
        severity: "moderate",
        research_impact: "Impact",
        story_impact: "Impact",
        recommendation: "Verify",
        recommendation_type: "verify",
        preservation_note: "Preserve",
        manuscript_evidence: [],
      },
      0,
    );
    assert.ok(result.finding);
    assert.equal(result.softFilled, true);
    assert.equal(result.finding!.accuracy_status, "insufficient_evidence");
  });

  it("coerces literal string undefined / null enum junk", () => {
    const filled = softFillLibrarianFindings([
      {
        finding_id: "f1",
        category: "undefined",
        title: "Claim",
        observation: "Observation",
        accuracy_status: "undefined",
        confidence: "null",
        severity: "None",
        research_impact: "Impact",
        story_impact: "Impact",
        recommendation: "Verify",
        recommendation_type: "undefined",
        preservation_note: "Preserve",
        manuscript_evidence: [],
        author_challenge_allowed: true,
      },
    ]);
    assert.equal(filled.softFilled, true);
    assert.equal(filled.findings[0]!.accuracy_status, "insufficient_evidence");
    assert.equal(filled.findings[0]!.category, "research_gaps_and_verification");
    assert.equal(filled.findings[0]!.confidence, "medium");
    assert.equal(filled.findings[0]!.severity, "informational");
    assert.equal(filled.findings[0]!.recommendation_type, "verify");
  });

  it("repair + publish accepts reviews that previously failed with unsupported undefined", () => {
    const definitionHash =
      librarianRuntimeDefinition().runtime_versions.definition_hash;
    const review = buildValidLibrarianReview({
      definition_hash: definitionHash,
      summary:
        "Strengths include stable geography, but terminology concerns remain uncertain in places.",
      findings: [
        {
          ...buildValidLibrarianReview().findings[0]!,
          accuracy_status: undefined as never,
        },
      ],
    });

    const repaired = repairLibrarianReview(review, {
      expectedDefinitionHash: definitionHash,
    });
    assert.notEqual(repaired.decision, "reject_output");
    assert.equal(repaired.review.findings[0]!.accuracy_status, "insufficient_evidence");
    assert.ok(repaired.repairs_applied.includes("soft_filled_finding_enums"));

    const published = publishLibrarianReviewDraft(review, {
      expectedDefinitionHash: definitionHash,
    });
    assert.equal(published.ok, true);
  });
});
