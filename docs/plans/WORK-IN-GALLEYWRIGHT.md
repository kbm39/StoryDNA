# Plan: the author works only in Galleywright

Generated: December 15, 2026, 11:40 PM PT

**Goal.** Everything the author now does in a Claude chat session on a manuscript happens inside Galleywright, with the same rules. Today's session on *Price of Redemption* (REVISED-27 report → REVISED-29) is the reference workflow.

**Builds on** PR #114 (fact check, this book's flags only, decisions ledger import, export and auto-write).

## What already exists

| Need | In Galleywright today |
|---|---|
| Expert findings with proposed responses | Yes (house memo, Amendment 004) |
| Editor-in-Chief ranking | Yes; fact check and ledger in PR #114 |
| Record a decision per finding | Yes (`recordDecision`, `FindingChoices`) |
| Apply chosen edits to the Word file in place | Yes (`saveChoicesAsNewVersion`, keeps prior version) |
| Tracked-changes Word export | Yes (`exportTrackedChangesDocx`) |
| Resolved-Decisions Ledger | Yes after PR #114 |
| Fact check review list: every flagged fact in one list, three or more proposed fixes for each with one recommended, Accept / Reject / More context, questions answered from the books only | Yes (`FactCheckReview`, migrations 0054 and 0055) |

## What is missing, in build order

### 1. Walk-through mode: one issue at a time, explained before deciding
The author's Rule 44. The report today is a list; the session was a conversation.
- A "Work through this report" view that shows **one priority at a time**, in EIC rank order.
- Each card, in this order: **the problem in plain words** (what the page says, quoted with paragraph number; why a reader stumbles; what it conflicts with; how serious), **the plan** (cut / one word / new words / leave as is; what it keeps and loses; what it touches later in the book), then **BEFORE and AFTER** and **lettered options**, one marked recommended, "Leave as is" always present.
- The expert's verdict on the reviewer's claim: **agree / partly / disagree, and why**, with the fact-check quote when one exists.
- New words are labelled "new wording, needs your approval" (Rule 17).
- "Ask a question" box on each card; the answer stays on the card. "Write your own wording" field (the author's words are used verbatim).
- Choosing an option records the decision (ledger auto-writes) and queues the edit; the next card opens.
- **Join and story check (Rule 43):** before a cut is offered, the server rereads both sides of the cut and flags a dangling pronoun or a lost plant. Today's T3 cut ("He stared at the notebook" read as Bruce) is the test case.
- Acceptance: the 10 items of the 12/15 report can be worked end to end with no chat.

### 2. Close-of-pass build and change log
- "Finish this pass" applies queued edits (existing `saveChoicesAsNewVersion`), names the new version (`<Title>_REVISED-<n+1>`), and writes a **change log** in the format of `PoR_REVISED-29_change_log.txt`: base version, every change with paragraph number and before/after, items decided with no change, paragraph count, dash count.
- Verification before the version is saved: zero em or en dashes; every applied edit found word for word; paragraph count reported.
- Front-matter check (title, copyright, dedication, epigraph pages in order) per book type, with the book's own rules.
- Acceptance: a pass reproduces REVISED-29 and its change log from REVISED-28 plus the 12/15 decisions.

### 3. Save each version to Google Drive
The author's standing rule: every new version saved to Drive automatically.
- Google OAuth (Drive file scope) per author account; choose a folder once per series.
- On "Finish this pass": upload the new .docx and change log; earlier versions stay as history.
- If the upload fails, the pass still saves and the author sees a plain message.
- Acceptance: REVISED-<n> appears in the chosen Drive folder within a minute of finishing a pass.

### 4. Bible updates when a change touches canon (Rules 10 and 11)
The ledger is written automatically; character, timeline and fact entries are not.
- After "Finish this pass," the Archivist compares the changed paragraphs with the bible and proposes **additions, subtractions and alterations**, each with the manuscript paragraph, as `proposed` entries. The author approves or rejects each; nothing changes canon unapproved.
- Bible-only defects (e.g. Katya's bible entry says seventeen girls rescued; the book says five) are flagged as bible defects, not manuscript defects.
- Acceptance: the Katya language line and the "seventeen girls" discrepancy from 12/15 are proposed without being asked.

### 5. Close-of-session statement
- At the end of a pass: decisions recorded (count, link to ledger), decisions settled but not recorded (should be none), files produced (version, change log, Drive links), bible proposals waiting.

## Out of scope for now
- Full Rule 8 / Rule 40 audit memo generation inside Galleywright (the experts and EIC cover most of it; revisit after 1 to 5).
- Notion two-way sync. The ledger CSV export covers the move; Galleywright becomes the source of truth.

## Order and rough size
| # | Work | Size |
|---|---|---|
| 1 | Walk-through mode | Large (UI plus one new model call per card for the plain-words explanation and join check) |
| 2 | Finish pass, change log, verification | Medium (reuses `saveChoicesAsNewVersion`) |
| 3 | Drive save | Medium (OAuth plus upload) |
| 4 | Bible proposals from a pass | Medium (reuses Archivist proposal flow) |
| 5 | Close-of-session statement | Small |

House rules apply to every word shown to the author: no em dashes, en dashes or double hyphens; terms of art defined on first use; every fix is a proposal.
