/**
 * Deterministic Librarian repair — no provider / paid repair execution.
 *
 * Safe cleanups only: normalize + re-validate. Structural failures are rejected.
 */

import type { LibrarianReview, LibrarianValidationResult } from "./contracts.ts";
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
