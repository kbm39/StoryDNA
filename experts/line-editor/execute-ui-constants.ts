/**
 * Client-safe constants for Line Editor live Execute Expert UI.
 * Does not flip catalog selection or Publishing Workflow Run (still LA-only).
 */

import type { ReviewScope } from "@/lib/ai/review-engine.ts";
import { LINE_EDITOR_LIVE_HARD_CAP_USD } from "./live-constants.ts";

/** Explicit spend acknowledgement required before live Execute Expert. */
export const LINE_EDITOR_EXECUTE_ACK =
  "I-ACKNOWLEDGE-LINE-EDITOR-EXECUTE-EXPERT-SPEND" as const;

/**
 * Stable expert_version_id pin for manuscript-page Execute Expert.
 * Live pipeline only requires a non-empty id; registry UUID resolution is future work.
 */
export const LINE_EDITOR_EXECUTE_EXPERT_VERSION_ID =
  "a1b2c3d4-e5f6-7890-abcd-ef1234567890" as const;

/** ReviewScope values Line Editor live accepts (from LINE_EDITOR.scopeCompatibility). */
export const LINE_EDITOR_EXECUTE_REVIEW_SCOPES = [
  "book",
  "chapter",
  "scene",
  "dialogue",
] as const satisfies readonly ReviewScope[];

export type LineEditorExecuteReviewScope =
  (typeof LINE_EDITOR_EXECUTE_REVIEW_SCOPES)[number];

export const LINE_EDITOR_EXECUTE_DEFAULT_REVIEW_SCOPE =
  "chapter" satisfies LineEditorExecuteReviewScope;

export const LINE_EDITOR_EXECUTE_HARD_CAP_USD = LINE_EDITOR_LIVE_HARD_CAP_USD;

export const LINE_EDITOR_EXECUTE_UI_BANNERS = [
  "LINE EDITOR · EXECUTE EXPERT",
  "Hard-capped ≤ $2 · non-authoritative draft",
  "Publishing Workflow Run still launches Literary Agent only",
] as const;
