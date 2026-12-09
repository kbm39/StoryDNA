/**
 * Synthetic Line Editor fixtures — free tests, no provider calls.
 */

import {
  LINE_EDITOR_KEY,
  LINE_EDITOR_REVIEW_SCHEMA,
  LINE_EDITOR_VERSION,
  type LineBrief,
  type LineEditorReview,
} from "./contracts.ts";
import {
  LINE_EDITOR_NORMALIZATION_VERSION,
  LINE_EDITOR_REPAIR_VERSION,
  LINE_EDITOR_VALIDATOR_VERSION,
} from "./runtime-definition.ts";

export const FIXTURE_CONTENT_HASH =
  "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
export const FIXTURE_MANUSCRIPT_ID = "ms-le-fixture-001";
export const FIXTURE_MANUSCRIPT_VERSION_ID = "mv-le-fixture-001";

/** Synthetic LA→Line intake brief for free Execute Expert dry-run tests. */
export const FIXTURE_HANDOFF_BRIEF: LineBrief = {
  expert_key: LINE_EDITOR_KEY,
  expert_version: LINE_EDITOR_VERSION,
  brief_version: "line_brief@v1",
  status: "queued_for_coming_soon_expert",
  memo_recommendation: "REVISE & RESUBMIT",
  entry_count: 2,
  entries: [
    {
      issue_id: "fix-dialogue-pressure",
      text: "Dialogue flattens under pressure and loses character distinction.",
      area: "dialogue",
      severity: "high",
      source_section: "Dialogue & Voice Assessment",
      success_criterion: "Each speaker keeps a distinct register in conflict.",
      issue_type: "dialogue",
      priority_rank: 1,
      linked_candidate_count: 1,
      routing_reason: "fixture",
    },
    {
      issue_id: "fix-filter-words",
      text: "A few filter words dull momentum in the quiet scenes.",
      area: "prose",
      severity: "low",
      source_section: "Suggested Cuts",
      success_criterion: "Quiet beats stay vivid without filter padding.",
      issue_type: "prose",
      priority_rank: 2,
      linked_candidate_count: 0,
      routing_reason: "fixture",
    },
  ],
  memo_section_excerpts: ["Dialogue & Voice Assessment: flattens under pressure"],
  next_best_action: "Dry-run fixture only.",
};

export function buildValidLineEditorReview(
  overrides: Partial<LineEditorReview> = {},
): LineEditorReview {
  const definitionHash =
    overrides.definition_hash ??
    "0000000000000000000000000000000000000000000000000000000000000000";

  return {
    schema: LINE_EDITOR_REVIEW_SCHEMA,
    expert_key: LINE_EDITOR_KEY,
    expert_version: LINE_EDITOR_VERSION,
    definition_hash: definitionHash,
    manuscript_id: FIXTURE_MANUSCRIPT_ID,
    manuscript_version_id: FIXTURE_MANUSCRIPT_VERSION_ID,
    content_hash: FIXTURE_CONTENT_HASH,
    review_status: "complete",
    authoritative: false,
    priority: "High",
    summary: "Dialogue loses character distinction under pressure.",
    strengths: ["Quiet scenes already carry a clear narrative register."],
    findings: [
      {
        finding_id: "fixture-dialogue-pressure",
        issue_type: "dialogue",
        title: "Dialogue flattens under pressure",
        observation: "Conflict exchanges share the same clipped register across speakers.",
        severity: "high",
        confidence: "high",
        manuscript_evidence: [
          {
            excerpt: '"Fine," she said. "Fine," he said.',
            locator: "Chapter 4",
          },
        ],
        recommendation: "Restore character-specific speech under pressure.",
        recommendation_type: "clarify",
        success_criterion: "Each speaker keeps a distinct register in conflict.",
        priority_rank: 1,
        source_issue_id: "fix-dialogue-pressure",
        author_challenge_allowed: true,
      },
    ],
    priority_actions: ["Restore character-specific speech under pressure."],
    deferred_to_specialists: ["Story architecture → Developmental Editor"],
    next_step: "Plan line-level revisions from the intake brief.",
    intake_brief_entry_count: 1,
    memo_recommendation: "REVISE & RESUBMIT",
    author_challenge_supported: true,
    provenance: {
      validator_version: LINE_EDITOR_VALIDATOR_VERSION,
      repair_version: LINE_EDITOR_REPAIR_VERSION,
      normalization_version: LINE_EDITOR_NORMALIZATION_VERSION,
      definition_hash: definitionHash,
      source: "fixture",
    },
    ...overrides,
  };
}

export function buildInvalidLineEditorReview(): LineEditorReview {
  return buildValidLineEditorReview({
    authoritative: false,
    summary: "This draft earns a B+ grade and should pass on acquisition.",
    findings: [
      {
        finding_id: "bad-finding",
        issue_type: "dialogue",
        title: "Ungrounded claim",
        observation: "Letter grade B+ quality overall.",
        severity: "high",
        confidence: "high",
        manuscript_evidence: [],
        recommendation: "Offer representation.",
        recommendation_type: "clarify",
        success_criterion: null,
        priority_rank: 1,
        source_issue_id: null,
        author_challenge_allowed: true,
      },
    ],
  });
}
