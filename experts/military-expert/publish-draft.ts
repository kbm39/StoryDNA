/**
 * In-memory Military Expert draft "publish" — authoritative: false only.
 * Does not write to the database or flip catalog / certification status.
 */

import type {
  MilitaryExpertPublishedDraft,
  MilitaryExpertReview,
  MilitaryExpertValidationResult,
} from "./contracts.ts";
import { normalizeMilitaryExpertReview } from "./normalization.ts";
import { repairMilitaryExpertReview } from "./repair.ts";
import { validateMilitaryExpertReview } from "./validation.ts";
import { militaryExpertRuntimeDefinition } from "./runtime-definition.ts";

export type PublishMilitaryExpertReviewDraftResult =
  | MilitaryExpertPublishedDraft
  | {
      ok: false;
      authoritative: false;
      rpc_name: "publish_military_expert_review_draft";
      validation: MilitaryExpertValidationResult;
    };

/**
 * Prepare a draft military review for the Execute Expert dry path.
 * Always returns authoritative: false. Never persists.
 * Fail-closed on mismatched definition_hash (does not overwrite the pin).
 */
export function publishMilitaryExpertReviewDraft(
  review: MilitaryExpertReview,
  options?: { expectedDefinitionHash?: string },
): PublishMilitaryExpertReviewDraftResult {
  const expectedDefinitionHash =
    options?.expectedDefinitionHash ??
    militaryExpertRuntimeDefinition().runtime_versions.definition_hash;

  const repaired = repairMilitaryExpertReview(review, { expectedDefinitionHash });
  if (repaired.decision === "reject_output") {
    return {
      ok: false,
      authoritative: false,
      rpc_name: "publish_military_expert_review_draft",
      validation: repaired.validation,
    };
  }

  const normalized = normalizeMilitaryExpertReview({
    ...repaired.review,
    authoritative: false,
  });
  const validation = validateMilitaryExpertReview(normalized, { expectedDefinitionHash });

  if (!validation.ok) {
    return {
      ok: false,
      authoritative: false,
      rpc_name: "publish_military_expert_review_draft",
      validation,
    };
  }

  return {
    ok: true,
    authoritative: false,
    rpc_name: "publish_military_expert_review_draft",
    review: normalized,
  };
}
