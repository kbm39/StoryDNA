/**
 * Build a non-authoritative Line Editor review from an LA→Line intake brief.
 * Deterministic. No provider calls.
 */

import {
  LINE_EDITOR_KEY,
  LINE_EDITOR_REVIEW_SCHEMA,
  LINE_EDITOR_VERSION,
  LINE_SEVERITY_LEVELS,
  type LineBrief,
  type LineEditorFinding,
  type LineEditorReview,
  type LinePriority,
  type LineRecommendationType,
  type LineSeverity,
} from "./contracts.ts";
import {
  LINE_EDITOR_NORMALIZATION_VERSION,
  LINE_EDITOR_REPAIR_VERSION,
  LINE_EDITOR_VALIDATOR_VERSION,
  lineEditorRuntimeDefinition,
} from "./runtime-definition.ts";
import { normalizeLineEditorReview } from "./normalization.ts";

function mapSeverity(value: string | null): LineSeverity {
  const key = (value ?? "").trim().toLowerCase();
  if ((LINE_SEVERITY_LEVELS as readonly string[]).includes(key)) {
    return key as LineSeverity;
  }
  if (key === "major") return "high";
  if (key === "moderate") return "medium";
  if (key === "minor") return "low";
  return "medium";
}

function mapPriority(findings: LineEditorFinding[]): LinePriority {
  if (findings.some((finding) => finding.severity === "critical")) return "Critical";
  if (findings.some((finding) => finding.severity === "high")) return "High";
  if (findings.some((finding) => finding.severity === "medium")) return "Moderate";
  return "Low";
}

function mapRecommendationType(
  issueType: LineEditorFinding["issue_type"],
): LineRecommendationType {
  if (issueType === "word_economy" || issueType === "repetition") return "tighten";
  if (issueType === "clarity" || issueType === "rhythm" || issueType === "show_versus_tell") {
    return "clarify";
  }
  if (issueType === "dialogue" || issueType === "voice") return "rewrite";
  if (issueType === "prose") return "tighten";
  return "guidance_only";
}

function alternativesFromBriefEntry(entry: LineBrief["entries"][number]): string[] {
  const criterion = entry.success_criterion?.trim();
  const issue = entry.text.trim();
  const alternatives: string[] = [];

  if (criterion) {
    alternatives.push(`Rewrite toward: ${criterion}`);
  }

  switch (entry.issue_type) {
    case "dialogue":
    case "voice":
      alternatives.push(
        "Give each speaker a distinct rhythm or diction under pressure (cut mirrored replies).",
      );
      break;
    case "word_economy":
    case "repetition":
      alternatives.push("Cut the repeated label or filter and keep the strongest concrete image.");
      break;
    case "clarity":
    case "rhythm":
      alternatives.push("Split or reorder the sentence so the subject and action land first.");
      break;
    case "show_versus_tell":
      alternatives.push("Replace the summary with one sensory action that carries the same beat.");
      break;
    case "prose":
    default:
      alternatives.push(
        issue
          ? `Try a lighter rewrite that preserves voice while fixing: ${issue.slice(0, 120)}`
          : "Try the lightest rewrite that restores precision without flattening voice.",
      );
      break;
  }

  return [...new Set(alternatives.filter(Boolean))];
}

function findingFromBriefEntry(entry: LineBrief["entries"][number]): LineEditorFinding {
  const severity = mapSeverity(entry.severity);
  const title = entry.text.trim().slice(0, 120) || `Intake item ${entry.issue_id}`;
  const evidenceExcerpt =
    entry.text.trim().slice(0, 240) ||
    "Intake item carried from the Literary Agent line handoff.";

  const successCriterion =
    entry.success_criterion?.trim() ||
    "The revised line keeps voice intact while clarifying the beat.";
  const recommendation = entry.success_criterion?.trim()
    ? `Revise until: ${entry.success_criterion.trim()}`
    : "Clarify the line with the lightest edit that restores voice and precision.";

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
    recommendation,
    recommendation_type: mapRecommendationType(entry.issue_type),
    suggested_alternatives: alternativesFromBriefEntry(entry),
    success_criterion: successCriterion,
    priority_rank: entry.priority_rank,
    source_issue_id: entry.issue_id,
    author_challenge_allowed: true,
  };
}

export function buildLineEditorReviewFromBrief(args: {
  brief: LineBrief;
  manuscript_id: string;
  manuscript_version_id: string;
  content_hash: string;
  source?: LineEditorReview["provenance"]["source"];
  definition_hash?: string;
}): LineEditorReview {
  const definitionHash =
    args.definition_hash ?? lineEditorRuntimeDefinition().runtime_versions.definition_hash;
  const findings = args.brief.entries
    .slice()
    .sort((a, b) => a.priority_rank - b.priority_rank)
    .map(findingFromBriefEntry);

  const draft: LineEditorReview = {
    schema: LINE_EDITOR_REVIEW_SCHEMA,
    expert_key: LINE_EDITOR_KEY,
    expert_version: LINE_EDITOR_VERSION,
    definition_hash: definitionHash,
    manuscript_id: args.manuscript_id,
    manuscript_version_id: args.manuscript_version_id,
    content_hash: args.content_hash,
    review_status: findings.length > 0 ? "complete" : "intake_only",
    authoritative: false,
    priority: mapPriority(findings),
    summary:
      findings.length > 0
        ? `Non-authoritative line intake review covering ${findings.length} Literary Agent handoff item(s).`
        : "Non-authoritative line intake review with no routed handoff items.",
    strengths: [
      "Literary Agent handoff preserved dialogue/prose priority and success criteria for line follow-up.",
    ],
    findings,
    priority_actions: findings.slice(0, 5).map((finding) => finding.recommendation),
    deferred_to_specialists: [
      "Story architecture and act design → Developmental Editor",
      "Commercial acquisition scoring → Literary Agent",
    ],
    next_step:
      "This dry draft is non-authoritative. For a live Line Editor review, use Expert Team Execute Line Editor (ReviewScope + hard-capped).",
    intake_brief_entry_count: args.brief.entry_count,
    memo_recommendation: args.brief.memo_recommendation,
    author_challenge_supported: true,
    provenance: {
      validator_version: LINE_EDITOR_VALIDATOR_VERSION,
      repair_version: LINE_EDITOR_REPAIR_VERSION,
      normalization_version: LINE_EDITOR_NORMALIZATION_VERSION,
      definition_hash: definitionHash,
      source: args.source ?? "literary_agent_handoff",
    },
  };

  return normalizeLineEditorReview(draft);
}
