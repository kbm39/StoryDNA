---
no_new_capability: false
rationale: Records the Amendment 001 review for proving a flagged fact before a fix is written, and for keeping an edit's own acceptance out of the whole-story check.
---

# Capability Propagation Review: Prove the Flag First

Contract: `storydna_capability_propagation_review@v1`.

## Constitution Compliance

```json
{
  "applicable_sections": ["§6", "§7", "§9", "§12", "Amendment 001", "Amendment 004"],
  "compliance_explanation": "Section 6 lets a false positive be rejected with manuscript proof. A conflict now stands only when quotes found word for word show who or what each line is about. Every item still carries its proposed responses, exactly one recommended, with keep as written among them; the author decides.",
  "amendment_required": "No",
  "backward_compatibility_impact": "Additive. No migration. Saved checks still read; a run in progress picks up the new step.",
  "certification_impact": "None for certified experts. Their prompts and reports are unchanged."
}
```

## What happened

On December 23, 2026 four fact check edits reached a tracked-changes file. One was right. One saw a real slip and mended it badly. Two changed lines that were already right: a pronoun was read as the wrong boy, and a birth in the earlier book was taken for a different baby's. The whole-story check then passed all four. Accepting an edit writes it to the decisions ledger at once, and the check is told that settled decisions win, so each edit arrived with a ruling in its own favor.

## What changed

1. **No edit is its own authority.** Decisions that only record the acceptance of an edit still on the list are left out of the whole-story check (`lib/story-check/own-decisions.ts`). Taking an edit off the list takes its acceptance out of the ledger. "Leave the book as is" is recorded as a ruling.
2. **Prove who and when.** Before any fix is written, each conflict is read again with the whole book in view and a long stretch around the other quote (`lib/fact-check/confirm.ts`). A conflict needs word-for-word proof for both sides. No answer counts as not proven.
3. **Keep as written can be recommended.** When a conflict is dismissed or not proven, the author's line is the recommendation. This changes the founder's December 2026 rule that the recommendation is always an edit, with his approval on December 23, 2026. For a proven conflict the rule stands. Two edits are still offered either way.
4. **Search the whole book.** Fixes are written with the whole manuscript in view and a list of every other place that states the fact. The last check is shown the paragraphs that share each edit's uncommon words (`lib/story-check/related.ts`).
5. **The four-edit test.** `lib/fact-check/confirm.test.ts` holds the four faults in invented passages. No manuscript text is kept in this repository.

## An author with no ledger

Items 2, 4 and the new premise test in the whole-story check use only the manuscript and the author's other books. Keeping a questioned line now writes a ledger entry, so a ledger grows as the author works.

## Constitutional Classification

- [x] Platform wide (`platform_wide`)

## Prospective Review

- **Inherit by default:** Yes. Every expert's chosen edits pass the whole-story check, and every line conflict passes the second reading.
- **Shared contract:** `lib/fact-check/confirm.ts`, `lib/story-check/related.ts`, `lib/story-check/own-decisions.ts`.
- **Cost and runtime:** The book is sent as a cached block, loaded once per step. Four conflicts are read per call.
- **Known limit:** The tests prove the rules and what each reader is shown. They do not call a model, so its judgment needs a live run on a real book.

## Retrospective Review

| Expert | Applicable | Reason |
|--------|------------|--------|
| Fact check, every line and revised passages | Yes | Conflicts are proven before fixes are written. |
| All experts, through the chosen edits list | Yes | The whole-story check no longer counts an edit's own acceptance. |
| Fact check of expert findings and their options | No | These judge an expert's claim, not the author's line. Fixes for them do gain the whole-book view. |
| Screen Adaptation | Not yet | It uses the same line check on a script. Its fixes never touch the novel. |
