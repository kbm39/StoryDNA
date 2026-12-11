/**
 * Deterministic Line Editor repair — no provider / paid repair execution.
 *
 * Safe cleanups only: trim, stable ids, excerpt truncation, severity aliases,
 * and seeding suggested_alternatives from recommendation when missing.
 * Structural or commercial-language failures are rejected (no model repair path).
 */

import type { LineEditorReview, LineEditorValidationResult } from "./contracts.ts";
import {
  normalizeLineEditorReview,
  normalizeLinePriority,
} from "./normalization.ts";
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

const LIVE_DEFAULT_STRENGTH =
  "Prose remains reviewable within the supplied excerpt scope.";

function softCleanup(review: LineEditorReview): {
  review: LineEditorReview;
  repairs_applied: string[];
} {
  const repairs_applied: string[] = [];
  let working = review;
  const strengths = Array.isArray(working.strengths)
    ? working.strengths.filter(
        (item): item is string => typeof item === "string" && Boolean(item.trim()),
      )
    : [];
  if (strengths.length === 0) {
    working = { ...working, strengths: [LIVE_DEFAULT_STRENGTH] };
    repairs_applied.push("seeded_default_strength");
  }
  if (!working.summary?.trim()) {
    working = {
      ...working,
      summary: "Line Editor draft completed with limited summary coverage; see findings.",
    };
    repairs_applied.push("seeded_default_summary");
  }
  if (!working.next_step?.trim()) {
    working = {
      ...working,
      next_step: "Review findings and re-run with a tighter ReviewScope if needed.",
    };
    repairs_applied.push("seeded_default_next_step");
  }

  const mappedPriority = normalizeLinePriority(working.priority);
  if (mappedPriority !== working.priority) {
    working = { ...working, priority: mappedPriority };
    repairs_applied.push("soft_filled_priority_enum");
  }

  const normalized = normalizeLineEditorReview(working);

  if (JSON.stringify(normalized.findings) !== JSON.stringify(working.findings ?? [])) {
    repairs_applied.push("normalized_findings");
  }
  const seededAlternatives = (normalized.findings ?? []).some((finding, index) => {
    const before = working.findings?.[index]?.suggested_alternatives ?? [];
    const after = finding.suggested_alternatives ?? [];
    return before.length === 0 && after.length > 0;
  });
  if (seededAlternatives) {
    repairs_applied.push("seeded_suggested_alternatives_from_recommendation");
  }
  if (normalized.summary !== (working.summary ?? "").trim()) {
    repairs_applied.push("trimmed_summary");
  }
  if (normalized.authoritative !== false) {
    repairs_applied.push("forced_non_authoritative");
  }
  if (working.authoritative !== false) {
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

  // Last resort: if only individual findings are malformed, drop those findings
  // (recorded in repairs_applied) instead of discarding the whole review.
  const badIndices = new Set<number>();
  let reviewLevelError = false;
  for (const error of validation.errors) {
    const m = /^findings\[(\d+)\]/.exec(error);
    if (m) badIndices.add(Number(m[1]));
    else reviewLevelError = true;
  }
  if (!reviewLevelError && badIndices.size > 0) {
    const kept = (cleaned.review.findings ?? [])
      .filter((_, i) => !badIndices.has(i))
      .map((finding, i) => ({ ...finding, priority_rank: i + 1 }));
    if (kept.length > 0) {
      const pruned = { ...cleaned.review, findings: kept };
      const prunedValidation = validateLineEditorReview(pruned, options);
      if (prunedValidation.ok) {
        return {
          decision: "deterministic_cleanup_allowed",
          review: pruned,
          validation: prunedValidation,
          repairs_applied: [...cleaned.repairs_applied, `dropped_invalid_findings:${badIndices.size}`],
        };
      }
    }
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
