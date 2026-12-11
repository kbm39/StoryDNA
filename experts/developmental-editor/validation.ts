/**
 * Deterministic Developmental Editor review validation — fail-closed, no model repair.
 */

import {
  DEVELOPMENTAL_CONFIDENCE_LEVELS,
  DEVELOPMENTAL_EDITOR_KEY,
  DEVELOPMENTAL_EDITOR_MAX_EVIDENCE_EXCERPT_WORDS,
  DEVELOPMENTAL_EDITOR_REVIEW_SCHEMA,
  DEVELOPMENTAL_EDITOR_VERSION,
  DEVELOPMENTAL_ISSUE_TYPES,
  DEVELOPMENTAL_PRIORITY_LEVELS,
  DEVELOPMENTAL_RECOMMENDATION_TYPES,
  DEVELOPMENTAL_REVIEW_STATUSES,
  DEVELOPMENTAL_SEVERITY_LEVELS,
  type DevelopmentalEditorFinding,
  type DevelopmentalEditorReview,
  type DevelopmentalEditorValidationResult,
} from "./contracts.ts";
import { coerceManuscriptEvidenceRecords } from "./normalization.ts";

const LETTER_GRADE_PATTERN =
  /\b(?:[Gg]rade:?\s*[A-F][+-]?(?![a-z])|[A-F][+-]?\s+[Gg]rade\b|[Ll]etter\s*[Gg]rade|[A-F][+-]\s*(?:[Aa]verage|[Ss]core))/; // letter must be a capital so "a score" is not a grade

/** Commercial acquisition language — avoid bare "pass" (collides with "revision pass"). */
const ACQUISITION_PATTERN =
  /\b(?:editorial\s+pass|pass\s+on\s+(?:this|the|acquisition)|revise\s*&\s*resubmit|\br&r\b|acquisition|offer\s+representation|not\s+for\s+us)\b/i;

const MATERIAL_SEVERITIES = new Set(["critical", "high", "medium"]);

