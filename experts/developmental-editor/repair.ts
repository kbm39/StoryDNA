/**
 * Deterministic Developmental Editor repair — no provider / paid repair execution.
 *
 * Safe cleanups only: trim, stable ids, excerpt truncation, severity aliases.
 * Structural or commercial-language failures are rejected (no model repair path).
 */

import type {
  DevelopmentalEditorReview,
  DevelopmentalEditorValidationResult,
} from "./contracts.ts";
import { normalizeDevelopmentalEditorReview } from "./normalization.ts";
import { validateDevelopmentalEditorReview } from "./validation.ts";

export type DevelopmentalEditorRepairDecision =
  | "no_repair_needed"
  | "deterministic_cleanup_allowed"
  | "reject_output";

export interface DevelopmentalEditorRepairResult {
  decision: DevelopmentalEditorRepairDecision;
  review: DevelopmentalEditorReview;
  validation: DevelopmentalEditorValidationResult;
  repairs_applied: string[];
}

function softCleanup(review: DevelopmentalEditorReview): {
  review: DevelopmentalEditorReview;
  repairs_applied: string[];
} {
  const repairs_applied: string[] = [];
  const normalized = normalizeDevelopmentalEditorReview(review);

  if (JSON.stringify(normalized.findings) !== JSON.stringify(review.findings ?? [])) {
    repairs_applied.push("normalized_findings");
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
export function repairDevelopmentalEditorReview(
  review: DevelopmentalEditorReview,
  options?: { expectedDefinitionHash?: string },
): DevelopmentalEditorRepairResult {
  const initial = validateDevelopmentalEditorReview(review, options);
  if (initial.ok) {
    return {
      decision: "no_repair_needed",
      review: normalizeDevelopmentalEditorReview(review),
      validation: initial,
      repairs_applied: [],
    };
  }

  const cleaned = softCleanup(review);
  const validation = validateDevelopmentalEditorReview(cleaned.review, options);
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

export function classifyDevelopmentalEditorRepairNeed(
  review: DevelopmentalEditorReview,
  options?: { expectedDefinitionHash?: string },
): DevelopmentalEditorRepairDecision {
  return repairDevelopmentalEditorReview(review, options).decision;
}
