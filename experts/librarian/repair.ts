/**
 * Deterministic Librarian repair — no provider / paid repair execution.
 *
 * Safe cleanups only: normalize + re-validate, soft-fill missing finding enums.
 * Structural failures are rejected.
 */

import {
  LIBRARIAN_ACCURACY_STATUSES,
  LIBRARIAN_CATEGORIES,
  LIBRARIAN_CATEGORY_ASSESSMENT_STATUSES,
  LIBRARIAN_CONFIDENCE_LEVELS,
  LIBRARIAN_ESCALATION_EXPERTS,
  LIBRARIAN_NEGATIVE_ACCURACY_STATUSES,
  LIBRARIAN_RECOMMENDATION_TYPES,
  LIBRARIAN_SEVERITY_LEVELS,
  type LibrarianAccuracyStatus,
  type LibrarianCategory,
  type LibrarianCategoryAssessment,
  type LibrarianCategoryAssessmentStatus,
  type LibrarianConfidence,
  type LibrarianEscalationExpert,
  type LibrarianFinding,
  type LibrarianRecommendationType,
  type LibrarianReview,
  type LibrarianSeverity,
  type LibrarianValidationResult,
} from "./contracts.ts";
import {
  LIBRARIAN_NO_CONTRARY_EVIDENCE_UNCERTAINTY_EXAMPLE,
  hasContraryEvidenceHandling,
} from "./output-schema.ts";
import { normalizeLibrarianReview } from "./normalization.ts";
import { validateLibrarianReview } from "./validation.ts";

export type LibrarianRepairDecision =
  | "no_repair_needed"
  | "deterministic_cleanup_allowed"
  | "reject_output";

export interface LibrarianRepairResult {
  decision: LibrarianRepairDecision;
  review: LibrarianReview;
  validation: LibrarianValidationResult;
  repairs_applied: string[];
}

const LIVE_DEFAULT_STRENGTH =
  "Research depiction remains reviewable within the supplied excerpt scope.";
const LIVE_DEFAULT_CONCLUSION =
  "Mixed research accuracy; see findings for scope-limited concerns.";

const DEFAULT_ACCURACY_STATUS: LibrarianAccuracyStatus = "insufficient_evidence";
const DEFAULT_CATEGORY: LibrarianCategory = "research_gaps_and_verification";
const DEFAULT_CONFIDENCE: LibrarianConfidence = "medium";
const DEFAULT_SEVERITY: LibrarianSeverity = "informational";
const DEFAULT_RECOMMENDATION_TYPE: LibrarianRecommendationType = "verify";
const DEFAULT_ASSESSMENT_STATUS: LibrarianCategoryAssessmentStatus = "mixed";

function isBlankEnumCandidate(value: unknown): boolean {
  if (value == null) return true;
  if (typeof value !== "string") return true;
  const trimmed = value.trim();
  return (
    trimmed.length === 0 ||
    trimmed === "undefined" ||
    trimmed === "null" ||
    trimmed === "None" ||
    trimmed === "none"
  );
}

function pickEnum<T extends string>(
  value: unknown,
  allowed: readonly T[],
  fallback: T,
): { value: T; softFilled: boolean } {
  if (isBlankEnumCandidate(value)) {
    return { value: fallback, softFilled: true };
  }
  const trimmed = String(value).trim() as T;
  if ((allowed as readonly string[]).includes(trimmed)) {
    return { value: trimmed, softFilled: false };
  }
  return { value: fallback, softFilled: true };
}

function nonEmptyText(value: unknown, fallback: string): { value: string; softFilled: boolean } {
  if (typeof value === "string" && value.trim() && value.trim() !== "undefined") {
    return { value: value.trim(), softFilled: false };
  }
  return { value: fallback, softFilled: true };
}

/**
 * Soft-fill missing/invalid finding enums and required text fields so live
 * Execute does not hard-fail on model omissions (e.g. accuracy_status undefined).
 */
