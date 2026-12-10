/**
 * Deterministic Military Expert repair — no provider / paid repair execution.
 *
 * Safe cleanups only: normalize + re-validate. Structural failures are rejected.
 */

import type { MilitaryExpertReview, MilitaryExpertValidationResult } from "./contracts.ts";
import { normalizeMilitaryExpertReview } from "./normalization.ts";
import { validateMilitaryExpertReview } from "./validation.ts";

export type MilitaryExpertRepairDecision =
  | "no_repair_needed"
  | "deterministic_cleanup_allowed"
  | "reject_output";

export interface MilitaryExpertRepairResult {
  decision: MilitaryExpertRepairDecision;
  review: MilitaryExpertReview;
  validation: MilitaryExpertValidationResult;
  repairs_applied: string[];
}

function softCleanup(review: MilitaryExpertReview): {
  review: MilitaryExpertReview;
  repairs_applied: string[];
} {
  const repairs_applied: string[] = [];
  const normalized = normalizeMilitaryExpertReview(review);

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
export function repairMilitaryExpertReview(
  review: MilitaryExpertReview,
  options?: { expectedDefinitionHash?: string },
): MilitaryExpertRepairResult {
  const initial = validateMilitaryExpertReview(review, options);
  if (initial.ok) {
    return {
      decision: "no_repair_needed",
      review: normalizeMilitaryExpertReview(review),
      validation: initial,
      repairs_applied: [],
    };
  }

  const cleaned = softCleanup(review);
  const validation = validateMilitaryExpertReview(cleaned.review, options);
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

export function classifyMilitaryExpertRepairNeed(
  review: MilitaryExpertReview,
  options?: { expectedDefinitionHash?: string },
): MilitaryExpertRepairDecision {
  return repairMilitaryExpertReview(review, options).decision;
}
