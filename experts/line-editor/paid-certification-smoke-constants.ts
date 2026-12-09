/**
 * Constants for Line Editor hard-capped paid certification smoke.
 * Safe for free preflight / client imports. Does not enable catalog selection.
 */

export const LINE_EDITOR_PAID_CERT_SMOKE_ACK =
  "I-ACKNOWLEDGE-LINE-EDITOR-PAID-CERTIFICATION-SMOKE-SPEND" as const;

/** Default hard ceiling for one-call certification smoke. */
export const LINE_EDITOR_PAID_CERT_SMOKE_HARD_CAP_USD = 2 as const;

export const LINE_EDITOR_PAID_CERT_SMOKE_ID = "line-editor-paid-cert-smoke-v1" as const;

export const LINE_EDITOR_PAID_CERT_SMOKE_RESULTS_DIR =
  ".line-editor-cert-smoke-results" as const;

export const LINE_EDITOR_PAID_CERT_SMOKE_MAX_TOKENS = 4_000 as const;

export const LINE_EDITOR_PAID_CERT_SMOKE_CHAPTERS = 2 as const;

/** Env gate required in addition to ACK before any provider call. */
export const LINE_EDITOR_PAID_CERT_SMOKE_ALLOW_ENV =
  "STORYDNA_ALLOW_LE_PAID_CERT_SMOKE" as const;
