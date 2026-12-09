# Developmental Editor + Line Editor paid certification smoke

Hard-capped **certification** smoke scripts (D2). Distinct from local dry-draft runners. Default CLI mode is **unpaid preflight**. Does **not** flip Expert Team `selectionEnabled`, bootstrap, or live Execute Expert.

## Unpaid preflight (safe / default)

```bash
npm run smoke:developmental-editor-cert
npm run smoke:line-editor-cert
```

Or:

```bash
node --import ./scripts/test-path-alias.mjs --experimental-strip-types \
  scripts/run-developmental-editor-paid-certification-smoke.mjs --preflight-only

node --import ./scripts/test-path-alias.mjs --experimental-strip-types \
  scripts/run-line-editor-paid-certification-smoke.mjs --preflight-only
```

Preflight checks:

- Catalog remains Coming Soon / not selectable / not certified
- Runtime disabled; registry `execution_wired: false`; excluded from production bootstrap
- Estimated one-call worst-case cost ≤ hard cap (default / max **$2**, aligned with dry-draft engine)
- Free certification gate IDs are listed
- Reports whether `ANTHROPIC_API_KEY` and allow-env are present (**does not call Anthropic**)

## Paid execute (Kevin go required — report before spend)

```bash
ANTHROPIC_API_KEY=... STORYDNA_ALLOW_DE_PAID_CERT_SMOKE=1 \
  npm run smoke:developmental-editor-cert -- \
  --execute-paid \
  --ack I-ACKNOWLEDGE-DEVELOPMENTAL-EDITOR-PAID-CERTIFICATION-SMOKE-SPEND \
  --session-id de-cert-smoke-YYYYMMDD-v1 \
  --hard-cap 2

ANTHROPIC_API_KEY=... STORYDNA_ALLOW_LE_PAID_CERT_SMOKE=1 \
  npm run smoke:line-editor-cert -- \
  --execute-paid \
  --ack I-ACKNOWLEDGE-LINE-EDITOR-PAID-CERTIFICATION-SMOKE-SPEND \
  --session-id le-cert-smoke-YYYYMMDD-v1 \
  --hard-cap 2
```

Gates before any provider call:

1. Exact ACK token
2. Non-empty `--session-id` (evidence identity)
3. Allow-env `=1`
4. `ANTHROPIC_API_KEY` present (aliases `anthropic_Api_key` → standard name in the CLI wrapper)
5. Catalog fencing still Coming Soon

Uses the existing hard-capped one-call dry-draft engine under the smoke session identity, writing evidence into `.developmental-editor-cert-smoke-results/` / `.line-editor-cert-smoke-results/` with the session id. Still `authoritative: false` / Coming Soon after a successful smoke.

## Not included

- Catalog `selectionEnabled: true`
- Production bootstrap registration
- Live Execute Expert wiring
- Automatic spend from CI or merge