export function softFillLibrarianFinding(
  raw: unknown,
  index: number,
): { finding: LibrarianFinding | null; softFilled: boolean } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { finding: null, softFilled: false };
  }
  const record = raw as Record<string, unknown>;
  let softFilled = false;

  const category = pickEnum(record.category, LIBRARIAN_CATEGORIES, DEFAULT_CATEGORY);
  const accuracy = pickEnum(
    record.accuracy_status,
    LIBRARIAN_ACCURACY_STATUSES,
    DEFAULT_ACCURACY_STATUS,
  );
  const confidence = pickEnum(
    record.confidence,
    LIBRARIAN_CONFIDENCE_LEVELS,
    DEFAULT_CONFIDENCE,
  );
  const severity = pickEnum(record.severity, LIBRARIAN_SEVERITY_LEVELS, DEFAULT_SEVERITY);
  const recommendationType = pickEnum(
    record.recommendation_type,
    LIBRARIAN_RECOMMENDATION_TYPES,
    DEFAULT_RECOMMENDATION_TYPE,
  );
  softFilled =
    category.softFilled ||
    accuracy.softFilled ||
    confidence.softFilled ||
    severity.softFilled ||
    recommendationType.softFilled;

  const title = nonEmptyText(record.title, `Research finding ${index + 1}`);
  const observation = nonEmptyText(
    record.observation,
    "Model omitted a complete observation; treat this finding as provisional.",
  );
  const recommendation = nonEmptyText(
    record.recommendation,
    "Verify the claim against a reliable source or soften absolute wording.",
  );
  const researchImpact = nonEmptyText(
    record.research_impact,
    "Research credibility uncertain until the claim is verified.",
  );
  const storyImpact = nonEmptyText(
    record.story_impact,
    "Story impact is unclear from the incomplete model finding.",
  );
  const preservationNote = nonEmptyText(
    record.preservation_note,
    "Preserve dramatic intent while verifying factual anchors.",
  );
  softFilled =
    softFilled ||
    title.softFilled ||
    observation.softFilled ||
    recommendation.softFilled ||
    researchImpact.softFilled ||
    storyImpact.softFilled ||
    preservationNote.softFilled;

  const findingId =
    typeof record.finding_id === "string" && record.finding_id.trim()
      ? record.finding_id.trim()
      : `${category.value}:softfill:${index + 1}`;
  if (!(typeof record.finding_id === "string" && record.finding_id.trim())) {
    softFilled = true;
  }

  let escalationExpert: LibrarianEscalationExpert | undefined;
  if (!isBlankEnumCandidate(record.escalation_expert)) {
    const picked = pickEnum(
      record.escalation_expert,
      LIBRARIAN_ESCALATION_EXPERTS,
      "legal_expert",
    );
    if (!picked.softFilled) {
      escalationExpert = picked.value;
    } else {
      softFilled = true;
    }
  }
  if (accuracy.value === "outside_expertise" && !escalationExpert) {
    escalationExpert = "legal_expert";
    softFilled = true;
  }

  const manuscriptEvidence = Array.isArray(record.manuscript_evidence)
    ? (record.manuscript_evidence as LibrarianFinding["manuscript_evidence"])
    : [];
  if (!Array.isArray(record.manuscript_evidence)) {
    softFilled = true;
  }

  const finding: LibrarianFinding = {
    finding_id: findingId,
    category: category.value,
    title: title.value,
    observation: observation.value,
    manuscript_evidence: manuscriptEvidence,
    contrary_evidence: Array.isArray(record.contrary_evidence)
      ? (record.contrary_evidence as LibrarianFinding["contrary_evidence"])
      : undefined,
    evidence_location:
      typeof record.evidence_location === "string" && record.evidence_location.trim()
        ? record.evidence_location.trim()
        : undefined,
    confidence: confidence.value,
    severity: severity.value,
    accuracy_status: accuracy.value,
    research_impact: researchImpact.value,
    story_impact: storyImpact.value,
    recommendation: recommendation.value,
    recommendation_type: recommendationType.value,
    preservation_note: preservationNote.value,
    escalation_expert: escalationExpert,
    author_challenge_allowed: true,
    uncertainty_note:
      typeof record.uncertainty_note === "string" && record.uncertainty_note.trim()
        ? record.uncertainty_note.trim()
        : undefined,
    source_requirements:
      typeof record.source_requirements === "string" && record.source_requirements.trim()
        ? record.source_requirements.trim()
        : undefined,
    // Proposed fixes (Amendment 004). Kept through soft fill so the author can pick them.
    suggested_alternatives: Array.isArray(record.suggested_alternatives)
      ? (record.suggested_alternatives as unknown[])
          .filter((alt): alt is string => typeof alt === "string" && Boolean(alt.trim()))
          .map((alt) => alt.trim().replace(/\s*[\u2013\u2014]\s*/g, ", "))
          .slice(0, 3)
      : undefined,
  };

  if (
    (LIBRARIAN_NEGATIVE_ACCURACY_STATUSES as readonly string[]).includes(finding.accuracy_status) &&
    !hasContraryEvidenceHandling({
      contrary_evidence: finding.contrary_evidence,
      uncertainty_note: finding.uncertainty_note,
    })
  ) {
    finding.contrary_evidence = [];
    finding.uncertainty_note = LIBRARIAN_NO_CONTRARY_EVIDENCE_UNCERTAINTY_EXAMPLE;
    softFilled = true;
  }

  if (record.author_challenge_allowed !== true) {
    softFilled = true;
  }

  return { finding, softFilled };
}

