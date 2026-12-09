# Line Editor dry draft (hard-capped)

Non-authoritative prose notes from a Literary Agent intake brief. One Anthropic call. Default hard cap **$2**. Does not enable Coming Soon catalog selection or Execute Expert.

## Run

```bash
ANTHROPIC_API_KEY=... npm run draft:line-editor -- \
  --ack I-ACKNOWLEDGE-LINE-EDITOR-DRY-DRAFT-SPEND \
  --hard-cap 2
```

Optional:

- `--manuscript path/to/file.txt|.docx` — requires `CHAPTER …` headings; sends first 1–2 chapters only
- `--brief path/to/brief.json` — a `LineBrief` JSON (from handoff intake)
- `--chapters 1|2` — excerpt gate (default 2)
- `--model claude-opus-4-8` (default) or another Anthropic model still under the cap

Without `--manuscript` / `--brief`, uses the synthetic Harbor Signal fixture + fixture brief.

## Free tests (no spend)

Prefer fixture / mock coverage. Unit tests assert ACK, hard-cap estimates, prompt shape, Coming Soon catalog fencing, and manuscript UI wiring without calling Anthropic:

```bash
node --import ./scripts/test-path-alias.mjs --experimental-strip-types --test \
  experts/line-editor/dry-draft.test.ts \
  lib/line-editor-dry-draft/line-editor-dry-draft.test.ts
```

Do not run the paid CLI in CI. Local paid smoke is optional and must keep `--hard-cap 2` with the spend ack.

## Output

JSON under `.line-editor-draft-results/` (gitignored):

- `authoritative: false`
- `status: dry_draft_non_authoritative`
- cost / usage / draft markdown

## Manuscript page (local/dev)

When the page is not Production (`NODE_ENV` / `VERCEL_ENV` / `STORYDNA_ENV`), the Line Editor intake brief panel shows a **hard-capped dry draft** runner:

- Explicit spend ack checkbox (same token as the CLI)
- Builds the brief from Literary Agent Call C issues + memo routed to `line_editor`
- One Anthropic call · first 1–2 `CHAPTER` headings · ≤ $2
- Renders prose notes in-page; still `authoritative: false` and not saved as a review

Production UI stays fail-closed (CLI remains available offline).

## Not included

- Expert Team selection / catalog flip
- Production bootstrap registration
- Persist into `reviews` / craft line-edit column
- Execute Expert / Coming Soon catalog enablement
