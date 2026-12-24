---
no_new_capability: false
rationale: Records the Amendment 001 review for writing an accepted edit to the decisions ledger only once it is in the book.
---

# Capability Propagation Review: The Ledger Waits for the Book

Contract: `storydna_capability_propagation_review@v1`.

## Constitution Compliance

```json
{
  "applicable_sections": ["§6", "§9", "Amendment 001", "Amendment 004"],
  "compliance_explanation": "Section 9 makes the ledger the record of settled calls. An edit that was accepted and then held back, replaced or left out in Word is not settled, so it is no longer recorded as one.",
  "amendment_required": "No",
  "backward_compatibility_impact": "No migration. Entries already written stay as they are.",
  "certification_impact": "None. No prompt or report changes."
}
```

## What happened

On December 24, 2026 a ledger held 21 entries for edits the author had accepted and the whole-story check had then held back. None was in the book. Accepting an edit wrote the ledger at once.

## What changed

1. **Accepting an edit no longer writes the ledger.** The acceptance is still saved as the author's decision, so the finding shows as decided.
2. **The ledger is written when the edit is in the book:** when Galleywright saves the edits as a new draft, or when the author uploads a draft that shows the edit as made (`lib/decisions/in-book.ts`). An upload counts whether it is the book's next draft or a separate manuscript with the same title.
3. **No proof, no entry.** If the uploaded draft does not show the edit word for word, nothing is written. An author who rewrites an edit by hand in Word gets no entry for it.
4. **A plan with several edits** is written only when none of them is still waiting.
5. **A replaced edit** reopens its finding, since it will not go into the book.
6. **An old "leave as is" ruling** is retired when the author accepts an edit to the same finding, so it cannot be used against that edit.

Rejections, "never raise again", notes and "I will revise it by hand" are written at once, as before.

## Constitutional Classification

- [x] Platform wide (`platform_wide`)

## Prospective Review

- **Inherit by default:** Yes. Every expert's accepted edit goes through `recordDecision`.
- **Shared contract:** `lib/decisions/in-book.ts`, `lib/decisions/ledger-write.ts`.

## Retrospective Review

| Path | Applicable | Reason |
|------|------------|--------|
| Finding choices, fact check, proposed revisions, walkthrough | Yes | All record acceptances through `recordDecision`. |
| Line Editor and Humanizer | No | Their accepted polish is not logged. Edits an upload shows as made do come off the list. |
| Whole-story check | No change | It still leaves out an edit's own acceptance, for older ledgers. |
