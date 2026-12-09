/**
 * Constants for Developmental Editor hard-capped paid certification smoke.
 * Safe for free preflight / client imports. Does not enable catalog selection.
 */

export const DEVELOPMENTAL_EDITOR_PAID_CERT_SMOKE_ACK =
  "I-ACKNOWLEDGE-DEVELOPMENTAL-EDITOR-PAID-CERTIFICATION-SMOKE-SPEND" as const;

/** Default hard ceiling for one-call certification smoke. */
export const DEVELOPMENTAL_EDITOR_PAID_CERT_SMOKE_HARD_CAP_USD = 2 as const;

export const DEVELOPMENTAL_EDITOR_PAID_CERT_SMOKE_ID =
  "developmental-editor-paid-cert-smoke-v1" as const;

export const DEVELOPMENTAL_EDITOR_PAID_CERT_SMOKE_RESULTS_DIR =
  ".developmental-editor-cert-smoke-results" as const;

export const DEVELOPMENTAL_EDITOR_PAID_CERT_SMOKE_MAX_TOKENS = 4_000 as const;

export const DEVELOPMENTAL_EDITOR_PAID_CERT_SMOKE_CHAPTERS = 2 as const;

/** Env gate required in addition to ACK before any provider call. */
export const DEVELOPMENTAL_EDITOR_PAID_CERT_SMOKE_ALLOW_ENV =
  "STORYDNA_ALLOW_DE_PAID_CERT_SMOKE" as const;
