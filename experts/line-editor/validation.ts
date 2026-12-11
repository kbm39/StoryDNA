/**
 * Deterministic Line Editor review validation — fail-closed, no model repair.
 */

import {
  LINE_CONFIDENCE_LEVELS,
  LINE_EDITOR_KEY,
  LINE_EDITOR_MAX_EVIDENCE_EXCERPT_WORDS,
  LINE_EDITOR_REVIEW_SCHEMA,
  LINE_EDITOR_VERSION,
  LINE_ISSUE_TYPES,
  LINE_PRIORITY_LEVELS,
  LINE_RECOMMENDATION_TYPES,
  LINE_REVIEW_STATUSES,
  LINE_SEVERITY_LEVELS,
  type LineEditorFinding,
  type LineEditorReview,
  type LineEditorValidationResult,
} from "./contracts.ts";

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

function validateFinding(finding: LineEditorFinding, index: number, errors: string[]): void {
  const prefix = `findings[${index}]`;

  if (!finding.finding_id?.trim()) {
    errors.push(`${prefix}: finding_id is required`);
  }

  pushEnumError(errors, `${prefix}.issue_type`, finding.issue_type, [...LINE_ISSUE_TYPES, "other"]);
  pushEnumError(errors, `${prefix}.severity`, finding.severity, LINE_SEVERITY_LEVELS);
  pushEnumError(errors, `${prefix}.confidence`, finding.confidence, LINE_CONFIDENCE_LEVELS);
  pushEnumError(
    errors,
    `${prefix}.recommendation_type`,
    finding.recommendation_type,
    LINE_RECOMMENDATION_TYPES,
  );

  if (!finding.title?.trim()) errors.push(`${prefix}: title is required`);
  if (!finding.observation?.trim()) errors.push(`${prefix}: observation is required`);
  if (!finding.recommendation?.trim()) errors.push(`${prefix}: recommendation is required`);

  const alternatives = finding.suggested_alternatives ?? [];
  if (!Array.isArray(alternatives) || alternatives.length === 0) {
    errors.push(`${prefix}: suggested_alternatives must include at least one concrete rewrite or fix`);
  } else {
    for (const [altIndex, alternative] of alternatives.entries()) {
      if (typeof alternative !== "string" || !alternative.trim()) {
        errors.push(`${prefix}.suggested_alternatives[${altIndex}]: must be a non-empty string`);
      }
    }
  }

  if (finding.author_challenge_allowed !== true) {
    errors.push(`${prefix}: author_challenge_allowed must be true`);
  }

  if (!Number.isInteger(finding.priority_rank) || finding.priority_rank < 1) {
    errors.push(`${prefix}: priority_rank must be a positive integer`);
  }

  if (MATERIAL_SEVERITIES.has(finding.severity)) {
    if (!finding.manuscript_evidence?.length) {
      errors.push(`${prefix}: material finding requires manuscript_evidence`);
    }
    if (!finding.success_criterion?.trim()) {
      errors.push(`${prefix}: material finding requires success_criterion`);
    }
  }

  for (const [evidenceIndex, evidence] of (finding.manuscript_evidence ?? []).entries()) {
    const words = countWords(evidence.excerpt ?? "");
    if (!evidence.excerpt?.trim()) {
      errors.push(`${prefix}.manuscript_evidence[${evidenceIndex}]: excerpt is required`);
    }
    if (words > LINE_EDITOR_MAX_EVIDENCE_EXCERPT_WORDS) {
      errors.push(
        `${prefix}.manuscript_evidence[${evidenceIndex}]: excerpt exceeds ${LINE_EDITOR_MAX_EVIDENCE_EXCERPT_WORDS} words`,
      );
    }
  }

  const combined = [
    finding.title,
    finding.observation,
    finding.recommendation,
    ...(finding.suggested_alternatives ?? []),
  ].join(" ");
  if (LETTER_GRADE_PATTERN.test(combined)) {
    errors.push(`${prefix}: letter grade language is not permitted`);
  }
  if (ACQUISITION_PATTERN.test(combined)) {
    errors.push(`${prefix}: commercial acquisition language is not permitted`);
  }
}

export function validateLineEditorReview(
  review: LineEditorReview,
  options?: { expectedDefinitionHash?: string },
): LineEditorValidationResult {
  const errors: string[] = [];

  if (review.schema !== LINE_EDITOR_REVIEW_SCHEMA) {
    errors.push(`schema must be ${LINE_EDITOR_REVIEW_SCHEMA}`);
  }
  if (review.expert_key !== LINE_EDITOR_KEY) {
    errors.push(`expert_key must be ${LINE_EDITOR_KEY}`);
  }
  if (review.expert_version !== LINE_EDITOR_VERSION) {
    errors.push(`expert_version must be ${LINE_EDITOR_VERSION}`);
  }
  if (review.authoritative !== false) {
    errors.push("authoritative must be false for Line Editor draft reviews");
  }
  if (options?.expectedDefinitionHash && review.definition_hash !== options.expectedDefinitionHash) {
    errors.push("definition_hash does not match expected Line Editor runtime hash");
  }
  if (!review.manuscript_id?.trim()) errors.push("manuscript_id is required");
  if (!review.manuscript_version_id?.trim()) errors.push("manuscript_version_id is required");
  if (!/^[0-9a-f]{64}$/.test(review.content_hash ?? "")) {
    errors.push("content_hash must be a 64-character lowercase hex sha256");
  }

  pushEnumError(errors, "review_status", review.review_status, LINE_REVIEW_STATUSES);
  pushEnumError(errors, "priority", review.priority, LINE_PRIORITY_LEVELS);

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
    if (review.intake_brief_entry_count > 0 && (review.findings?.length ?? 0) === 0) {
      errors.push("complete reviews derived from intake must include findings");
    }
  }

  return { ok: errors.length === 0, errors };
}
