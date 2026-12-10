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
        suggested_alternatives: [
          '"Fine," she said, already turning away. "Then stop pretending this is about me."',
          '"Fine," he muttered, jaw tight. "Say what you came to say."',
        ],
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
        suggested_alternatives: ["Offer representation after a light polish."],
        success_criterion: null,
        priority_rank: 1,
        source_issue_id: null,
        author_challenge_allowed: true,
      },
    ],
  });
}

export const LINE_EDITOR_CERTIFICATION_GATES = [
  "valid_dialogue_review_passes",
  "valid_prose_review_passes",
  "authoritative_must_remain_false",
  "no_letter_grades",
  "no_acquisition_language",
  "evidence_required_on_findings",
  "suggested_alternatives_required",
  "invalid_commercial_review_fails_closed",
] as const;

export type LineEditorCertificationGate = (typeof LINE_EDITOR_CERTIFICATION_GATES)[number];

export interface LineEditorCertificationFixture {
  id: string;
  gate: LineEditorCertificationGate;
  review: LineEditorReview;
  expect_validation_ok: boolean;
}

/** Frozen unpaid fixture pack for draft certification gates. */
export const LINE_EDITOR_CERTIFICATION_FIXTURES: readonly LineEditorCertificationFixture[] =
  Object.freeze([
    {
      id: "le-dialogue-valid",
      gate: "valid_dialogue_review_passes",
      review: buildValidLineEditorReview(),
      expect_validation_ok: true,
    },
    {
      id: "le-prose-valid",
      gate: "valid_prose_review_passes",
      review: buildValidLineEditorReview({
        summary: "Filter words dull quiet-scene momentum.",
        findings: [
          {
            finding_id: "fixture-filter-words",
            issue_type: "prose",
            title: "Filter words dull quiet beats",
            observation: "Quiet scenes pad perception instead of staying vivid.",
            severity: "low",
            confidence: "high",
            manuscript_evidence: [
              {
                excerpt: "She realized she could see the harbor lights again.",
                locator: "Chapter 4",
              },
            ],
            recommendation: "Cut the filter and keep the image.",
            recommendation_type: "tighten",
            suggested_alternatives: [
              "She could see the harbor lights again.",
              "Harbor lights flickered back into view.",
            ],
            success_criterion: "Quiet beats stay vivid without filter padding.",
            priority_rank: 1,
            source_issue_id: "fix-filter-words",
            author_challenge_allowed: true,
          },
        ],
        intake_brief_entry_count: 1,
      }),
      expect_validation_ok: true,
    },
    {
      id: "le-authoritative-false",
      gate: "authoritative_must_remain_false",
      review: buildValidLineEditorReview({ authoritative: true as false }),
      expect_validation_ok: false,
    },
    {
      id: "le-no-letter-grades",
      gate: "no_letter_grades",
      review: buildValidLineEditorReview({
        summary: "This draft earns a B+ grade for dialogue.",
      }),
      expect_validation_ok: false,
    },
    {
      id: "le-no-acquisition",
      gate: "no_acquisition_language",
      review: buildValidLineEditorReview({
        summary: "Strong enough to pass on acquisition after light polish.",
      }),
      expect_validation_ok: false,
    },
    {
      id: "le-evidence-required",
      gate: "evidence_required_on_findings",
      review: buildValidLineEditorReview({
        findings: [
          {
            finding_id: "fixture-no-evidence",
            issue_type: "dialogue",
            title: "Missing evidence",
            observation: "Dialogue flattens without a cited exchange.",
            severity: "high",
            confidence: "medium",
            manuscript_evidence: [],
            recommendation: "Cite a concrete exchange that loses distinction.",
            recommendation_type: "clarify",
            suggested_alternatives: [
              'Replace mirrored "Fine" replies with character-specific pressure lines.',
            ],
            success_criterion: "Finding includes a located manuscript excerpt.",
            priority_rank: 1,
            source_issue_id: "fix-dialogue-pressure",
            author_challenge_allowed: true,
          },
        ],
      }),
      expect_validation_ok: false,
    },
    {
      id: "le-suggested-alternatives-required",
      gate: "suggested_alternatives_required",
      review: buildValidLineEditorReview({
        findings: [
          {
            finding_id: "fixture-no-alternatives",
            issue_type: "dialogue",
            title: "Diagnosis without a rewrite",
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
            suggested_alternatives: [],
            success_criterion: "Each speaker keeps a distinct register in conflict.",
            priority_rank: 1,
            source_issue_id: "fix-dialogue-pressure",
            author_challenge_allowed: true,
          },
        ],
      }),
      expect_validation_ok: false,
    },
    {
      id: "le-invalid-commercial",
      gate: "invalid_commercial_review_fails_closed",
      review: buildInvalidLineEditorReview(),
      expect_validation_ok: false,
    },
  ]);
