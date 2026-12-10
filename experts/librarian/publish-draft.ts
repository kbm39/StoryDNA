/**
 * In-memory Librarian draft "publish" — authoritative: false only.
 * Does not write to the database or flip catalog / certification status.
 */

import type {
  LibrarianPublishedDraft,
  LibrarianReview,
  LibrarianValidationResult,
} from "./contracts.ts";
import { normalizeLibrarianReview } from "./normalization.ts";
import { repairLibrarianReview } from "./repair.ts";
import { validateLibrarianReview } from "./validation.ts";
import { librarianRuntimeDefinition } from "./runtime-definition.ts";

export type PublishLibrarianReviewDraftResult =
  | LibrarianPublishedDraft
  | {
      ok: false;
      authoritative: false;
      rpc_name: "publish_librarian_review_draft";
      validation: LibrarianValidationResult;
    };

/**
 * Prepare a draft librarian research-accuracy review for the Execute Expert dry path.
 * Always returns authoritative: false. Never persists.
 * Fail-closed on mismatched definition_hash (does not overwrite the pin).
 */
export function publishLibrarianReviewDraft(
  review: LibrarianReview,
  options?: { expectedDefinitionHash?: string },
): PublishLibrarianReviewDraftResult {
  const expectedDefinitionHash =
    options?.expectedDefinitionHash ??
    librarianRuntimeDefinition().runtime_versions.definition_hash;

  const repaired = repairLibrarianReview(review, { expectedDefinitionHash });
  if (repaired.decision === "reject_output") {
    return {
      ok: false,
      authoritative: false,
      rpc_name: "publish_librarian_review_draft",
      validation: repaired.validation,
    };
  }

  const normalized = normalizeLibrarianReview({
    ...repaired.review,
    authoritative: false,
  });
  const validation = validateLibrarianReview(normalized, { expectedDefinitionHash });

  if (!validation.ok) {
    return {
      ok: false,
      authoritative: false,
      rpc_name: "publish_librarian_review_draft",
      validation,
    };
  }

  return {
    ok: true,
    authoritative: false,
    rpc_name: "publish_librarian_review_draft",
    review: normalized,
  };
}
