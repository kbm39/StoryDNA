---
no_new_capability: false
rationale: Records the Amendment 001 review for the whole-story check of chosen edits and the whole-book context given to experts that write edits.
---

# Capability Propagation Review: Whole-Story Check

Contract: `storydna_capability_propagation_review@v1`.

## Constitution Compliance

```json
{
  "applicable_sections": ["§6", "§7", "§9", "§12", "Amendment 001", "Amendment 004"],
  "compliance_explanation": "The complete manuscript is the evidence for every verdict. A quote is shown as proof only when it is found word for word. An edit that does not fit is offered with new wording or held with its reason; the author can take the new wording, leave the book as is, or use the edit anyway.",
  "amendment_required": "No",
  "backward_compatibility_impact": "Additive. Migration 0058 adds one nullable column. Until it is applied, the list still loads and the author can still download without the check.",
  "certification_impact": "None for certified experts. Their prompts and reports are unchanged; the check reads the edits the author chose from them."
}
```

## Capability

- **Name:** Whole-story check
- **ID:** `whole_story_check`
- **Description:** Before a chosen edit goes into the tracked-changes Word file or a new draft, it is read against the complete numbered manuscript, the settled decisions closest to it, and the author's other chosen edits. The Humanizer, Medical, US Law Enforcement and Romance Experts, the Developmental Editor's fixes and the "work it out with the editor" conversation also hold the complete manuscript while they write.
- **Why:** Those experts saw two chapters at a time, or one short passage, and wrote edits that were right for a sentence and wrong for the book.
- **First expert or feature:** Chosen edits list.
- **Current scope:** Every expert's edits, because every expert's edits pass through that list.

## Constitutional Classification

- [x] Platform wide (`platform_wide`)

## Prospective Review

- **Inherit by default:** Yes. Any new expert whose edits are queued with `queueEditChoice` or `queueRecommendedChoices` is covered. New experts that write edits should use `wholeStorySystem`.
- **Shared contract:** `lib/story-check/whole-book.ts`, `lib/story-check/mechanics.ts`, `lib/story-check/story-check.ts`.
- **Cost and runtime:** The book is sent as a cached block. For a 125,000 token novel at Claude Opus 5.5 list prices, loading it costs about $0.63 and each further call within five minutes about $0.03, plus the answer. Eight edits are judged per request.
- **Safety:** An edit the check skips stays unchecked; silence is never a pass. A verdict lapses when the draft or the wording changes.

## Retrospective Review

| Expert | Applicable | Reason |
|--------|------------|--------|
| Humanizer, Medical, US Law Enforcement, Romance, Developmental Editor fixes | Yes | Hold the whole book while writing, and are checked. |
| Line Editor, Literary Agent, Military, Librarian, Archivist, Editor-in-Chief walk-through, Fact check fixes | Checked only | Certified prompts and their spending caps are unchanged. Their edits are read by the check. |
| Screen Adaptation | No | It writes a script, not edits to the novel. |
