/**
 * Build a non-authoritative Developmental Editor review from an LA→DE intake brief.
 * Deterministic. No provider calls.
 */

import {
  DEVELOPMENTAL_EDITOR_KEY,
  DEVELOPMENTAL_EDITOR_REVIEW_SCHEMA,
  DEVELOPMENTAL_EDITOR_VERSION,
  DEVELOPMENTAL_SEVERITY_LEVELS,
  type DevelopmentalBrief,
  type DevelopmentalEditorFinding,
  type DevelopmentalEditorReview,
  type DevelopmentalPriority,
  type DevelopmentalRecommendationType,
  type DevelopmentalSeverity,
} from "./contracts.ts";
import {
  DEVELOPMENTAL_EDITOR_NORMALIZATION_VERSION,
  DEVELOPMENTAL_EDITOR_REPAIR_VERSION,
  DEVELOPMENTAL_EDITOR_VALIDATOR_VERSION,
  developmentalEditorRuntimeDefinition,
} from "./runtime-definition.ts";
import { normalizeDevelopmentalEditorReview } from "./normalization.ts";

function mapSeverity(value: string | null): DevelopmentalSeverity {
  const key = (value ?? "").trim().toLowerCase();
  if ((DEVELOPMENTAL_SEVERITY_LEVELS as readonly string[]).includes(key)) {
    return key as DevelopmentalSeverity;
  }
  if (key === "major") return "high";
  if (key === "moderate") return "medium";
  if (key === "minor") return "low";
  return "medium";
}

function mapPriority(findings: DevelopmentalEditorFinding[]): DevelopmentalPriority {
  if (findings.some((finding) => finding.severity === "critical")) return "Critical";
  if (findings.some((finding) => finding.severity === "high")) return "High";
  if (findings.some((finding) => finding.severity === "medium")) return "Moderate";
  return "Low";
}

function mapRecommendationType(
  issueType: DevelopmentalEditorFinding["issue_type"],
): DevelopmentalRecommendationType {
  if (issueType === "structure" || issueType === "middle" || issueType === "ending") {
    return "restructure";
  }
  if (issueType === "character" || issueType === "opening") {
    return "expand_causality";
  }
  if (issueType === "pacing") return "reorder";
  return "guidance_only";
}

function findingFromBriefEntry(
  entry: DevelopmentalBrief["entries"][number],
): DevelopmentalEditorFinding {
  const severity = mapSeverity(entry.severity);
  const title = entry.text.trim().slice(0, 120) || `Intake item ${entry.issue_id}`;
  const evidenceExcerpt =
    entry.text.trim().slice(0, 240) ||
    "Intake item carried from the Literary Agent developmental handoff.";

  const successCriterion =
    entry.success_criterion?.trim() ||
    "The revised beat makes the protagonist's next choice costly and concrete.";

  return {
    finding_id: `handoff:${entry.issue_id}`,
    issue_type: entry.issue_type,
    title,
    observation: entry.text.trim(),
    severity,
    confidence: severity === "critical" || severity === "high" ? "high" : "medium",
    manuscript_evidence: [
      {
        excerpt: evidenceExcerpt,
        locator: entry.source_section ?? undefined,
        verification_note: "Derived from Literary Agent handoff intake; passage not re-verified.",
      },
    ],
    recommendation: entry.success_criterion?.trim()
      ? `Revise until: ${entry.success_criterion.trim()}`
      : "Clarify the structural beat with concrete causal pressure.",
    recommendation_type: mapRecommendationType(entry.issue_type),
    success_criterion: successCriterion,
    priority_rank: entry.priority_rank,
    source_issue_id: entry.issue_id,
    author_challenge_allowed: true,
  };
}

export function buildDevelopmentalEditorReviewFromBrief(args: {
  brief: DevelopmentalBrief;
  manuscript_id: string;
  manuscript_version_id: string;
  content_hash: string;
  source?: DevelopmentalEditorReview["provenance"]["source"];
  definition_hash?: string;
}): DevelopmentalEditorReview {
  const definitionHash =
    args.definition_hash ??
    developmentalEditorRuntimeDefinition().runtime_versions.definition_hash;
  const findings = args.brief.entries
    .slice()
    .sort((a, b) => a.priority_rank - b.priority_rank)
    .map(findingFromBriefEntry);

  const draft: DevelopmentalEditorReview = {
    schema: DEVELOPMENTAL_EDITOR_REVIEW_SCHEMA,
    expert_key: DEVELOPMENTAL_EDITOR_KEY,
    expert_version: DEVELOPMENTAL_EDITOR_VERSION,
    definition_hash: definitionHash,
    manuscript_id: args.manuscript_id,
    manuscript_version_id: args.manuscript_version_id,
    content_hash: args.content_hash,
    review_status: findings.length > 0 ? "complete" : "intake_only",
    authoritative: false,
    priority: mapPriority(findings),
    summary:
      findings.length > 0
        ? `Non-authoritative developmental intake review covering ${findings.length} Literary Agent handoff item(s).`
        : "Non-authoritative developmental intake review with no routed handoff items.",
    strengths: [
      "Literary Agent handoff preserved issue priority and success criteria for structural follow-up.",
    ],
    findings,
    priority_actions: findings.slice(0, 5).map((finding) => finding.recommendation),
    deferred_to_specialists: [
      "Line-level prose and dialogue rhythm → Line Editor",
      "Commercial acquisition scoring → Literary Agent",
    ],
    next_step:
      "Developmental Editor remains Coming Soon. Use this non-authoritative draft to plan structural revisions; do not treat it as a certified review.",
    intake_brief_entry_count: args.brief.entry_count,
    memo_recommendation: args.brief.memo_recommendation,
    author_challenge_supported: true,
    provenance: {
      validator_version: DEVELOPMENTAL_EDITOR_VALIDATOR_VERSION,
      repair_version: DEVELOPMENTAL_EDITOR_REPAIR_VERSION,
      normalization_version: DEVELOPMENTAL_EDITOR_NORMALIZATION_VERSION,
      definition_hash: definitionHash,
      source: args.source ?? "literary_agent_handoff",
    },
  };

  return normalizeDevelopmentalEditorReview(draft);
}
