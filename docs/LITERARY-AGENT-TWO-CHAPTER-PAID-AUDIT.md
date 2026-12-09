# Literary Agent two-chapter paid audit

Paid smoke for the Literary Agent memo + rubric path, scoped to the first two chapters, with a **$5 hard USD ceiling**.

## Confirm API key (do not print it)

```bash
test -n "${ANTHROPIC_API_KEY:-${anthropic_Api_key:-}}" && echo "ANTHROPIC_API_KEY: present" || echo "ANTHROPIC_API_KEY: missing"
```

The runner also accepts the injected secret name `anthropic_Api_key` and maps it to `ANTHROPIC_API_KEY` without printing the value.

## Run (hard cap $5)

```bash
npm run audit:literary-agent-two-chapter -- \
  --ack I-ACKNOWLEDGE-LITERARY-AGENT-TWO-CHAPTER-PAID-AUDIT-SPEND \
  --hard-cap 5 \
  --model claude-opus-4-8
```

- Synthetic two-chapter fixture only (no Supabase, no Hold Fast upload, no publish).
- Stops before any Anthropic call whose worst-case cost would breach the hard cap.
- Writes JSON under `.literary-agent-audit-results/` (gitignored).

## Cost report (2026-12-08 America/Phoenix evening confirmation)

| Field | Value |
| --- | --- |
| Status | ok |
| Hard cap | $5.00 |
| Blocked by hard cap | no |
| **Total estimated cost** | **$0.290485** |
| Model | claude-opus-4-8 |
| Decision | REVISE & RESUBMIT |
| Rubric grade | C- (70/100) |
| Chapters | 2 |
| Word count | 590 |
| Memo call | $0.148905 (6,786 in / 4,599 out) |
| Rubric call | $0.14158 (6,486 in / 4,366 out) |
| Elapsed | ~126.5s |

Stages 4–7 offline rebuild + five-questions compare: `docs/literary-agent-two-chapter-stages-4-7-rebuild.json`, `docs/LITERARY-AGENT-TWO-CHAPTER-FIVE-QUESTIONS-COMPARE.md`.

## Prior cost report (2026-12-08 morning confirmation)

| Field | Value |
| --- | --- |
| Status | ok |
| Hard cap | $5.00 |
| Blocked by hard cap | no |
| **Total estimated cost** | **$0.306605** |
| Model | claude-opus-4-8 |
| Chapters | 2 |
| Word count | 590 |
| Memo call | $0.141205 (6,786 in / 4,291 out) |
| Rubric call | $0.1654 (6,505 in / 5,315 out) |
| Elapsed | ~130s |

## Prior cost report (2026-12-07)

| Field | Value |
| --- | --- |
| Status | ok |
| Hard cap | $5.00 |
| Blocked by hard cap | no |
| Total estimated cost | $0.31271 |
| Model | claude-opus-4-8 |
| Memo call | $0.15168 (6,786 in / 4,710 out) |
| Rubric call | $0.16103 (6,466 in / 5,148 out) |
| Elapsed | ~136s |

Pricing estimates use `lib/editorial-generation/literary-agent-cost.ts` (Anthropic list rates).
