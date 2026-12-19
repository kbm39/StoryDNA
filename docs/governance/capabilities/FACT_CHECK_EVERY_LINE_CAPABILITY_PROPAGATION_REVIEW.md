---
no_new_capability: false
rationale: Records the Amendment 001 review for the every-line fact check, revised-passage rechecks, the skip list and Screen Adaptation fact checks.
---

# Capability Propagation Review: Fact Check, Every Line

Contract: `storydna_capability_propagation_review@v1`.

## Constitution Compliance

```json
{
  "applicable_sections": ["§6", "§7", "Amendment 001", "Amendment 003", "Amendment 004"],
  "compliance_explanation": "Every flagged item quotes the passage that proves it and carries at least three proposed responses, one recommended; the author decides. Nothing in the manuscript changes until the author accepts a fix.",
  "amendment_required": "No",
  "backward_compatibility_impact": "Additive. Migration 0056 widens two check constraints and adds four tables. Older runs and the Editor-in-Chief's own fact check keep working; the Editor-in-Chief's save no longer removes every-line items.",
  "certification_impact": "None for existing experts. The fact checker reads expert output; it does not change any expert's report."
}
```

## Capability

- **Name:** Fact check, every line
- **ID:** `fact_check_every_line`
- **Description:** Check facts reads every line of the current draft into a fact ledger and compares it with itself, the series and the story bible; rereads passages already revised for flow and facts; counts how often each item comes back and, on the third run, asks whether to put it on a skip list; and checks Screen Adaptation output (the season map and each teleplay act) against the novel.
- **First expert or feature:** Fact check (Editor-in-Chief family of tools).
- **Current scope:** Every book's Check facts run, and Screen Adaptation.

## Constitutional Classification

- [x] Editor-in-Chief owned (`editor_in_chief_owned`)

The fact checker sits above the experts. It checks their findings and the draft; no expert runs it on its own.

## Prospective Review

- **Future experts:** Every finding-producing expert is covered automatically, through `gatherExpertFindings`.
- **Inherit by default:** Yes, for findings. New generators of author-facing text (like Screen Adaptation) should call the same ledger check on their output.
- **Shared contract:** `lib/fact-check/ledger.ts` (fact ledger), `lib/fact-check/review.ts` (review items and proposals).
- **Cost and runtime:** A full run now reads the whole book. It runs in steps of one request each (`fact_check_runs`), typically several minutes and a few dollars per run. The author is told on the panel.
- **Safety:** A conflict counts only when both sides are quoted word for word; unverified bible entries never prove one; proposed wording that names anything the books never mention is dropped.

## Retrospective Review

| Expert | Applicable | Reason |
|--------|------------|--------|
| Developmental Editor, Line Editor, Humanizer, Librarian, Military, Medical, US Law Enforcement, Romance, Editor-in-Chief issues | Yes | Findings and fixes are checked, and passages they caused to be revised are reread. |
| Screen Adaptation | Yes | Its season map and teleplay acts are checked as they are written; accepted fixes rewrite the script, never the novel. |
| Literary Agent | No | Market notes, not facts about the story world. |
