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

## Not included

- Expert Team selection / catalog flip
- Production bootstrap registration
- Manuscript-page Generate button
- Persist into `reviews` / craft developmental column
