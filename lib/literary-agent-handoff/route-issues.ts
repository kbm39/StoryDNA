/**
 * Deterministic Literary Agent issue → Developmental / Line handoff router.
 * No provider calls. No expert execution. No catalog availability flip.
 */

import { extractMemoRecommendation } from "@/lib/contrary-evidence/recommendation-consistency.ts";
import {
  classifyMemoHeading,
  excerptMemoSectionsForTarget,
  parseListItems,
  splitMemoSections,
} from "./parse-memo-sections.ts";
import {
  LITERARY_AGENT_HANDOFF_VERSION,
  type ExpertHandoffPayload,
  type HandoffCandidateInput,
  type HandoffCandidateSummary,
  type HandoffIssueInput,
  type HandoffTarget,
  type LiteraryAgentHandoffPlan,
  type RetainedByLiteraryAgentPayload,
  type RoutedHandoffItem,
} from "./types.ts";

const DEVELOPMENTAL_AREAS = new Set([
  "structure",
  "opening",
  "middle",
  "ending",
  "character",
  "pacing",
]);

const LINE_AREAS = new Set(["dialogue", "prose"]);

const RETAINED_AREAS = new Set(["commercial"]);

function normalizeArea(area: string | null | undefined): string | null {
  if (!area) return null;
  return area.trim().toLowerCase().replace(/\s+/g, "_");
}

function normalizeSection(section: string | null | undefined): string {
  return (section ?? "").trim().toLowerCase().replace(/\s+/g, " ");
}

export function targetForIssueArea(area: string | null | undefined): {
  target: HandoffTarget;
  reason: string;
} | null {
  const key = normalizeArea(area);
  if (!key) return null;
  if (DEVELOPMENTAL_AREAS.has(key)) {
    return {
      target: "developmental_editor",
      reason: `issue area "${key}" maps to developmental story architecture`,
    };
  }
  if (LINE_AREAS.has(key)) {
    return {
      target: "line_editor",
      reason: `issue area "${key}" maps to line-level prose/dialogue`,
    };
  }
  if (RETAINED_AREAS.has(key)) {
    return {
      target: "literary_agent",
      reason: `issue area "${key}" stays with Literary Agent commercial judgment`,
    };
  }
  return null;
}

export function targetForSourceSection(sourceSection: string | null | undefined): {
  target: HandoffTarget;
  reason: string;
} | null {
  const section = normalizeSection(sourceSection);
  if (!section) return null;

  const asHeading = section.startsWith("##") ? section : `## ${section}`;
  const classified = classifyMemoHeading(asHeading);
  if (classified) {
    return {
      target: classified,
      reason: `source_section "${sourceSection}" classified as ${classified}`,
    };
  }

  if (
    /opening|middle|ending|character|pacing|structure|plot|arc|stakes|scene/.test(section)
  ) {
    return {
      target: "developmental_editor",
      reason: `source_section "${sourceSection}" looks developmental`,
    };
  }
  if (/dialogue|voice|prose|cut|line\b|sentence|clarity|repetition/.test(section)) {
    return {
      target: "line_editor",
      reason: `source_section "${sourceSection}" looks line-editorial`,
    };
  }
  if (/commercial|market|decision|positioning|acquisition/.test(section)) {
    return {
      target: "literary_agent",
      reason: `source_section "${sourceSection}" looks commercial`,
    };
  }
  return null;
}

export function routeIssueTarget(issue: HandoffIssueInput): {
  target: HandoffTarget;
  basis: RoutedHandoffItem["routing_basis"];
  reason: string;
} {
  const byArea = targetForIssueArea(issue.area);
  if (byArea) {
    return { target: byArea.target, basis: "issue_area", reason: byArea.reason };
  }
  const bySection = targetForSourceSection(issue.source_section);
  if (bySection) {
    return {
      target: bySection.target,
      basis: "source_section",
      reason: bySection.reason,
    };
  }
  return {
    target: "unrouted",
    basis: "default_unrouted",
    reason: "no area or source_section mapping matched",
  };
}

