/**
 * In-memory Developmental Editor draft "publish" — authoritative: false only.
 * Does not write to the database or flip catalog / certification status.
 */

import type {
  DevelopmentalEditorPublishedDraft,
  DevelopmentalEditorReview,
  DevelopmentalEditorValidationResult,
} from "./contracts.ts";
import { normalizeDevelopmentalEditorReview } from "./normalization.ts";
import { repairDevelopmentalEditorReview } from "./repair.ts";
import { validateDevelopmentalEditorReview } from "./validation.ts";
import { developmentalEditorRuntimeDefinition } from "./runtime-definition.ts";

export type PublishDevelopmentalEditorReviewDraftResult =
  | DevelopmentalEditorPublishedDraft
  | {
      ok: false;
      authoritative: false;
      rpc_name: "publish_developmental_editor_review_draft";
      validation: DevelopmentalEditorValidationResult;
    };

/**
 * Prepare a draft developmental review for the Execute Expert dry path.
 * Always returns authoritative: false. Never persists.
 */
export function publishDevelopmentalEditorReviewDraft(
  review: DevelopmentalEditorReview,
  options?: { expectedDefinitionHash?: string },
): PublishDevelopmentalEditorReviewDraftResult {
  const expectedDefinitionHash =
    options?.expectedDefinitionHash ??
    developmentalEditorRuntimeDefinition().runtime_versions.definition_hash;

  const repaired = repairDevelopmentalEditorReview(review, { expectedDefinitionHash });
  if (repaired.decision === "reject_output") {
    return {
      ok: false,
      authoritative: false,
      rpc_name: "publish_developmental_editor_review_draft",
      validation: repaired.validation,
    };
  }

  const normalized = normalizeDevelopmentalEditorReview({
    ...repaired.review,
    authoritative: false,
  });
  const validation = validateDevelopmentalEditorReview(normalized, { expectedDefinitionHash });

  if (!validation.ok) {
    return {
      ok: false,
      authoritative: false,
      rpc_name: "publish_developmental_editor_review_draft",
      validation,
    };
  }

  return {
    ok: true,
    authoritative: false,
    rpc_name: "publish_developmental_editor_review_draft",
    review: normalized,
  };
}