function countWords(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

function pushEnumError(
  errors: string[],
  label: string,
  value: string,
  allowed: readonly string[],
): void {
  if (!(allowed as readonly string[]).includes(value)) {
    errors.push(`${label}: unsupported value "${value}"`);
  }
}

function validateFinding(
  finding: DevelopmentalEditorFinding,
  index: number,
  errors: string[],
): void {
  const prefix = `findings[${index}]`;

  if (!finding.finding_id?.trim()) {
    errors.push(`${prefix}: finding_id is required`);
  }

  pushEnumError(
    errors,
    `${prefix}.issue_type`,
    finding.issue_type,
    [...DEVELOPMENTAL_ISSUE_TYPES, "other"],
  );
  pushEnumError(errors, `${prefix}.severity`, finding.severity, DEVELOPMENTAL_SEVERITY_LEVELS);
  pushEnumError(
    errors,
    `${prefix}.confidence`,
    finding.confidence,
    DEVELOPMENTAL_CONFIDENCE_LEVELS,
  );
  pushEnumError(
    errors,
    `${prefix}.recommendation_type`,
    finding.recommendation_type,
    DEVELOPMENTAL_RECOMMENDATION_TYPES,
  );

  if (!finding.title?.trim()) errors.push(`${prefix}: title is required`);
  if (!finding.observation?.trim()) errors.push(`${prefix}: observation is required`);
  if (!finding.recommendation?.trim()) errors.push(`${prefix}: recommendation is required`);

  if (finding.author_challenge_allowed !== true) {
    errors.push(`${prefix}: author_challenge_allowed must be true`);
  }

  if (!Number.isInteger(finding.priority_rank) || finding.priority_rank < 1) {
    errors.push(`${prefix}: priority_rank must be a positive integer`);
  }

  const manuscriptEvidence = coerceManuscriptEvidenceRecords(finding.manuscript_evidence);

  if (MATERIAL_SEVERITIES.has(finding.severity)) {
    if (manuscriptEvidence.length === 0) {
      errors.push(`${prefix}: material finding requires manuscript_evidence`);
    }
    if (!finding.success_criterion?.trim()) {
      errors.push(`${prefix}: material finding requires success_criterion`);
    }
  }

  for (const [evidenceIndex, evidence] of manuscriptEvidence.entries()) {
    const words = countWords(evidence.excerpt ?? "");
    if (!evidence.excerpt?.trim()) {
      errors.push(`${prefix}.manuscript_evidence[${evidenceIndex}]: excerpt is required`);
    }
    if (words > DEVELOPMENTAL_EDITOR_MAX_EVIDENCE_EXCERPT_WORDS) {
      errors.push(
        `${prefix}.manuscript_evidence[${evidenceIndex}]: excerpt exceeds ${DEVELOPMENTAL_EDITOR_MAX_EVIDENCE_EXCERPT_WORDS} words`,
      );
    }
  }

  const combined = [finding.title, finding.observation, finding.recommendation].join(" ");
  if (LETTER_GRADE_PATTERN.test(combined)) {
    errors.push(`${prefix}: letter grade language is not permitted`);
  }
  if (ACQUISITION_PATTERN.test(combined)) {
    errors.push(`${prefix}: commercial acquisition language is not permitted`);
  }
}

export function validateDevelopmentalEditorReview(
  review: DevelopmentalEditorReview,
  options?: { expectedDefinitionHash?: string },
): DevelopmentalEditorValidationResult {
  const errors: string[] = [];

  if (review.schema !== DEVELOPMENTAL_EDITOR_REVIEW_SCHEMA) {
    errors.push(`schema must be ${DEVELOPMENTAL_EDITOR_REVIEW_SCHEMA}`);
  }
  if (review.expert_key !== DEVELOPMENTAL_EDITOR_KEY) {
    errors.push(`expert_key must be ${DEVELOPMENTAL_EDITOR_KEY}`);
  }
  if (review.expert_version !== DEVELOPMENTAL_EDITOR_VERSION) {
    errors.push(`expert_version must be ${DEVELOPMENTAL_EDITOR_VERSION}`);
  }
  if (review.authoritative !== false) {
    errors.push("authoritative must be false for Developmental Editor draft reviews");
  }
  if (options?.expectedDefinitionHash && review.definition_hash !== options.expectedDefinitionHash) {
    errors.push("definition_hash does not match expected Developmental Editor runtime hash");
  }
  if (!review.manuscript_id?.trim()) errors.push("manuscript_id is required");
  if (!review.manuscript_version_id?.trim()) errors.push("manuscript_version_id is required");
  if (!/^[0-9a-f]{64}$/.test(review.content_hash ?? "")) {
    errors.push("content_hash must be a 64-character lowercase hex sha256");
  }

  pushEnumError(errors, "review_status", review.review_status, DEVELOPMENTAL_REVIEW_STATUSES);
  pushEnumError(errors, "priority", review.priority, DEVELOPMENTAL_PRIORITY_LEVELS);

  if (!review.summary?.trim()) errors.push("summary is required");
  if (!Array.isArray(review.strengths) || review.strengths.length === 0) {
    errors.push("strengths must be a non-empty array");
  }
  if (!review.next_step?.trim()) errors.push("next_step is required");
  if (review.author_challenge_supported !== true) {
    errors.push("author_challenge_supported must be true");
  }
  if (!Number.isInteger(review.intake_brief_entry_count) || review.intake_brief_entry_count < 0) {
    errors.push("intake_brief_entry_count must be a non-negative integer");
  }

  if (
    LETTER_GRADE_PATTERN.test(review.summary) ||
    review.priority_actions.some((item) => LETTER_GRADE_PATTERN.test(item))
  ) {
    errors.push("review must not include letter grades");
  }
  if (ACQUISITION_PATTERN.test(review.summary)) {
    errors.push("review summary must not include commercial acquisition language");
  }

  for (const [index, finding] of (review.findings ?? []).entries()) {
    validateFinding(finding, index, errors);
  }

  if ((review.findings?.length ?? 0) !== review.intake_brief_entry_count && review.review_status === "complete") {
    // Allow mismatch only when partial/intake; complete reviews should mirror intake count.
    if (review.intake_brief_entry_count > 0 && (review.findings?.length ?? 0) === 0) {
      errors.push("complete reviews derived from intake must include findings");
    }
  }

  return { ok: errors.length === 0, errors };
}
