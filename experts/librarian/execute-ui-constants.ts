/**
 * Client-safe constants for Librarian live Execute Expert UI.
 * Does not flip Publishing Workflow Run (still LA-only).
 */

import type { ReviewScope } from "@/lib/ai/review-engine.ts";
import { LIBRARIAN_LIVE_HARD_CAP_USD } from "./live-constants.ts";

/** Explicit spend acknowledgement required before live Execute Expert. */
export const LIBRARIAN_EXECUTE_ACK =
  "I-ACKNOWLEDGE-LIBRARIAN-EXECUTE-EXPERT-SPEND" as const;

/**
 * Stable expert_version_id pin for manuscript-page Execute Expert.
 * Live pipeline only requires a non-empty id; registry UUID resolution is future work.
 */
export const LIBRARIAN_EXECUTE_EXPERT_VERSION_ID =
  "c3d4e5f6-a7b8-9012-cdef-123456789012" as const;

/** ReviewScope values Librarian live accepts (from LIBRARIAN.scopeCompatibility). */
export const LIBRARIAN_EXECUTE_REVIEW_SCOPES = [
  "book",
  "chapter",
  "scene",
] as const satisfies readonly ReviewScope[];

export type LibrarianExecuteReviewScope =
  (typeof LIBRARIAN_EXECUTE_REVIEW_SCOPES)[number];

export const LIBRARIAN_EXECUTE_DEFAULT_REVIEW_SCOPE =
  "chapter" satisfies LibrarianExecuteReviewScope;

export const LIBRARIAN_EXECUTE_HARD_CAP_USD = LIBRARIAN_LIVE_HARD_CAP_USD;

export const LIBRARIAN_EXECUTE_UI_BANNERS = [
  "LIBRARIAN · EXECUTE EXPERT",
  "Hard-capped ≤ $2 · non-authoritative draft",
  "Publishing Workflow Run still launches Literary Agent only",
] as const;
