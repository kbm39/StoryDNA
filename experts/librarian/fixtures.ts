/**
 * Synthetic Librarian fixtures — research / source-accuracy themed, no Hold Fast prose.
 */

import {
  LIBRARIAN_KEY,
  LIBRARIAN_REVIEW_SCHEMA,
  LIBRARIAN_VERSION,
  type LibrarianFinding,
  type LibrarianReview,
} from "./contracts.ts";
import { LIBRARIAN_NO_CONTRARY_EVIDENCE_UNCERTAINTY_EXAMPLE } from "./output-schema.ts";
import {
  LIBRARIAN_NORMALIZATION_VERSION,
  LIBRARIAN_VALIDATOR_VERSION,
} from "./runtime-definition.ts";

export const FIXTURE_CONTENT_HASH =
  "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
export const FIXTURE_MANUSCRIPT_ID = "ms-librarian-fixture-001";
export const FIXTURE_MANUSCRIPT_VERSION_ID = "mv-fixture-001";

const BASE_REVIEW_FIELDS = {
  schema: LIBRARIAN_REVIEW_SCHEMA,
  expert_key: LIBRARIAN_KEY,
  expert_version: LIBRARIAN_VERSION,
  definition_hash: "0000000000000000000000000000000000000000000000000000000000000000",
  manuscript_id: FIXTURE_MANUSCRIPT_ID,
  manuscript_version_id: FIXTURE_MANUSCRIPT_VERSION_ID,
  content_hash: FIXTURE_CONTENT_HASH,
  review_scope: "full_manuscript" as const,
  review_status: "complete" as const,
  authoritative: false as const,
  strengths: ["Period street names match the stated city and decade"],
  category_assessments: [],
  overall_accuracy_assessment: {
    conclusion: "Mixed research accuracy with strong geography and one date conflict.",
    confidence: "medium" as const,
    primary_strengths: ["Geography anchors"],
    primary_concerns: ["Historical date conflict"],
    preservation_priorities: ["Keep the archive discovery beat"],
  },
  critical_issues: [],
  priority_actions: ["Reconcile the 1912 / 1919 date conflict in chapter two"],
  verification_requests: [],
  escalation_recommendations: [],
  uncertainty_summary: "Limited institutional procedure detail for the court scene.",
  author_challenge_supported: true as const,
  next_step: "Correct the date conflict and add a source note for the technical claim.",
  provenance: {
    validator_version: LIBRARIAN_VALIDATOR_VERSION,
    normalization_version: LIBRARIAN_NORMALIZATION_VERSION,
    definition_hash: "0000000000000000000000000000000000000000000000000000000000000000",
  },
};

function baseFinding(overrides: Partial<LibrarianFinding>): LibrarianFinding {
  return {
    finding_id: "fixture-finding",
    category: "factual_accuracy",
    title: "Fixture finding",
    observation: "Synthetic observation.",
    manuscript_evidence: [
      { excerpt: "The archive ledger listed the treaty as signed in 1912.", locator: "Chapter 1" },
    ],
    confidence: "medium",
    severity: "moderate",
    accuracy_status: "probable_concern",
    research_impact: "Reader trust in period detail weakens.",
    story_impact: "Suspense still works if the date is clarified.",
    recommendation: "Align the date with the stated historical event or mark it as in-world fiction.",
    recommendation_type: "correct",
    preservation_note: "Keep the archive discovery tension.",
    contrary_evidence: [],
    uncertainty_note: LIBRARIAN_NO_CONTRARY_EVIDENCE_UNCERTAINTY_EXAMPLE,
    author_challenge_allowed: true,
    ...overrides,
  };
}

export const FIXTURE_ACCURATE_GEOGRAPHY = baseFinding({
  finding_id: "accurate-geography",
  category: "geography_and_setting",
  title: "Accurate harbor geography",
  accuracy_status: "accurate",
  severity: "informational",
  observation: "Harbor landmarks and travel time between quay and custom house are plausible.",
  manuscript_evidence: [
    { excerpt: "They walked from the North Quay to the custom house in under twenty minutes.", locator: "Chapter 3" },
  ],
  recommendation: "No change required.",
  recommendation_type: "preserve",
  research_impact: "Supports setting credibility.",
});

