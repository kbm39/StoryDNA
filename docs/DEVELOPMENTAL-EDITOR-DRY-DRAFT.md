# Developmental Editor dry draft (hard-capped)

Non-authoritative structure notes from a Literary Agent intake brief. One Anthropic call. Default hard cap **$2**. Does not enable Coming Soon catalog selection or Execute Expert.

## Run

```bash
ANTHROPIC_API_KEY=... npm run draft:developmental-editor -- \
  --ack I-ACKNOWLEDGE-DEVELOPMENTAL-EDITOR-DRY-DRAFT-SPEND \
  --hard-cap 2
```

Optional:

- `--manuscript path/to/file.txt|.docx` — requires `CHAPTER …` headings; sends first 1–2 chapters only
- `--brief path/to/brief.json` — a `DevelopmentalBrief` JSON (from handoff intake)
- `--chapters 1|2` — excerpt gate (default 2)
- `--model claude-opus-4-8` (default) or another Anthropic model still under the cap

Without `--manuscript` / `--brief`, uses the synthetic Harbor Signal fixture + fixture brief.

## Output

JSON under `.developmental-editor-draft-results/` (gitignored):

- `authoritative: false`
- `status: dry_draft_non_authoritative`
- cost / usage / draft markdown

## Manuscript page (local/dev)

When the page is not Production (`NODE_ENV` / `VERCEL_ENV` / `STORYDNA_ENV`), the Developmental intake brief panel shows a **hard-capped dry draft** runner:

- Explicit spend ack checkbox (same token as the CLI)
- Builds the brief from Literary Agent Call C issues + memo
- One Anthropic call · first 1–2 `CHAPTER` headings · ≤ $2
- Renders structure notes in-page; still `authoritative: false` and not saved as a review

Production UI stays fail-closed (CLI remains available offline).

## Not included

- Expert Team selection / catalog flip
- Production bootstrap registration
- Persist into `reviews` / craft developmental column
- Execute Expert / Coming Soon catalog enablement