function candidatesForIssue(
  issueId: string,
  candidates: HandoffCandidateInput[] | undefined,
): HandoffCandidateSummary[] {
  if (!candidates?.length) return [];
  return candidates
    .filter((c) => c.issue_id === issueId)
    .map((c) => ({
      id: c.id,
      type: c.type,
      original: c.original,
      revised: c.revised,
      locator: c.locator,
      reason: c.reason,
    }));
}

function emptyExpertPayload(expertKey: ExpertHandoffPayload["expert_key"]): ExpertHandoffPayload {
  return {
    expert_key: expertKey,
    handoff_version: LITERARY_AGENT_HANDOFF_VERSION,
    execution_status: "queued_for_coming_soon_expert",
    item_count: 0,
    items: [],
    memo_section_excerpts: [],
  };
}

function emptyRetainedPayload(): RetainedByLiteraryAgentPayload {
  return {
    expert_key: "literary_agent",
    handoff_version: LITERARY_AGENT_HANDOFF_VERSION,
    item_count: 0,
    items: [],
    memo_section_excerpts: [],
  };
}

export function routeLiteraryAgentIssuesToEditors(args: {
  issues: HandoffIssueInput[];
  candidates?: HandoffCandidateInput[];
  memoContent?: string | null;
}): LiteraryAgentHandoffPlan {
  const memo = args.memoContent?.trim() ?? "";
  const developmental = emptyExpertPayload("developmental_editor");
  const line = emptyExpertPayload("line_editor");
  const retained = emptyRetainedPayload();
  const unrouted: RoutedHandoffItem[] = [];

  for (const issue of args.issues) {
    const routed = routeIssueTarget(issue);
    const item: RoutedHandoffItem = {
      issue_id: issue.id,
      text: issue.text,
      area: issue.area,
      severity: issue.severity,
      source_section: issue.source_section,
      success_criterion: issue.success_criterion ?? null,
      target: routed.target,
      routing_basis: routed.basis,
      routing_reason: routed.reason,
      candidates: candidatesForIssue(issue.id, args.candidates),
    };
    if (routed.target === "developmental_editor") developmental.items.push(item);
    else if (routed.target === "line_editor") line.items.push(item);
    else if (routed.target === "literary_agent") retained.items.push(item);
    else unrouted.push(item);
  }

  if (args.issues.length === 0 && memo) {
    for (const section of splitMemoSections(memo)) {
      const target = classifyMemoHeading(section.heading);
      if (!target || target === "literary_agent") continue;
      const items = section.items.length > 0 ? section.items : parseListItems(section.body);
      items.forEach((text, index) => {
        const item: RoutedHandoffItem = {
          issue_id: `memo:${slug(section.heading)}:${index + 1}`,
          text,
          area: null,
          severity: null,
          source_section: section.heading,
          success_criterion: null,
          target,
          routing_basis: "memo_section",
          routing_reason: `memo section "${section.heading}" routed without structured issues`,
          candidates: [],
        };
        if (target === "developmental_editor") developmental.items.push(item);
        else line.items.push(item);
      });
    }
  }

  developmental.item_count = developmental.items.length;
  line.item_count = line.items.length;
  retained.item_count = retained.items.length;

  if (memo) {
    developmental.memo_section_excerpts = excerptMemoSectionsForTarget(
      memo,
      "developmental_editor",
    );
    line.memo_section_excerpts = excerptMemoSectionsForTarget(memo, "line_editor");
    retained.memo_section_excerpts = excerptMemoSectionsForTarget(memo, "literary_agent");
  }

  return {
    handoff_version: LITERARY_AGENT_HANDOFF_VERSION,
    memo_recommendation: memo ? extractMemoRecommendation(memo) : null,
    developmental,
    line,
    retained_by_literary_agent: retained,
    unrouted,
    summary: {
      developmental_count: developmental.item_count,
      line_count: line.item_count,
      retained_count: retained.item_count,
      unrouted_count: unrouted.length,
      total_issues: args.issues.length,
    },
  };
}

function slug(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 48) || "section";
}
