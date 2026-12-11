/**
 * Deterministic Line Editor review normalization — safe transforms only.
 */

import {
  LINE_EDITOR_MAX_EVIDENCE_EXCERPT_WORDS,
  LINE_PRIORITY_LEVELS,
  LINE_SEVERITY_LEVELS,
  type LineEditorFinding,
  type LineEditorReview,
  type LinePriority,
  type LineSeverity,
  LINE_ISSUE_TYPES,
  LINE_CONFIDENCE_LEVELS,
  LINE_RECOMMENDATION_TYPES,
} from "./contracts.ts";

const SEVERITY_RANK: Record<LineSeverity, number> = {
  critical: 0,
  high: 1,
  medium: 2,
  low: 3,
  informational: 4,
};

/** Trim model text defensively: models sometimes omit a field or send a number. */
function trim(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return "";
}

function truncateExcerpt(excerpt: unknown): string {
  const words = trim(excerpt).split(/\s+/).filter(Boolean);
  if (words.length <= LINE_EDITOR_MAX_EVIDENCE_EXCERPT_WORDS) {
    return words.join(" ");
  }
  return words.slice(0, LINE_EDITOR_MAX_EVIDENCE_EXCERPT_WORDS).join(" ");
}

const ISSUE_TYPE_ALIASES: Record<string, string> = {
  "word economy": "word_economy",
  wordiness: "word_economy",
  economy: "word_economy",
  cuts: "word_economy",
  "show vs tell": "show_versus_tell",
  "show versus tell": "show_versus_tell",
  telling: "show_versus_tell",
  sentence: "rhythm",
  cadence: "rhythm",
  flow: "clarity",
  style: "prose",
};

/**
 * Models sometimes omit enum fields or use near-synonyms ("plot", "Show vs tell").
 * Map them onto the allowed values instead of failing the whole review; an
 * unknown issue type becomes "other", which the contract allows.
 */
function coerceIssueType(finding: Record<string, unknown>): string {
  const raw =
    trim(finding.issue_type) || trim(finding.type) || trim(finding.category) || trim(finding.area);
  const key = raw.toLowerCase().replace(/[-]/g, " ").replace(/\s+/g, " ").trim();
  const snake = key.replace(/ /g, "_");
  const allowed = LINE_ISSUE_TYPES as readonly string[];
  if (allowed.includes(snake)) return snake;
  if (ISSUE_TYPE_ALIASES[key]) return ISSUE_TYPE_ALIASES[key]!;
  return "other";
}

function coerceEnum(value: unknown, allowed: readonly string[], fallback: string): string {
  const key = trim(value).toLowerCase().replace(/[\s-]+/g, "_");
  return allowed.includes(key) ? key : fallback;
}

function normalizeSeverity(value: unknown): LineSeverity {
  const key = trim(value).toLowerCase();
  if ((LINE_SEVERITY_LEVELS as readonly string[]).includes(key)) {
    return key as LineSeverity;
  }
  if (key === "major") return "high";
  if (key === "moderate") return "medium";
  if (key === "minor") return "low";
  return "medium";
}

/**
 * Map model priority casing/aliases onto LINE_PRIORITY_LEVELS.
 * Live models often emit "high" instead of "High".
 */
export function normalizeLinePriority(value: unknown): LinePriority {
  if (typeof value !== "string" || !value.trim()) return "Moderate";
  const key = value.trim().toLowerCase();
  const exact = LINE_PRIORITY_LEVELS.find((level) => level.toLowerCase() === key);
  if (exact) return exact;
  if (key === "medium" || key === "med" || key === "normal") return "Moderate";
  if (key === "major" || key === "urgent") return "High";
  if (key === "minor" || key === "trivial") return "Low";
  if (key === "blocker" || key === "blocking") return "Critical";
  return "Moderate";
}

function normalizeFinding(finding: LineEditorFinding, index: number): LineEditorFinding {
  const stableId =
    trim(finding.finding_id) ||
    `${trim(finding.issue_type) || "finding"}:${trim(finding.title).toLowerCase().replace(/\s+/g, "-")}:${index + 1}`;

  const recommendation = trim(finding.recommendation);
  const suggestedAlternatives = (finding.suggested_alternatives ?? [])
    .filter((item): item is string => typeof item === "string")
    .map((item) => trim(item))
    .filter(Boolean);

  return {
    ...finding,
    finding_id: stableId,
    title: trim(finding.title),
    observation: trim(finding.observation),
    recommendation,
    suggested_alternatives:
      suggestedAlternatives.length > 0
        ? suggestedAlternatives
        : recommendation
          ? [recommendation]
          : [],
    // Material findings must say how the author will know the issue is fixed. When the
    // model omits it, derive it from the recommendation rather than discard the finding.
    success_criterion:
      trim(finding.success_criterion) ||
      (["critical", "high", "medium"].includes(normalizeSeverity(finding.severity)) &&
      trim(finding.recommendation)
        ? `Resolved when the revision does this: ${trim(finding.recommendation)}`
        : null),
    source_issue_id: trim(finding.source_issue_id) || null,
    severity: normalizeSeverity(finding.severity),
    issue_type: coerceIssueType(finding as unknown as Record<string, unknown>) as typeof finding.issue_type,
    confidence: coerceEnum(finding.confidence, LINE_CONFIDENCE_LEVELS, "medium") as typeof finding.confidence,
    recommendation_type: coerceEnum(
      finding.recommendation_type,
      LINE_RECOMMENDATION_TYPES,
      "guidance_only",
    ) as typeof finding.recommendation_type,
    manuscript_evidence: (finding.manuscript_evidence ?? []).map((record) => ({
      ...record,
      excerpt: truncateExcerpt(record.excerpt ?? ""),
      locator: trim(record.locator) || undefined,
      verification_note: trim(record.verification_note) || undefined,
    })),
    author_challenge_allowed: true,
    priority_rank:
      Number.isInteger(finding.priority_rank) && finding.priority_rank > 0
        ? finding.priority_rank
        : index + 1,
  };
}

function sortFindings(findings: LineEditorFinding[]): LineEditorFinding[] {
  return [...findings].sort((a, b) => {
    const severityDelta = SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity];
    if (severityDelta !== 0) return severityDelta;
    if (a.priority_rank !== b.priority_rank) return a.priority_rank - b.priority_rank;
    return a.finding_id.localeCompare(b.finding_id);
  });
}

export function normalizeLineEditorReview(review: LineEditorReview): LineEditorReview {
  const findings = sortFindings((review.findings ?? []).map(normalizeFinding)).map(
    (finding, index) => ({
      ...finding,
      priority_rank: index + 1,
    }),
  );

  return {
    ...review,
    authoritative: false,
    priority: normalizeLinePriority(review.priority),
    summary: trim(review.summary),
    strengths: (review.strengths ?? []).map((item) => trim(item)).filter(Boolean),
    findings,
    priority_actions: (review.priority_actions ?? []).map((item) => trim(item)).filter(Boolean),
    deferred_to_specialists: (review.deferred_to_specialists ?? [])
      .map((item) => trim(item))
      .filter(Boolean),
    next_step: trim(review.next_step),
    memo_recommendation: trim(review.memo_recommendation) || null,
    intake_brief_entry_count:
      Number.isInteger(review.intake_brief_entry_count) && review.intake_brief_entry_count >= 0
        ? review.intake_brief_entry_count
        : findings.length,
    author_challenge_supported: true,
    provenance: {
      ...review.provenance,
      definition_hash: trim(review.provenance?.definition_hash) || review.definition_hash,
    },
  };
}