/** Alias kept for older test import names. */
export const FIXTURE_ACCURATE_COMMAND_CHAIN = FIXTURE_ACCURATE_GEOGRAPHY;

export const FIXTURE_HISTORICAL_DATE_CONFLICT = baseFinding({
  finding_id: "historical-date-conflict",
  category: "historical_context",
  title: "Conflicting treaty date",
  accuracy_status: "confirmed_error",
  severity: "major",
  confidence: "high",
  observation: "Chapter two dates the same treaty as both 1912 and 1919.",
  manuscript_evidence: [
    { excerpt: "The 1919 treaty still hung over every shipping berth.", locator: "Chapter 2" },
  ],
  recommendation: "Pick one historical date or make the conflict an intentional forgery beat.",
});

/** Alias kept for older test import names. */
export const FIXTURE_INCORRECT_RANK_AUTHORITY = FIXTURE_HISTORICAL_DATE_CONFLICT;

export const FIXTURE_PLAUSIBLE_UNUSUAL_GEOGRAPHY = baseFinding({
  finding_id: "plausible-unusual-geography",
  category: "geography_and_setting",
  title: "Unusual but defensible river crossing",
  accuracy_status: "plausible_but_unusual",
  severity: "minor",
  observation: "Crossing at the silt bar is rare but possible at low tide.",
  manuscript_evidence: [
    { excerpt: "At low tide they led the horses across the silt bar.", locator: "Chapter 8" },
  ],
  recommendation: "Add one line acknowledging tidal risk.",
  recommendation_type: "clarify",
});

export const FIXTURE_PLAUSIBLE_UNUSUAL_TACTIC = FIXTURE_PLAUSIBLE_UNUSUAL_GEOGRAPHY;

export const FIXTURE_INSUFFICIENT_CONTEXT = baseFinding({
  finding_id: "insufficient-context",
  category: "legal_and_institutional_claims",
  title: "Court procedure cannot be assessed",
  accuracy_status: "insufficient_evidence",
  severity: "informational",
  confidence: "low",
  observation: "The filing deadline claim lacks jurisdiction or statute context.",
  manuscript_evidence: [],
  research_impact: "Not assessed.",
  recommendation: "Provide the court scene or jurisdiction note.",
  recommendation_type: "verify",
  preservation_note: "Ambiguity may be intentional for suspense.",
});

export const FIXTURE_TERMINOLOGY_MISMATCH = baseFinding({
  finding_id: "terminology-mismatch",
  category: "terminology_and_nomenclature",
  title: "Anachronistic job title",
  accuracy_status: "probable_concern",
  observation: "Uses a modern job title in an early-twentieth-century office.",
  manuscript_evidence: [
    { excerpt: "The project manager signed the shipping manifest.", locator: "Chapter 6" },
  ],
  recommendation: "Use period-appropriate office nomenclature while keeping urgency.",
});

export const FIXTURE_COMMUNICATIONS_TERMINOLOGY = FIXTURE_TERMINOLOGY_MISMATCH;

export const FIXTURE_TIMELINE_CONFLICT = baseFinding({
  finding_id: "timeline-conflict",
  category: "timelines_and_chronology",
  title: "Impossible same-day transit",
  accuracy_status: "confirmed_error",
  severity: "major",
  confidence: "high",
  observation: "Characters travel between distant cities in a timeframe that ignores period transport.",
  manuscript_evidence: [
    { excerpt: "By dusk they were already presenting papers in the inland capital.", locator: "Chapter 9" },
  ],
  recommendation: "Extend the travel beat or change the departure time.",
});

export const FIXTURE_LOGISTICS_TIMING = FIXTURE_TIMELINE_CONFLICT;

