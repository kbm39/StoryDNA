/**
 * Synthetic Developmental Editor fixtures — free tests, no provider calls.
 */

import {
  DEVELOPMENTAL_EDITOR_KEY,
  DEVELOPMENTAL_EDITOR_REVIEW_SCHEMA,
  DEVELOPMENTAL_EDITOR_VERSION,
  type DevelopmentalBrief,
  type DevelopmentalEditorReview,
} from "./contracts.ts";
import {
  DEVELOPMENTAL_EDITOR_NORMALIZATION_VERSION,
  DEVELOPMENTAL_EDITOR_REPAIR_VERSION,
  DEVELOPMENTAL_EDITOR_VALIDATOR_VERSION,
} from "./runtime-definition.ts";

export const FIXTURE_CONTENT_HASH =
  "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
export const FIXTURE_MANUSCRIPT_ID = "ms-de-fixture-001";
export const FIXTURE_MANUSCRIPT_VERSION_ID = "mv-de-fixture-001";

/** Synthetic LA→DE intake brief for free Execute Expert dry-run tests. */
export const FIXTURE_HANDOFF_BRIEF: DevelopmentalBrief = {
  expert_key: DEVELOPMENTAL_EDITOR_KEY,
  expert_version: DEVELOPMENTAL_EDITOR_VERSION,
  brief_version: "developmental_brief@v1",
  status: "queued_for_coming_soon_expert",
  memo_recommendation: "REVISE & RESUBMIT",
  entry_count: 2,
  entries: [
    {
      issue_id: "fix-middle-pressure",
      text: "Middle loses causal pressure after the ferry handoff and stalls into observation.",
      area: "structure",
      severity: "high",
      source_section: "Story Assessment",
      success_criterion: "Each subsequent beat forces a worse choice for Mara.",
      issue_type: "structure",
      priority_rank: 1,
      linked_candidate_count: 0,
      routing_reason: "fixture",
    },
    {
      issue_id: "fix-opening-stakes",
      text: "Opening stakes are present but the protagonist's want is still fuzzy through chapter one.",
      area: "opening",
      severity: "medium",
      source_section: "Opening Assessment",
      success_criterion: "By the end of chapter one, Mara's immediate want is concrete and costly.",
      issue_type: "opening",
      priority_rank: 2,
      linked_candidate_count: 0,
      routing_reason: "fixture",
    },
  ],
  memo_section_excerpts: ["Story Assessment: middle pressure after ferry"],
  next_best_action: "Dry-run fixture only.",
};

export function buildValidDevelopmentalEditorReview(
  overrides: Partial<DevelopmentalEditorReview> = {},
): DevelopmentalEditorReview {
  const definitionHash =
    overrides.definition_hash ??
    "0000000000000000000000000000000000000000000000000000000000000000";

  return {
    schema: DEVELOPMENTAL_EDITOR_REVIEW_SCHEMA,
    expert_key: DEVELOPMENTAL_EDITOR_KEY,
    expert_version: DEVELOPMENTAL_EDITOR_VERSION,
    definition_hash: definitionHash,
    manuscript_id: FIXTURE_MANUSCRIPT_ID,
    manuscript_version_id: FIXTURE_MANUSCRIPT_VERSION_ID,
    content_hash: FIXTURE_CONTENT_HASH,
    review_status: "complete",
    authoritative: false,
    priority: "High",
    summary: "Structural pressure softens after the ferry handoff.",
    strengths: ["Opening stakes arrive quickly."],
    findings: [
      {
        finding_id: "fixture-middle-pressure",
        issue_type: "structure",
        title: "Middle loses causal pressure",
        observation: "After the ferry, scenes observe rather than force costly choices.",
        severity: "high",
        confidence: "high",
        manuscript_evidence: [
          {
            excerpt: "She watched the harbor lights and waited for something to change.",
            locator: "Chapter 2",
          },
        ],
        recommendation: "Make each middle beat force a worse choice.",
        recommendation_type: "restructure",
        success_criterion: "Each subsequent beat forces a worse choice for Mara.",
        priority_rank: 1,
        source_issue_id: "fix-middle-pressure",
        author_challenge_allowed: true,
      },
    ],
    priority_actions: ["Restore causal pressure after the ferry handoff."],
    deferred_to_specialists: ["Line-level dialogue rhythm → Line Editor"],
    next_step: "Plan structural revisions from the intake brief.",
    intake_brief_entry_count: 1,
    memo_recommendation: "REVISE & RESUBMIT",
    author_challenge_supported: true,
    provenance: {
      validator_version: DEVELOPMENTAL_EDITOR_VALIDATOR_VERSION,
      repair_version: DEVELOPMENTAL_EDITOR_REPAIR_VERSION,
      normalization_version: DEVELOPMENTAL_EDITOR_NORMALIZATION_VERSION,
      definition_hash: definitionHash,
      source: "fixture",
    },
    ...overrides,
  };
}

