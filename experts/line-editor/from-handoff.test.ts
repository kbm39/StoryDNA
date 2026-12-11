import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { routeLiteraryAgentIssuesToEditors } from "@/lib/literary-agent-handoff";
import { buildLineBriefFromHandoff, buildLineBriefFromHandoffPlan } from "./from-handoff.ts";
import { LINE_EDITOR_KEY, LINE_EDITOR_VERSION } from "./contracts.ts";

describe("line editor handoff intake", () => {
  it("builds a prioritized Execute-ready brief from Line handoff items", () => {
    const plan = routeLiteraryAgentIssuesToEditors({
      memoContent:
        "## Decision\n\n**REVISE & RESUBMIT**\n\n## Dialogue & Voice Assessment\n\n1. Dialogue flattens under pressure and loses character distinction.\n",
      issues: [
        {
          id: "i-low",
          text: "A few filter words dull momentum.",
          area: "prose",
          severity: "low",
          source_section: "Suggested Cuts",
        },
        {
          id: "i-high",
          text: "Dialogue flattens under pressure.",
          area: "dialogue",
          severity: "high",
          source_section: "Dialogue & Voice Assessment",
          success_criterion: "Each speaker keeps a distinct register in conflict.",
        },
        {
          id: "i-dev",
          text: "Middle loses causal pressure.",
          area: "structure",
          severity: "medium",
          source_section: "Story Assessment",
        },
      ],
      candidates: [
        {
          id: "c1",
          issue_id: "i-high",
          type: "rewrite",
          original: '"Fine," she said.',
          revised: '"Then stop asking," she snapped.',
          locator: "CHAPTER FOUR",
          reason: "Restore character-specific pressure.",
        },
      ],
    });

    const brief = buildLineBriefFromHandoffPlan(plan);
    assert.equal(brief.expert_key, LINE_EDITOR_KEY);
    assert.equal(brief.expert_version, LINE_EDITOR_VERSION);
    assert.equal(brief.status, "ready_for_execute_expert");
    assert.equal(brief.memo_recommendation, "REVISE & RESUBMIT");
    assert.equal(brief.entry_count, 2);
    assert.equal(brief.entries[0]?.issue_id, "i-high");
    assert.equal(brief.entries[0]?.priority_rank, 1);
    assert.equal(brief.entries[0]?.linked_candidate_count, 1);
    assert.equal(brief.entries[0]?.issue_type, "dialogue");
    assert.equal(brief.entries[1]?.issue_id, "i-low");
    assert.equal(brief.entries[1]?.issue_type, "prose");
    assert.ok(brief.next_best_action.includes("Execute Line Editor"));
    assert.doesNotMatch(brief.next_best_action, /Coming Soon/i);
  });

  it("rejects non-line handoff payloads", () => {
    const plan = routeLiteraryAgentIssuesToEditors({
      issues: [
        {
          id: "i1",
          text: "Middle loses causal pressure.",
          area: "structure",
          severity: "medium",
          source_section: "Story Assessment",
        },
      ],
    });
    assert.throws(
      () => buildLineBriefFromHandoff(plan.developmental),
      /Expected line_editor/,
    );
  });
});