export const FIXTURE_UNSUPPORTED_TECHNICAL_CLAIM = baseFinding({
  finding_id: "unsupported-technical-claim",
  category: "technical_and_scientific_claims",
  title: "Unsupported assay sensitivity claim",
  accuracy_status: "probable_concern",
  observation: "The lab detects a compound at an implausible order of magnitude without method detail.",
  manuscript_evidence: [
    { excerpt: "The assay caught parts-per-quadrillion from a single drop.", locator: "Chapter 10" },
  ],
  recommendation: "Lower the sensitivity claim or cite a method the author intends to support.",
  source_requirements: "Method note or period-accurate lab capability source.",
});

export const FIXTURE_HUMAN_PERFORMANCE = FIXTURE_UNSUPPORTED_TECHNICAL_CLAIM;

export const FIXTURE_UNSUPPORTED_LEGAL_CLAIM = baseFinding({
  finding_id: "unsupported-legal-claim",
  category: "legal_and_institutional_claims",
  title: "Agency power exceeds jurisdiction",
  accuracy_status: "probable_concern",
  observation: "A municipal clerk appears to issue a federal warrant without authority.",
  manuscript_evidence: [
    { excerpt: "The clerk stamped the federal warrant before lunch.", locator: "Chapter 4" },
  ],
  recommendation: "Shift the warrant to a federal officer or clarify an emergency exception.",
});

export const FIXTURE_EQUIPMENT_ROLE = FIXTURE_UNSUPPORTED_LEGAL_CLAIM;

export const FIXTURE_CONTRARY_EVIDENCE_NARROWS = baseFinding({
  finding_id: "contrary-evidence-narrows",
  category: "factual_accuracy",
  title: "Initial date concern narrowed",
  accuracy_status: "context_dependent",
  severity: "minor",
  observation: "An earlier date seemed wrong until a forgery subplot passage was found.",
  manuscript_evidence: [
    { excerpt: "He had swapped the ledger page during the night watch.", locator: "Chapter 7" },
  ],
  contrary_evidence: [
    { excerpt: "The treaty date looked wrong on the public copy.", locator: "Chapter 7" },
  ],
  recommendation: "Surface the forgery hint slightly earlier for clarity.",
  recommendation_type: "narrow",
});

export const FIXTURE_SOURCE_GAP = baseFinding({
  finding_id: "source-gap",
  category: "research_gaps_and_verification",
  title: "Missing source for technical claim",
  accuracy_status: "probable_concern",
  observation: "A technical certainty is asserted without any in-text or author source anchor.",
  manuscript_evidence: [
    { excerpt: "Everyone knew the dye formula was impossible to reverse-engineer.", locator: "Chapter 11" },
  ],
  recommendation: "Add a character-limited source beat or soften absolute certainty.",
  recommendation_type: "verify",
});

export const FIXTURE_SAFETY_GENERALIZED = FIXTURE_SOURCE_GAP;

export const FIXTURE_MISSING_EVIDENCE = baseFinding({
  finding_id: "missing-evidence",
  category: "source_supported_realism",
  title: "Unsupported archival claim",
  accuracy_status: "probable_concern",
  manuscript_evidence: [],
  recommendation: "Add a scene reference or downgrade to insufficient_evidence.",
});

export const FIXTURE_UNSUPPORTED_CONFIDENCE = baseFinding({
  finding_id: "unsupported-confidence",
  category: "source_supported_realism",
  title: "High-confidence source claim",
  accuracy_status: "probable_concern",
  confidence: "medium",
  severity: "critical",
  observation: "Source reliability is asserted without support.",
  manuscript_evidence: [
    { excerpt: "The archive never lied about shipping routes.", locator: "Chapter 2" },
  ],
  recommendation: "Lower confidence or add a specific provenance note.",
});

