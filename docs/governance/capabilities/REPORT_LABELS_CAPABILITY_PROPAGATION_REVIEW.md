---
no_new_capability: false
rationale: Records the Amendment 001 review for settling report labels in code, so a wrong word from a model never discards a paid report, and for counting the cost of failed sections.
---

# Capability Propagation Review: A Wrong Label Never Costs a Report

Contract: `storydna_capability_propagation_review@v1`.

## Constitution Compliance

```json
{
  "applicable_sections": ["§6", "§9", "Amendment 001", "Amendment 004"],
  "compliance_explanation": "Findings, evidence and proposed responses are unchanged. Only the status label and the name of the expert a finding is passed to are settled in code. A finding that still breaks a rule is dropped alone, and the report is then marked partial.",
  "amendment_required": "No",
  "backward_compatibility_impact": "Additive. No migration. Saved reports are not touched.",
  "certification_impact": "No definition, version or definition hash changes. The live prompts of four experts now list the allowed words."
}
```

## What happened

In a December 2026 team run, all 17 Line Editor sections and 14 of 17 Military Expert sections were discarded. The Line Editor's status label was not an allowed word, and the Military Expert passed notes to expert names that are not on the list. The prompts did not list the allowed words. The failed calls' cost was left out of the run total and the budget check.

## What changed

1. `lib/expert-review/coerce.ts` settles the status label (all four experts) and the expert name (Military Expert and Librarian).
2. The Military Expert drops a finding that still fails instead of the whole report, as the Line Editor already did. A report with no usable finding is still rejected.
3. Prompts state the allowed words.
4. Failed calls return their cost. The team runner, chapter runner and whole-book Line Editor show it, and the team run counts it against the budget.

## Constitutional Classification

- [x] Platform wide (`platform_wide`)

## Prospective Review

- **Inherit by default:** Yes. A new expert with a status label or an expert name should use the shared file.
- **Known limit:** A call that breaks off before the provider reports its usage still shows no cost.

## Retrospective Review

- Medical, Law Enforcement, Romance and Humanizer have no status label. Their failures now return cost where it is known.
- Archivist and Screen Adaptation return cost on failure. Their labels were not at fault and are unchanged.
