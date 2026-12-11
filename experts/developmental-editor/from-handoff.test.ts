import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { routeLiteraryAgentIssuesToEditors } from "@/lib/literary-agent-handoff";
import {
  buildDevelopmentalBriefFromHandoff,
  buildDevelopmentalBriefFromHandoffPlan,
} from "./from-handoff.ts";
import { DEVELOPMENTAL_EDITOR_KEY, DEVELOPMENTAL_EDITOR_VERSION } from "./contracts.ts";

describe("developmental editor handoff intake", () => {
  it("builds a prioritized Execute-ready brief from Dev handoff items", () => {
    const plan = routeLiteraryAgentIssuesToEditors({
      memoContent: "## Decision\n\n**REVISE & RESUBMIT**\n\n## Story Assessment\n\n1. Middle loses causal pressure after the ferry and stalls.\n",
      issues: [
        {
          id: "i-low",
          text: "Opening orientation is slightly soft.",
          area: "opening",
          severity: "low",
          source_section: "Opening Assessment",
        },
        {
          id: "i-high",
          text: "Middle loses causal pressure.",
          area: "structure",
          severity: "high",
          source_section: "Story Assessment",
          success_criterion: "Each middle chapter forces a worse choice.",
        },
        {
          id: "i-line",
          text: "Dialogue flattens.",
          area: "dialogue",
          severity: "medium",
          source_section: "Dialogue & Voice Assessment",
        },
      ],
      candidates: [
        {
          id: "c1",
          issue_id: "i-high",
          type: "rewrite",
          original: "She waited.",
          revised: "Waiting cost her the ferry.",
          locator: "CHAPTER TWELVE",
          reason: "Restore causality.",
        },
      ],
    });

    const brief = buildDevelopmentalBriefFromHandoffPlan(plan);
    assert.equal(brief.expert_key, DEVELOPMENTAL_EDITOR_KEY);
    assert.equal(brief.expert_version, DEVELOPMENTAL_EDITOR_VERSION);
    assert.equal(brief.status, "ready_for_execute_expert");
    assert.equal(brief.memo_recommendation, "REVISE & RESUBMIT");
    assert.equal(brief.entry_count, 2);
    assert.equal(brief.entries[0]?.issue_id, "i-high");
    assert.equal(brief.entries[0]?.priority_rank, 1);
    assert.equal(brief.entries[0]?.linked_candidate_count, 1);
    assert.equal(brief.entries[0]?.issue_type, "structure");
    assert.equal(brief.entries[1]?.issue_id, "i-low");
    assert.ok(brief.next_best_action.includes("Execute Developmental Editor"));
    assert.doesNotMatch(brief.next_best_action, /Coming Soon/i);
  });

  it("rejects non-developmental handoff payloads", () => {
    const plan = routeLiteraryAgentIssuesToEditors({
      issues: [
        {
          id: "i1",
          text: "Prose repeats labels.",
          area: "prose",
          severity: "medium",
          source_section: "Suggested Cuts",
        },
      ],
    });
    assert.throws(
      () => buildDevelopmentalBriefFromHandoff(plan.line),
      /Expected developmental_editor/,
    );
  });
});
