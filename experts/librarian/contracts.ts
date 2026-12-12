/**
 * Librarian review output contract (Slice — certified / Expert Team selectable).
 * Live Execute Expert is hard-capped (≤$2) and non-authoritative.
 */

export const LIBRARIAN_KEY = "librarian" as const;

export const LIBRARIAN_DISPLAY_NAME = "Librarian" as const;

export const LIBRARIAN_VERSION = "v1.0.0-certified" as const;

export const LIBRARIAN_DEFINITION_VERSION = "librarian_review@v1-certified" as const;

export const LIBRARIAN_REVIEW_SCHEMA = "librarian_research_review@v1-certified" as const;

export const LIBRARIAN_CATEGORIES = [
  "factual_accuracy",
  "historical_context",
  "geography_and_setting",
  "timelines_and_chronology",
  "legal_and_institutional_claims",
  "technical_and_scientific_claims",
  "terminology_and_nomenclature",
  "source_supported_realism",
  "research_gaps_and_verification",
  "overall_research_accuracy",
] as const;

export type LibrarianCategory = (typeof LIBRARIAN_CATEGORIES)[number];

export const LIBRARIAN_CONFIDENCE_LEVELS = ["high", "medium", "low"] as const;

export type LibrarianConfidence = (typeof LIBRARIAN_CONFIDENCE_LEVELS)[number];

export const LIBRARIAN_SEVERITY_LEVELS = [
  "critical",
  "major",
  "moderate",
  "minor",
  "informational",
] as const;

export type LibrarianSeverity = (typeof LIBRARIAN_SEVERITY_LEVELS)[number];

export const LIBRARIAN_ACCURACY_STATUSES = [
  "confirmed_error",
  "probable_concern",
  "context_dependent",
  "plausible_but_unusual",
  "accurate",
  "insufficient_evidence",
  "outside_expertise",
] as const;

export type LibrarianAccuracyStatus = (typeof LIBRARIAN_ACCURACY_STATUSES)[number];

export const LIBRARIAN_RECOMMENDATION_TYPES = [
  "correct",
  "clarify",
  "narrow",
  "verify",
  "preserve",
  "escalate",
  "no_change",
] as const;

export type LibrarianRecommendationType =
  (typeof LIBRARIAN_RECOMMENDATION_TYPES)[number];

export const LIBRARIAN_CATEGORY_ASSESSMENT_STATUSES = [
  "strong",
  "credible",
  "mixed",
  "weak",
  "insufficient_evidence",
  "not_applicable",
] as const;

export type LibrarianCategoryAssessmentStatus =
  (typeof LIBRARIAN_CATEGORY_ASSESSMENT_STATUSES)[number];

export const LIBRARIAN_REVIEW_STATUSES = [
  "complete",
  "partial",
  "insufficient_evidence",
  "aborted",
] as const;

export type LibrarianReviewStatus = (typeof LIBRARIAN_REVIEW_STATUSES)[number];

export const LIBRARIAN_REVIEW_SCOPES = [
  "full_manuscript",
  "sample",
  "chapter_set",
  "scene",
] as const;

export type LibrarianReviewScope = (typeof LIBRARIAN_REVIEW_SCOPES)[number];

export const LIBRARIAN_CHALLENGE_OUTCOMES = [
  "upheld",
  "narrowed",
  "withdrawn",
  "replaced",
  "escalated",
  "requires_human_judgment",
] as const;

export type LibrarianChallengeOutcome = (typeof LIBRARIAN_CHALLENGE_OUTCOMES)[number];

/** Domain specialists the Librarian may escalate to (never self). */
export const LIBRARIAN_ESCALATION_EXPERTS = [
  "military_expert",
  "medical_expert",
  "psychologist",
  "legal_expert",
  "police_expert",
  "intelligence_expert",
] as const;

export type LibrarianEscalationExpert = (typeof LIBRARIAN_ESCALATION_EXPERTS)[number];

/** Maximum words allowed in a single manuscript evidence excerpt. */
export const LIBRARIAN_MAX_EVIDENCE_EXCERPT_WORDS = 80;

/** Negative accuracy statuses require full evidence-backed fields. */
export const LIBRARIAN_NEGATIVE_ACCURACY_STATUSES: readonly LibrarianAccuracyStatus[] = [
  "confirmed_error",
  "probable_concern",
  "context_dependent",
  "plausible_but_unusual",
];

export interface LibrarianEvidenceRecord {
  excerpt: string;
  locator?: string;
  verification_note?: string;
}

export interface LibrarianFinding {
  finding_id: string;
  category: LibrarianCategory;
  title: string;
  observation: string;
  manuscript_evidence: LibrarianEvidenceRecord[];
  contrary_evidence?: LibrarianEvidenceRecord[];
  evidence_location?: string;
  confidence: LibrarianConfidence;
  severity: LibrarianSeverity;
  accuracy_status: LibrarianAccuracyStatus;
  research_impact: string;
  story_impact: string;
  recommendation: string;
  recommendation_type: LibrarianRecommendationType;
  preservation_note: string;
  escalation_expert?: LibrarianEscalationExpert;
  author_challenge_allowed: true;
  score_impact?: number;
  uncertainty_note?: string;
  source_requirements?: string;
  /**
   * Constitution Amendment 004: one or two drop-in rewrites of the quoted
   * manuscript_evidence excerpt, or a single "Note: ..." line when the fix is
   * research or a decision rather than new wording.
   */
  suggested_alternatives?: string[];
}

export interface LibrarianCategoryAssessment {
  category: LibrarianCategory;
  status: LibrarianCategoryAssessmentStatus;
  confidence: LibrarianConfidence;
  strength_summary: string;
  concern_summary: string;
  finding_count: number;
  critical_count: number;
  major_count: number;
  verification_needed: boolean;
  evidence_coverage: string;
  score?: number;
}

export interface LibrarianOverallAccuracyAssessment {
  conclusion: string;
  confidence: LibrarianConfidence;
  primary_strengths: string[];
  primary_concerns: string[];
  preservation_priorities: string[];
}

export interface LibrarianProvenance {
  validator_version: string;
  normalization_version: string;
  definition_hash: string;
}

export interface LibrarianReview {
  schema: typeof LIBRARIAN_REVIEW_SCHEMA;
  expert_key: typeof LIBRARIAN_KEY;
  expert_version: typeof LIBRARIAN_VERSION;
  definition_hash: string;
  manuscript_id: string;
  manuscript_version_id: string;
  content_hash: string;
  review_scope: LibrarianReviewScope;
  review_status: LibrarianReviewStatus;
  /** Draft Execute Expert path never produces authoritative reviews. */
  authoritative: false;
  summary: string;
  strengths: string[];
  findings: LibrarianFinding[];
  category_assessments: LibrarianCategoryAssessment[];
  overall_accuracy_assessment: LibrarianOverallAccuracyAssessment;
  critical_issues: string[];
  priority_actions: string[];
  verification_requests: string[];
  escalation_recommendations: string[];
  uncertainty_summary: string;
  author_challenge_supported: true;
  next_step: string;
  provenance: LibrarianProvenance;
  scoring_version?: string;
  /** Excluded from deterministic hash comparison when present. */
  generated_at?: string;
}

export interface LibrarianValidationResult {
  ok: boolean;
  errors: string[];
}

export interface LibrarianPublishedDraft {
  ok: true;
  rpc_name: "publish_librarian_review_draft";
  authoritative: false;
  review: LibrarianReview;
}
