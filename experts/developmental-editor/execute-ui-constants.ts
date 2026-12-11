/**
 * Client-safe constants for Developmental Editor live Execute Expert UI.
 * Does not flip catalog selection or Publishing Workflow Run (still LA-only).
 */

import { DEVELOPMENTAL_EDITOR_LIVE_HARD_CAP_USD } from "./live-constants.ts";

/** Explicit spend acknowledgement required before live Execute Expert. */
export const DEVELOPMENTAL_EDITOR_EXECUTE_ACK =
  "I-ACKNOWLEDGE-DEVELOPMENTAL-EDITOR-EXECUTE-EXPERT-SPEND" as const;

/**
 * Stable expert_version_id pin for manuscript-page Execute Expert.
 * Live pipeline only requires a non-empty id; registry UUID resolution is future work.
 */
export const DEVELOPMENTAL_EDITOR_EXECUTE_EXPERT_VERSION_ID =
  "b2c3d4e5-f6a7-8901-bcde-f12345678901" as const;

export const DEVELOPMENTAL_EDITOR_EXECUTE_HARD_CAP_USD =
  DEVELOPMENTAL_EDITOR_LIVE_HARD_CAP_USD;

export const DEVELOPMENTAL_EDITOR_EXECUTE_UI_BANNERS = [
  "DEVELOPMENTAL EDITOR · EXECUTE EXPERT",
  "Hard-capped ≤ $2 · non-authoritative draft",
  "Publishing Workflow Run still launches Literary Agent only",
] as const;