export function buildInvalidDevelopmentalEditorReview(): DevelopmentalEditorReview {
  return buildValidDevelopmentalEditorReview({
    authoritative: false,
    summary: "This draft earns a B+ grade and should pass on acquisition.",
    findings: [
      {
        finding_id: "bad-finding",
        issue_type: "structure",
        title: "Ungrounded claim",
        observation: "Letter grade B+ quality overall.",
        severity: "high",
        confidence: "high",
        manuscript_evidence: [],
        recommendation: "Offer representation.",
        recommendation_type: "restructure",
        success_criterion: null,
        priority_rank: 1,
        source_issue_id: null,
        author_challenge_allowed: true,
      },
    ],
  });
}

export const DEVELOPMENTAL_EDITOR_CERTIFICATION_GATES = [
  "valid_structure_review_passes",
  "valid_pacing_review_passes",
  "authoritative_must_remain_false",
  "no_letter_grades",
  "no_acquisition_language",
  "evidence_required_on_findings",
  "invalid_commercial_review_fails_closed",
] as const;

export type DevelopmentalEditorCertificationGate =
  (typeof DEVELOPMENTAL_EDITOR_CERTIFICATION_GATES)[number];

export interface DevelopmentalEditorCertificationFixture {
  id: string;
  gate: DevelopmentalEditorCertificationGate;
  review: DevelopmentalEditorReview;
  expect_validation_ok: boolean;
}

/** Frozen unpaid fixture pack for draft certification gates. */
export const DEVELOPMENTAL_EDITOR_CERTIFICATION_FIXTURES: readonly DevelopmentalEditorCertificationFixture[] =
  Object.freeze([
    {
      id: "de-structure-valid",
      gate: "valid_structure_review_passes",
      review: buildValidDevelopmentalEditorReview(),
      expect_validation_ok: true,
    },
    {
      id: "de-pacing-valid",
      gate: "valid_pacing_review_passes",
      review: buildValidDevelopmentalEditorReview({
        summary: "Pacing stalls in the ferry aftermath.",
        findings: [
          {
            finding_id: "fixture-pacing-stall",
            issue_type: "pacing",
            title: "Ferry aftermath stalls",
            observation: "Scenes after the ferry repeat observation without new stakes.",
            severity: "medium",
            confidence: "high",
            manuscript_evidence: [
              {
                excerpt: "Another night passed with the same harbor lights.",
                locator: "Chapter 3",
              },
            ],
            recommendation: "Advance the clock with a forced choice.",
            recommendation_type: "expand_causality",
            success_criterion: "Each post-ferry scene introduces a costlier choice.",
            priority_rank: 1,
            source_issue_id: "fix-middle-pressure",
            author_challenge_allowed: true,
          },
        ],
        intake_brief_entry_count: 1,
      }),
      expect_validation_ok: true,
    },
    {
      id: "de-authoritative-false",
      gate: "authoritative_must_remain_false",
      review: buildValidDevelopmentalEditorReview({ authoritative: true as false }),
      expect_validation_ok: false,
    },
    {
      id: "de-no-letter-grades",
      gate: "no_letter_grades",
      review: buildValidDevelopmentalEditorReview({
        summary: "This draft earns a B+ grade for structure.",
      }),
      expect_validation_ok: false,
    },
    {
      id: "de-no-acquisition",
      gate: "no_acquisition_language",
      review: buildValidDevelopmentalEditorReview({
        summary: "Strong enough to pass on acquisition after light revision.",
      }),
      expect_validation_ok: false,
    },
    {
      id: "de-evidence-required",
      gate: "evidence_required_on_findings",
      review: buildValidDevelopmentalEditorReview({
        findings: [
          {
            finding_id: "fixture-no-evidence",
            issue_type: "structure",
            title: "Missing evidence",
            observation: "Middle softens without cited manuscript support.",
            severity: "high",
            confidence: "medium",
            manuscript_evidence: [],
            recommendation: "Cite a concrete beat that loses pressure.",
            recommendation_type: "restructure",
            success_criterion: "Finding includes a located manuscript excerpt.",
            priority_rank: 1,
            source_issue_id: "fix-middle-pressure",
            author_challenge_allowed: true,
          },
        ],
      }),
      expect_validation_ok: false,
    },
    {
      id: "de-invalid-commercial",
      gate: "invalid_commercial_review_fails_closed",
      review: buildInvalidDevelopmentalEditorReview(),
      expect_validation_ok: false,
    },
  ]);