export function softFillLibrarianFindings(rawFindings: unknown): {
  findings: LibrarianFinding[];
  softFilled: boolean;
} {
  if (!Array.isArray(rawFindings)) {
    return { findings: [], softFilled: true };
  }
  const findings: LibrarianFinding[] = [];
  let softFilled = false;
  rawFindings.forEach((item, index) => {
    const result = softFillLibrarianFinding(item, index);
    if (!result.finding) {
      softFilled = true;
      return;
    }
    findings.push(result.finding);
    if (result.softFilled) softFilled = true;
  });
  return { findings, softFilled };
}

export function softFillLibrarianCategoryAssessments(rawAssessments: unknown): {
  assessments: LibrarianCategoryAssessment[];
  softFilled: boolean;
} {
  if (!Array.isArray(rawAssessments)) {
    return { assessments: [], softFilled: false };
  }
  let softFilled = false;
  const assessments: LibrarianCategoryAssessment[] = [];
  for (const item of rawAssessments) {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      softFilled = true;
      continue;
    }
    const record = item as Record<string, unknown>;
    const category = pickEnum(record.category, LIBRARIAN_CATEGORIES, DEFAULT_CATEGORY);
    const status = pickEnum(
      record.status,
      LIBRARIAN_CATEGORY_ASSESSMENT_STATUSES,
      DEFAULT_ASSESSMENT_STATUS,
    );
    const confidence = pickEnum(
      record.confidence,
      LIBRARIAN_CONFIDENCE_LEVELS,
      DEFAULT_CONFIDENCE,
    );
    softFilled = softFilled || category.softFilled || status.softFilled || confidence.softFilled;
    assessments.push({
      category: category.value,
      status: status.value,
      confidence: confidence.value,
      strength_summary:
        typeof record.strength_summary === "string" ? record.strength_summary : "",
      concern_summary:
        typeof record.concern_summary === "string" ? record.concern_summary : "",
      finding_count: typeof record.finding_count === "number" ? record.finding_count : 0,
      critical_count: typeof record.critical_count === "number" ? record.critical_count : 0,
      major_count: typeof record.major_count === "number" ? record.major_count : 0,
      verification_needed: Boolean(record.verification_needed),
      evidence_coverage:
        typeof record.evidence_coverage === "string" && record.evidence_coverage.trim()
          ? record.evidence_coverage.trim()
          : "partial",
    });
  }
  return { assessments, softFilled };
}

