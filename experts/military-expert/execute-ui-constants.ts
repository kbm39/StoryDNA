/**
 * Client-safe constants for Military Expert live Execute Expert UI.
 * Does not flip Publishing Workflow Run (still LA-only).
 */

import type { ReviewScope } from "@/lib/ai/review-engine.ts";
import { MILITARY_EXPERT_LIVE_HARD_CAP_USD } from "./live-constants.ts";

/** Explicit spend acknowledgement required before live Execute Expert. */
export const MILITARY_EXPERT_EXECUTE_ACK =
  "I-ACKNOWLEDGE-MILITARY-EXPERT-EXECUTE-EXPERT-SPEND" as const;

/**
 * Stable expert_version_id pin for manuscript-page Execute Expert.
 * Live pipeline only requires a non-empty id; registry UUID resolution is future work.
 */
export const MILITARY_EXPERT_EXECUTE_EXPERT_VERSION_ID =
  "b2c3d4e5-f6a7-8901-bcde-f12345678901" as const;

/** ReviewScope values Military Expert live accepts (from MILITARY_EXPERT.scopeCompatibility). */
export const MILITARY_EXPERT_EXECUTE_REVIEW_SCOPES = [
  "book",
  "chapter",
  "scene",
] as const satisfies readonly ReviewScope[];

export type MilitaryExpertExecuteReviewScope =
  (typeof MILITARY_EXPERT_EXECUTE_REVIEW_SCOPES)[number];

export const MILITARY_EXPERT_EXECUTE_DEFAULT_REVIEW_SCOPE =
  "chapter" satisfies MilitaryExpertExecuteReviewScope;

export const MILITARY_EXPERT_EXECUTE_HARD_CAP_USD = MILITARY_EXPERT_LIVE_HARD_CAP_USD;

export const MILITARY_EXPERT_EXECUTE_UI_BANNERS = [
  "MILITARY EXPERT · EXECUTE EXPERT",
  "Hard-capped ≤ $2 · non-authoritative draft",
  "Publishing Workflow Run still launches Literary Agent only",
] as const;
