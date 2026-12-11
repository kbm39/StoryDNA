/**
 * Deterministic Literary Agent handoff → Developmental Editor brief intake.
 * No provider calls. Authors run live reviews via Expert Team Execute Developmental Editor.
 */

import type { ExpertHandoffPayload, LiteraryAgentHandoffPlan } from "@/lib/literary-agent-handoff";
import {
  DEVELOPMENTAL_EDITOR_KEY,
  DEVELOPMENTAL_EDITOR_VERSION,
  DEVELOPMENTAL_ISSUE_TYPES,
  type DevelopmentalBrief,
  type DevelopmentalBriefEntry,
  type DevelopmentalIssueType,
} from "./contracts.ts";

const SEVERITY_RANK: Record<string, number> = {
  high: 0,
  medium: 1,
  low: 2,
};

function mapIssueType(area: string | null): DevelopmentalIssueType | "other" {
  const key = (area ?? "").trim().toLowerCase().replace(/\s+/g, "_");
  if ((DEVELOPMENTAL_ISSUE_TYPES as readonly string[]).includes(key)) {
    return key as DevelopmentalIssueType;
  }
  if (key === "plot") return "structure";
  return "other";
}

function compareEntries(a: DevelopmentalBriefEntry, b: DevelopmentalBriefEntry): number {
  const severityDelta =
    (SEVERITY_RANK[a.severity ?? ""] ?? 9) - (SEVERITY_RANK[b.severity ?? ""] ?? 9);
  if (severityDelta !== 0) return severityDelta;
  return a.issue_id.localeCompare(b.issue_id);
}

export function buildDevelopmentalBriefFromHandoff(
  payload: ExpertHandoffPayload,
  args?: { memoRecommendation?: string | null },
): DevelopmentalBrief {
  if (payload.expert_key !== "developmental_editor") {
    throw new Error(
      `Expected developmental_editor handoff payload, received ${payload.expert_key}`,
    );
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
    expert_key: DEVELOPMENTAL_EDITOR_KEY,
    expert_version: DEVELOPMENTAL_EDITOR_VERSION,
    brief_version: "developmental_brief@v1",
    status: "ready_for_execute_expert",
    memo_recommendation: args?.memoRecommendation ?? null,
    entry_count: entries.length,
    entries,
    memo_section_excerpts: [...payload.memo_section_excerpts],
    next_best_action:
      "Developmental Editor is available. Select it on Expert Team and use Execute Developmental Editor (hard-capped, non-authoritative). Run Literary Agent does not start it.",
  };
}

export function buildDevelopmentalBriefFromHandoffPlan(
  plan: LiteraryAgentHandoffPlan,
): DevelopmentalBrief {
  return buildDevelopmentalBriefFromHandoff(plan.developmental, {
    memoRecommendation: plan.memo_recommendation,
  });
}
