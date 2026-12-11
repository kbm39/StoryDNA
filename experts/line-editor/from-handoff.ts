/**
 * Deterministic Literary Agent handoff → Line Editor brief intake.
 * No provider calls. Authors run live reviews via Expert Team Execute Line Editor.
 */

import type { ExpertHandoffPayload, LiteraryAgentHandoffPlan } from "@/lib/literary-agent-handoff";
import {
  LINE_EDITOR_KEY,
  LINE_EDITOR_VERSION,
  LINE_ISSUE_TYPES,
  type LineBrief,
  type LineBriefEntry,
  type LineIssueType,
} from "./contracts.ts";

const SEVERITY_RANK: Record<string, number> = {
  high: 0,
  medium: 1,
  low: 2,
};

function mapIssueType(area: string | null): LineIssueType | "other" {
  const key = (area ?? "").trim().toLowerCase().replace(/\s+/g, "_");
  if ((LINE_ISSUE_TYPES as readonly string[]).includes(key)) {
    return key as LineIssueType;
  }
  if (key === "cuts" || key === "suggested_cuts" || key === "cut") return "word_economy";
  if (key === "sentence" || key === "sentences") return "rhythm";
  if (key === "show_vs_tell" || key === "show_v_tell") return "show_versus_tell";
  if (key === "clarity_and_flow" || key === "flow") return "clarity";
  return "other";
}

function compareEntries(a: LineBriefEntry, b: LineBriefEntry): number {
  const severityDelta =
    (SEVERITY_RANK[a.severity ?? ""] ?? 9) - (SEVERITY_RANK[b.severity ?? ""] ?? 9);
  if (severityDelta !== 0) return severityDelta;
  return a.issue_id.localeCompare(b.issue_id);
}

export function buildLineBriefFromHandoff(
  payload: ExpertHandoffPayload,
  args?: { memoRecommendation?: string | null },
): LineBrief {
  if (payload.expert_key !== "line_editor") {
    throw new Error(`Expected line_editor handoff payload, received ${payload.expert_key}`);
  }

  const entries = payload.items
    .map((item) => ({
      issue_id: item.issue_id,
      text: item.text,
      area: item.area,
      severity: item.severity,
      source_section: item.source_section,
      success_criterion: item.success_criterion,
      issue_type: mapIssueType(item.area),
      priority_rank: 0,
      linked_candidate_count: item.candidates.length,
      routing_reason: item.routing_reason,
    }))
    .sort(compareEntries)
    .map((entry, index) => ({ ...entry, priority_rank: index + 1 }));

  return {
    expert_key: LINE_EDITOR_KEY,
    expert_version: LINE_EDITOR_VERSION,
    brief_version: "line_brief@v1",
    status: "ready_for_execute_expert",
    memo_recommendation: args?.memoRecommendation ?? null,
    entry_count: entries.length,
    entries,
    memo_section_excerpts: [...payload.memo_section_excerpts],
    next_best_action:
      "Line Editor is available. Select it on Expert Team and use Execute Line Editor (ReviewScope required, hard-capped, non-authoritative). Run Literary Agent does not start it.",
  };
}

export function buildLineBriefFromHandoffPlan(plan: LiteraryAgentHandoffPlan): LineBrief {
  return buildLineBriefFromHandoff(plan.line, {
    memoRecommendation: plan.memo_recommendation,
  });
}
