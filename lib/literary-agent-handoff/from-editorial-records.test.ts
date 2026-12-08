import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { EditorialIssue, RevisionCandidate } from "@/lib/types.ts";
import { buildLiteraryAgentHandoffPlanFromRecords } from "./from-editorial-records.ts";

function issue(partial: Partial<EditorialIssue> & Pick<EditorialIssue, "id" | "text">): EditorialIssue {
  return {
    manuscript_id: "ms-1",
    review_id: "rev-1",
    area: null,
    severity: null,
    source_section: null,
    success_criterion: null,
    owning_reviewer: "literary_agent",
    resolution_status: "open",
    verified_at: null,
    verification_note: null,
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
    ...partial,
  };
}

function candidate(
  partial: Partial<RevisionCandidate> & Pick<RevisionCandidate, "id" | "issue_id" | "original">,
): RevisionCandidate {
  return {
    manuscript_id: "ms-1",
    phase_id: null,
    type: "rewrite",
    revised: "",
    locator: null,
    word_savings: null,
    reason: null,
    confidence: null,
    confidence_reason: null,
    difficulty: null,
    story_risk: null,
    voice_risk: null,
    commercial_impact: null,
    reader_impact: null,
    grade_delta: null,
    consequence_if_unchanged: null,
    dependencies: null,
    impacts: null,
    export_mode: "track_change",
    verified: true,
    status: "proposed",
    created_at: "2026-01-01T00:00:00.000Z",
    ...partial,
  };
}

describe("buildLiteraryAgentHandoffPlanFromRecords", () => {
  it("routes persisted Call C rows into Dev/Line buckets", () => {
    const plan = buildLiteraryAgentHandoffPlanFromRecords({
      memoContent: "## Decision\n\n**REVISE & RESUBMIT**\n",
      issues: [
        issue({
          id: "i1",
          text: "Middle loses pressure.",
          area: "structure",
          severity: "high",
          source_section: "Story Assessment",
        }),
        issue({
          id: "i2",
          text: "Dialogue flattens.",
          area: "dialogue",
          severity: "medium",
          source_section: "Dialogue & Voice Assessment",
        }),
        issue({
          id: "i3",
          text: "Market hook is soft.",
          area: "commercial",
          severity: "medium",
          source_section: "Commercial Assessment",
        }),
      ],
      candidates: [
        candidate({
          id: "c1",
          issue_id: "i1",
          original: "She waited.",
          revised: "Waiting cost her the ferry.",
          reason: "Restore causality.",
        }),
      ],
    });

    assert.equal(plan.memo_recommendation, "REVISE & RESUBMIT");
    assert.equal(plan.developmental.item_count, 1);
    assert.equal(plan.line.item_count, 1);
    assert.equal(plan.retained_by_literary_agent.item_count, 1);
    assert.equal(plan.developmental.items[0]?.candidates[0]?.id, "c1");
    assert.equal(plan.developmental.execution_status, "queued_for_coming_soon_expert");
    assert.equal(plan.line.execution_status, "queued_for_coming_soon_expert");
  });
});
