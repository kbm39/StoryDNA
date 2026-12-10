/**
 * Deterministic Line Editor repair — no provider / paid repair execution.
 *
 * Safe cleanups only: trim, stable ids, excerpt truncation, severity aliases,
 * and seeding suggested_alternatives from recommendation when missing.
 * Structural or commercial-language failures are rejected (no model repair path).
 */

import type { LineEditorReview, LineEditorValidationResult } from "./contracts.ts";
import { normalizeLineEditorReview } from "./normalization.ts";
import { validateLineEditorReview } from "./validation.ts";

export type LineEditorRepairDecision =
  | "no_repair_needed"
  | "deterministic_cleanup_allowed"
  | "reject_output";

export interface LineEditorRepairResult {
  decision: LineEditorRepairDecision;
  review: LineEditorReview;
  validation: LineEditorValidationResult;
  repairs_applied: string[];
}

function softCleanup(review: LineEditorReview): {
  review: LineEditorReview;
  repairs_applied: string[];
} {
  const repairs_applied: string[] = [];
  const normalized = normalizeLineEditorReview(review);

  if (JSON.stringify(normalized.findings) !== JSON.stringify(review.findings ?? [])) {
    repairs_applied.push("normalized_findings");
  }
  const seededAlternatives = (normalized.findings ?? []).some((finding, index) => {
    const before = review.findings?.[index]?.suggested_alternatives ?? [];
    const after = finding.suggested_alternatives ?? [];
    return before.length === 0 && after.length > 0;
  });
  if (seededAlternatives) {
    repairs_applied.push("seeded_suggested_alternatives_from_recommendation");
  }
  if (normalized.summary !== (review.summary ?? "").trim()) {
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
export function repairLineEditorReview(
  review: LineEditorReview,
  options?: { expectedDefinitionHash?: string },
): LineEditorRepairResult {
  const initial = validateLineEditorReview(review, options);
  if (initial.ok) {
    return {
      decision: "no_repair_needed",
      review: normalizeLineEditorReview(review),
      validation: initial,
      repairs_applied: [],
    };
  }

  const cleaned = softCleanup(review);
  const validation = validateLineEditorReview(cleaned.review, options);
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

export function classifyLineEditorRepairNeed(
  review: LineEditorReview,
  options?: { expectedDefinitionHash?: string },
): LineEditorRepairDecision {
  return repairLineEditorReview(review, options).decision;
}