export const FIXTURE_OUTSIDE_DOMAIN = baseFinding({
  finding_id: "outside-domain",
  category: "technical_and_scientific_claims",
  title: "Surgical procedure accuracy",
  accuracy_status: "outside_expertise",
  severity: "informational",
  observation: "Field surgery depiction requires medical specialist review.",
  manuscript_evidence: [
    { excerpt: "He reset the bone and closed the wound in minutes.", locator: "Chapter 12" },
  ],
  escalation_expert: "medical_expert",
  recommendation: "Escalate to Medical Expert for treatment realism.",
  recommendation_type: "escalate",
  research_impact: "Medical credibility uncertain.",
});

export function buildValidLibrarianReview(
  overrides: Partial<LibrarianReview> = {},
): LibrarianReview {
  return {
    ...BASE_REVIEW_FIELDS,
    summary:
      "Strengths include credible geography anchors, but terminology concerns remain uncertain in places; preserve the archive discovery tension while verifying sources.",
    findings: [
      FIXTURE_ACCURATE_GEOGRAPHY,
      FIXTURE_TERMINOLOGY_MISMATCH,
      FIXTURE_CONTRARY_EVIDENCE_NARROWS,
    ],
    category_assessments: [
      {
        category: "geography_and_setting",
        status: "credible",
        confidence: "medium",
        strength_summary: "Harbor geography mostly plausible",
        concern_summary: "One unusual crossing",
        finding_count: 1,
        critical_count: 0,
        major_count: 0,
        verification_needed: false,
        evidence_coverage: "partial",
      },
    ],
    ...overrides,
    authoritative: false,
    schema: LIBRARIAN_REVIEW_SCHEMA,
  };
}

export function buildInvalidLibrarianReview(): LibrarianReview {
  return {
    ...BASE_REVIEW_FIELDS,
    summary: "Everything is wrong.",
    strengths: [],
    findings: [FIXTURE_MISSING_EVIDENCE, FIXTURE_UNSUPPORTED_CONFIDENCE],
    author_challenge_supported: true,
  };
}

export const LIBRARIAN_FIXTURES = {
  accurateGeography: FIXTURE_ACCURATE_GEOGRAPHY,
  accurateCommandChain: FIXTURE_ACCURATE_COMMAND_CHAIN,
  historicalDateConflict: FIXTURE_HISTORICAL_DATE_CONFLICT,
  incorrectRankAuthority: FIXTURE_INCORRECT_RANK_AUTHORITY,
  plausibleUnusualGeography: FIXTURE_PLAUSIBLE_UNUSUAL_GEOGRAPHY,
  plausibleUnusualTactic: FIXTURE_PLAUSIBLE_UNUSUAL_TACTIC,
  insufficientContext: FIXTURE_INSUFFICIENT_CONTEXT,
  terminologyMismatch: FIXTURE_TERMINOLOGY_MISMATCH,
  communicationsTerminology: FIXTURE_COMMUNICATIONS_TERMINOLOGY,
  timelineConflict: FIXTURE_TIMELINE_CONFLICT,
  logisticsTiming: FIXTURE_LOGISTICS_TIMING,
  unsupportedTechnicalClaim: FIXTURE_UNSUPPORTED_TECHNICAL_CLAIM,
  humanPerformance: FIXTURE_HUMAN_PERFORMANCE,
  unsupportedLegalClaim: FIXTURE_UNSUPPORTED_LEGAL_CLAIM,
  equipmentRole: FIXTURE_EQUIPMENT_ROLE,
  contraryEvidenceNarrows: FIXTURE_CONTRARY_EVIDENCE_NARROWS,
  sourceGap: FIXTURE_SOURCE_GAP,
  safetyGeneralized: FIXTURE_SAFETY_GENERALIZED,
  missingEvidence: FIXTURE_MISSING_EVIDENCE,
  unsupportedConfidence: FIXTURE_UNSUPPORTED_CONFIDENCE,
  outsideDomain: FIXTURE_OUTSIDE_DOMAIN,
  validReview: buildValidLibrarianReview(),
  invalidReview: buildInvalidLibrarianReview(),
} as const;
