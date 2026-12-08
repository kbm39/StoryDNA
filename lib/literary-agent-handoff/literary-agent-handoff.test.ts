import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  LITERARY_AGENT_HANDOFF_VERSION,
  classifyMemoHeading,
  routeIssueTarget,
  routeLiteraryAgentIssuesToEditors,
  splitMemoSections,
  targetForIssueArea,
} from "./index.ts";

const SAMPLE_MEMO = `## Decision

**REVISE & RESUBMIT**

## Commercial Assessment

Market is crowded; positioning needs a sharper hook.

## Story Assessment

1. The middle act loses causal pressure after the ferry crossing and stalls for three chapters.
2. The climax resolves the plot but not the protagonist's stated want.

## Dialogue & Voice Assessment

1. Supporting cast voices collapse into interchangeable quips in interrogation scenes.
2. Narration repeats emotional labels instead of dramatizing them.

## Suggested Cuts

1. Trim the warehouse stakeout by half; it restates information the reader already has.
2. Cut the redundant airport layover that delays the handoff without new stakes.

## Top 5 Revision Priorities

1. Rebuild middle causality so each chapter forces a worse choice.
2. Differentiate dialogue rhythms for secondary characters.
3. Tighten interrogation scenes for voice consistency.
`;

describe("literary-agent-handoff", () => {
  it("pins handoff version", () => {
    assert.equal(LITERARY_AGENT_HANDOFF_VERSION, "literary_agent_memo_handoff@v1");
  });

  it("maps issue areas to developmental, line, and literary agent", () => {
    assert.equal(targetForIssueArea("structure")?.target, "developmental_editor");
    assert.equal(targetForIssueArea("opening")?.target, "developmental_editor");
    assert.equal(targetForIssueArea("pacing")?.target, "developmental_editor");
    assert.equal(targetForIssueArea("dialogue")?.target, "line_editor");
    assert.equal(targetForIssueArea("prose")?.target, "line_editor");
    assert.equal(targetForIssueArea("commercial")?.target, "literary_agent");
    assert.equal(targetForIssueArea("other"), null);
  });

  it("routes structured issues with linked candidates", () => {
    const plan = routeLiteraryAgentIssuesToEditors({
      memoContent: SAMPLE_MEMO,
      issues: [
        {
          id: "iss-structure",
          text: "Middle act loses causal pressure after the ferry.",
          area: "structure",
          severity: "high",
          source_section: "Story Assessment",
          success_criterion: "Each middle chapter forces a worse choice.",
        },
        {
          id: "iss-dialogue",
          text: "Supporting cast voices are interchangeable.",
          area: "dialogue",
          severity: "medium",
          source_section: "Dialogue & Voice Assessment",
          success_criterion: "Secondary speakers are identifiable without tags.",
        },
        {
          id: "iss-market",
          text: "Positioning needs a sharper hook.",
          area: "commercial",
          severity: "medium",
          source_section: "Commercial Assessment",
        },
        {
          id: "iss-mystery",
          text: "Something odd with no area.",
          area: "other",
          severity: "low",
          source_section: null,
        },
      ],
      candidates: [
        {
          id: "cand-1",
          issue_id: "iss-structure",
          type: "rewrite",
          original: "She waited three days for a call that never came.",
          revised: "By day three, waiting itself became the choice she could no longer afford.",
          locator: "CHAPTER TWELVE",
          reason: "Restore causal pressure.",
        },
        {
          id: "cand-2",
          issue_id: "iss-dialogue",
          type: "dialogue",
          original: '"We need answers," said everyone.',
          revised: '"We need answers," Mara said. "Or we walk."',
          locator: "CHAPTER EIGHT",
          reason: "Separate speaker rhythm.",
        },
      ],
    });

    assert.equal(plan.memo_recommendation, "REVISE & RESUBMIT");
    assert.equal(plan.summary.developmental_count, 1);
    assert.equal(plan.summary.line_count, 1);
    assert.equal(plan.summary.retained_count, 1);
    assert.equal(plan.summary.unrouted_count, 1);
    assert.equal(plan.developmental.execution_status, "queued_for_coming_soon_expert");
    assert.equal(plan.line.execution_status, "queued_for_coming_soon_expert");
    assert.equal(plan.developmental.items[0]?.candidates.length, 1);
    assert.equal(plan.line.items[0]?.candidates[0]?.id, "cand-2");
    assert.equal(plan.retained_by_literary_agent.items[0]?.issue_id, "iss-market");
    assert.equal(plan.unrouted[0]?.issue_id, "iss-mystery");
    assert.ok(plan.developmental.memo_section_excerpts.length > 0);
    assert.ok(plan.line.memo_section_excerpts.length > 0);
  });

  it("falls back to source_section when area is other", () => {
    const routed = routeIssueTarget({
      id: "iss-1",
      text: "Cut the warehouse stakeout.",
      area: "other",
      severity: "low",
      source_section: "Suggested Cuts",
    });
    assert.equal(routed.target, "line_editor");
    assert.equal(routed.basis, "source_section");
  });

  it("falls back to memo sections when no structured issues exist", () => {
    const plan = routeLiteraryAgentIssuesToEditors({
      issues: [],
      memoContent: SAMPLE_MEMO,
    });
    assert.equal(plan.memo_recommendation, "REVISE & RESUBMIT");
    assert.ok(plan.developmental.item_count >= 2);
    assert.ok(plan.line.item_count >= 2);
    assert.equal(plan.summary.total_issues, 0);
    assert.ok(
      plan.developmental.items.every((item) => item.routing_basis === "memo_section"),
    );
    assert.ok(plan.line.items.every((item) => item.routing_basis === "memo_section"));
  });

  it("classifies memo headings for routing", () => {
    assert.equal(classifyMemoHeading("Story Assessment"), "developmental_editor");
    assert.equal(classifyMemoHeading("Top 5 Revision Priorities"), "developmental_editor");
    assert.equal(classifyMemoHeading("Dialogue & Voice Assessment"), "line_editor");
    assert.equal(classifyMemoHeading("Suggested Cuts"), "line_editor");
    assert.equal(classifyMemoHeading("Commercial Assessment"), "literary_agent");
    assert.equal(classifyMemoHeading("Strengths"), null);
  });

  it("splits memo into heading sections", () => {
    const sections = splitMemoSections(SAMPLE_MEMO);
    assert.ok(sections.some((s) => s.heading === "Story Assessment"));
    assert.ok(sections.some((s) => s.heading === "Suggested Cuts"));
    const story = sections.find((s) => s.heading === "Story Assessment");
    assert.ok((story?.items.length ?? 0) >= 2);
  });
});