function softCleanup(review: LibrarianReview): {
  review: LibrarianReview;
  repairs_applied: string[];
} {
  const repairs_applied: string[] = [];
  let working: LibrarianReview = { ...review };

  const strengths = Array.isArray(working.strengths)
    ? working.strengths.filter((item) => typeof item === "string" && item.trim())
    : [];
  if (strengths.length === 0) {
    working = { ...working, strengths: [LIVE_DEFAULT_STRENGTH] };
    repairs_applied.push("filled_empty_strengths");
  } else if (strengths.length !== (working.strengths?.length ?? 0)) {
    working = { ...working, strengths };
    repairs_applied.push("filtered_strengths");
  }

  const overall = working.overall_accuracy_assessment ?? {
    conclusion: "",
    confidence: "medium" as const,
    primary_strengths: [] as string[],
    primary_concerns: [] as string[],
    preservation_priorities: [] as string[],
  };
  const primaryStrengths = Array.isArray(overall.primary_strengths)
    ? overall.primary_strengths.filter((item) => typeof item === "string")
    : [];
  const primaryConcerns = Array.isArray(overall.primary_concerns)
    ? overall.primary_concerns.filter((item) => typeof item === "string")
    : [];
  const preservationPriorities = Array.isArray(overall.preservation_priorities)
    ? overall.preservation_priorities.filter((item) => typeof item === "string")
    : [];
  const conclusion =
    typeof overall.conclusion === "string" && overall.conclusion.trim()
      ? overall.conclusion
      : LIVE_DEFAULT_CONCLUSION;
  if (
    conclusion !== overall.conclusion ||
    !Array.isArray(overall.primary_strengths) ||
    !Array.isArray(overall.primary_concerns) ||
    !Array.isArray(overall.preservation_priorities)
  ) {
    repairs_applied.push("coerced_overall_accuracy_fields");
  }
  working = {
    ...working,
    overall_accuracy_assessment: {
      conclusion,
      confidence:
        overall.confidence === "high" ||
        overall.confidence === "medium" ||
        overall.confidence === "low"
          ? overall.confidence
          : "medium",
      primary_strengths:
        primaryStrengths.length > 0 ? primaryStrengths : [LIVE_DEFAULT_STRENGTH],
      primary_concerns: primaryConcerns,
      preservation_priorities: preservationPriorities,
    },
  };

  if (!(typeof working.summary === "string" && working.summary.trim())) {
    working = {
      ...working,
      summary: "Librarian draft completed with limited summary coverage; see findings.",
    };
    repairs_applied.push("filled_empty_summary");
  }
  if (!(typeof working.next_step === "string" && working.next_step.trim())) {
    working = {
      ...working,
      next_step: "Review findings and re-run with a tighter chapter/scene scope if needed.",
    };
    repairs_applied.push("filled_empty_next_step");
  }

  const filledFindings = softFillLibrarianFindings(working.findings);
  const filledAssessments = softFillLibrarianCategoryAssessments(
    working.category_assessments,
  );
  if (filledFindings.softFilled) {
    repairs_applied.push("soft_filled_finding_enums");
  }
  if (filledAssessments.softFilled) {
    repairs_applied.push("soft_filled_category_assessment_enums");
  }
  working = {
    ...working,
    findings: filledFindings.findings,
    category_assessments: filledAssessments.assessments,
    review_status:
      filledFindings.softFilled || filledAssessments.softFilled
        ? "partial"
        : working.review_status,
  };

  const normalized = normalizeLibrarianReview(working);

  if (JSON.stringify(normalized.findings) !== JSON.stringify(working.findings ?? [])) {
    repairs_applied.push("normalized_findings");
  }
  if (normalized.summary !== (working.summary ?? "").trim()) {
    repairs_applied.push("trimmed_summary");
  }
  if (normalized.authoritative !== false) {
    repairs_applied.push("forced_non_authoritative");
  }
  if (review.authoritative !== false) {
    repairs_applied.push("cleared_authoritative_flag");
  }

  return {
    review: {
      ...normalized,
      authoritative: false,
    },
    repairs_applied: [...new Set(repairs_applied)],
  };
}

/** Apply deterministic cleanup and re-validate. Never calls a provider. */
export function repairLibrarianReview(
  review: LibrarianReview,
  options?: { expectedDefinitionHash?: string },
): LibrarianRepairResult {
  const initial = validateLibrarianReview(review, options);
  if (initial.ok) {
    return {
      decision: "no_repair_needed",
      review: normalizeLibrarianReview(review),
      validation: initial,
      repairs_applied: [],
    };
  }

  const cleaned = softCleanup(review);
  const validation = validateLibrarianReview(cleaned.review, options);
  if (validation.ok) {
    return {
      decision: "deterministic_cleanup_allowed",
      review: cleaned.review,
      validation,
      repairs_applied: cleaned.repairs_applied,
    };
  }

  return {
    decision: "reject_output",
    review: cleaned.review,
    validation,
    repairs_applied: cleaned.repairs_applied,
  };
}

export function classifyLibrarianRepairNeed(
  review: LibrarianReview,
  options?: { expectedDefinitionHash?: string },
): LibrarianRepairDecision {
  return repairLibrarianReview(review, options).decision;
}
