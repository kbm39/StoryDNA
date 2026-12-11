/**
 * Deterministic Developmental Editor review normalization — safe transforms only.
 */

import {
  DEVELOPMENTAL_EDITOR_MAX_EVIDENCE_EXCERPT_WORDS,
  DEVELOPMENTAL_PRIORITY_LEVELS,
  DEVELOPMENTAL_SEVERITY_LEVELS,
  type DevelopmentalEditorEvidenceRecord,
  type DevelopmentalEditorFinding,
  type DevelopmentalEditorReview,
  type DevelopmentalPriority,
  type DevelopmentalSeverity,
  DEVELOPMENTAL_ISSUE_TYPES,
  DEVELOPMENTAL_CONFIDENCE_LEVELS,
  DEVELOPMENTAL_RECOMMENDATION_TYPES,
} from "./contracts.ts";

const SEVERITY_RANK: Record<DevelopmentalSeverity, number> = {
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
  if (words.length <= DEVELOPMENTAL_EDITOR_MAX_EVIDENCE_EXCERPT_WORDS) {
    return words.join(" ");
  }
  return words.slice(0, DEVELOPMENTAL_EDITOR_MAX_EVIDENCE_EXCERPT_WORDS).join(" ");
}

function evidenceRecordFromUnknown(item: unknown): DevelopmentalEditorEvidenceRecord | null {
  if (typeof item === "string") {
    const excerpt = item.trim();
    return excerpt ? { excerpt } : null;
  }
  if (!item || typeof item !== "object" || Array.isArray(item)) return null;
  const record = item as Record<string, unknown>;
  const excerpt =
    typeof record.excerpt === "string"
      ? record.excerpt
      : typeof record.text === "string"
        ? record.text
        : typeof record.quote === "string"
          ? record.quote
          : "";
  const locator = typeof record.locator === "string" ? record.locator : undefined;
  const verification_note =
    typeof record.verification_note === "string" ? record.verification_note : undefined;
  if (!excerpt.trim() && !locator?.trim() && !verification_note?.trim()) {
    return null;
  }
  return {
    excerpt,
    ...(locator ? { locator } : {}),
    ...(verification_note ? { verification_note } : {}),
  };
}

/**
 * Coerce model-shaped manuscript_evidence (array, single object/map, or string)
 * into the contract array. Prevents `.entries is not a function` crashes when the
 * model returns a bare evidence object instead of an array.
 */
export function coerceManuscriptEvidenceRecords(
  value: unknown,
): DevelopmentalEditorEvidenceRecord[] {
  if (value == null) return [];
  if (Array.isArray(value)) {
    return value
      .map((item) => evidenceRecordFromUnknown(item))
      .filter((item): item is DevelopmentalEditorEvidenceRecord => item != null);
  }
  if (typeof value === "string") {
    const single = evidenceRecordFromUnknown(value);
    return single ? [single] : [];
  }
  if (typeof value === "object") {
    const asRecord = evidenceRecordFromUnknown(value);
    if (asRecord) return [asRecord];
    // Map / dict of evidence records keyed by id or index.
    const values = Object.values(value as Record<string, unknown>);
    if (values.length === 0) return [];
    return values
      .map((item) => evidenceRecordFromUnknown(item))
      .filter((item): item is DevelopmentalEditorEvidenceRecord => item != null);
  }
  return [];
}

const ISSUE_TYPE_ALIASES: Record<string, string> = {
  plot: "structure",
  structural: "structure",
  arc: "character",
  "character arc": "character",
  characterization: "character",
  motivation: "character",
  tension: "pacing",
  momentum: "pacing",
  stakes: "structure",
  "act one": "opening",
  beginning: "opening",
  climax: "ending",
  resolution: "ending",
  themes: "theme",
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
  const allowed = DEVELOPMENTAL_ISSUE_TYPES as readonly string[];
  if (allowed.includes(snake)) return snake;
  if (ISSUE_TYPE_ALIASES[key]) return ISSUE_TYPE_ALIASES[key]!;
  return "other";
}

function coerceEnum(value: unknown, allowed: readonly string[], fallback: string): string {
  const key = trim(value).toLowerCase().replace(/[\s-]+/g, "_");
  return allowed.includes(key) ? key : fallback;
}

function normalizeSeverity(value: unknown): DevelopmentalSeverity {
  const key = trim(value).toLowerCase();
  if ((DEVELOPMENTAL_SEVERITY_LEVELS as readonly string[]).includes(key)) {
    return key as DevelopmentalSeverity;
  }
  if (key === "major") return "high";
  if (key === "moderate") return "medium";
  if (key === "minor") return "low";
  return "medium";
}

/**
 * Map model priority casing/aliases onto DEVELOPMENTAL_PRIORITY_LEVELS.
 * Live models often emit "high" instead of "High".
 */
export function normalizeDevelopmentalPriority(value: unknown): DevelopmentalPriority {
  if (typeof value !== "string" || !value.trim()) return "Moderate";
  const key = value.trim().toLowerCase();
  const exact = DEVELOPMENTAL_PRIORITY_LEVELS.find((level) => level.toLowerCase() === key);
  if (exact) return exact;
  if (key === "medium" || key === "med" || key === "normal") return "Moderate";
  if (key === "major" || key === "urgent") return "High";
  if (key === "minor" || key === "trivial") return "Low";
  if (key === "blocker" || key === "blocking") return "Critical";
  return "Moderate";
}

function normalizeFinding(
  finding: DevelopmentalEditorFinding,
  index: number,
): DevelopmentalEditorFinding {
  const stableId =
    trim(finding.finding_id) ||
    `${trim(finding.issue_type) || "finding"}:${trim(finding.title).toLowerCase().replace(/\s+/g, "-")}:${index + 1}`;

  return {
    ...finding,
    finding_id: stableId,
    title: trim(finding.title),
    observation: trim(finding.observation),
    recommendation: trim(finding.recommendation),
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
    confidence: coerceEnum(finding.confidence, DEVELOPMENTAL_CONFIDENCE_LEVELS, "medium") as typeof finding.confidence,
    recommendation_type: coerceEnum(
      finding.recommendation_type,
      DEVELOPMENTAL_RECOMMENDATION_TYPES,
      "guidance_only",
    ) as typeof finding.recommendation_type,
    manuscript_evidence: coerceManuscriptEvidenceRecords(finding.manuscript_evidence).map(
      (record) => ({
        ...record,
        excerpt: truncateExcerpt(record.excerpt ?? ""),
        locator: trim(record.locator) || undefined,
        verification_note: trim(record.verification_note) || undefined,
      }),
    ),
    author_challenge_allowed: true,
    priority_rank: Number.isInteger(finding.priority_rank) && finding.priority_rank > 0
      ? finding.priority_rank
      : index + 1,
  };
}

function sortFindings(findings: DevelopmentalEditorFinding[]): DevelopmentalEditorFinding[] {
  return [...findings].sort((a, b) => {
    const severityDelta = SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity];
    if (severityDelta !== 0) return severityDelta;
    if (a.priority_rank !== b.priority_rank) return a.priority_rank - b.priority_rank;
    return a.finding_id.localeCompare(b.finding_id);
  });
}

export function normalizeDevelopmentalEditorReview(
  review: DevelopmentalEditorReview,
): DevelopmentalEditorReview {
  const findings = sortFindings((review.findings ?? []).map(normalizeFinding)).map(
    (finding, index) => ({
      ...finding,
      priority_rank: index + 1,
    }),
  );

  return {
    ...review,
    authoritative: false,
    priority: normalizeDevelopmentalPriority(review.priority),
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
