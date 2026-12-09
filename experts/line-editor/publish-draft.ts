/**
 * In-memory Line Editor draft "publish" — authoritative: false only.
 * Does not write to the database or flip catalog / certification status.
 */

import type {
  LineEditorPublishedDraft,
  LineEditorReview,
  LineEditorValidationResult,
} from "./contracts.ts";
import { normalizeLineEditorReview } from "./normalization.ts";
import { repairLineEditorReview } from "./repair.ts";
import { validateLineEditorReview } from "./validation.ts";
import { lineEditorRuntimeDefinition } from "./runtime-definition.ts";

export type PublishLineEditorReviewDraftResult =
  | LineEditorPublishedDraft
  | {
      ok: false;
      authoritative: false;
      rpc_name: "publish_line_editor_review_draft";
      validation: LineEditorValidationResult;
    };

/**
 * Prepare a draft line review for the Execute Expert dry path.
 * Always returns authoritative: false. Never persists.
 * Fail-closed on mismatched definition_hash (does not overwrite the pin).
 */
export function publishLineEditorReviewDraft(
  review: LineEditorReview,
  options?: { expectedDefinitionHash?: string },
): PublishLineEditorReviewDraftResult {
  const expectedDefinitionHash =
    options?.expectedDefinitionHash ??
    lineEditorRuntimeDefinition().runtime_versions.definition_hash;

  const repaired = repairLineEditorReview(review, { expectedDefinitionHash });
  if (repaired.decision === "reject_output") {
    return {
      ok: false,
      authoritative: false,
      rpc_name: "publish_line_editor_review_draft",
      validation: repaired.validation,
    };
  }

  const normalized = normalizeLineEditorReview({
    ...repaired.review,
    authoritative: false,
  });
  const validation = validateLineEditorReview(normalized, { expectedDefinitionHash });

  if (!validation.ok) {
    return {
      ok: false,
      authoritative: false,
      rpc_name: "publish_line_editor_review_draft",
      validation,
    };
  }

  return {
    ok: true,
    authoritative: false,
    rpc_name: "publish_line_editor_review_draft",
    review: normalized,
  };
}
