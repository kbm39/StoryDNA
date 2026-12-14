# StoryDNA roadmap (deferred milestones)

Items recorded for future sprints. **Not implemented** in the review-provenance milestone.

## Review metadata & freshness

1. **Reviewer version** — track which Literary Agent reviewer definition generated each review.
2. **Review-rules version** — persist the validation/enforcement rules version active at generation time.
3. **StoryDNA engine version** — application release identifier stamped on each review run.
4. **Review freshness status** — computed lifecycle beyond active/superseded (e.g. stale-under-current-rules).

## Expert Registry (Milestone 2 · Phase 1 — in code, not deployed)

Implemented foundation:

- `experts` + `expert_versions` + `expert_version_events` (migration `0024`)
- `ExpertDefinitionV1` with identity, professional standards, competencies, limitations, evaluation, evidence policy, execution profile
- Code-defined evidence profiles (EDITORIAL, COMMERCIAL, RESEARCH, …)
- Canonical SHA-256 definition hashing + immutability guards
- Platform expert seeds: Editor-in-Chief, Literary Agent (registry mirror), Developmental Editor
- Literary Agent runtime **unchanged** — mirror has `execution_wired: false`

**Deferred from Phase 1:**

- Expert Runtime (execution from registry)
- Editor-in-Chief orchestration
- Roundtable / parallel experts
- Dynamic expert generation
- Author-created custom experts
- `expert_version_id` on reviews and workflows
- Evidence observation persistence tables
- Admin UI for expert lifecycle

See `docs/EXPERT-REGISTRY.md`.

## Editorial workflow

5. **Editorial History across all reviewer types** — extend provenance/history to craft, screen, and other perspectives.
6. **Compare Reviews** — side-by-side diff of two commercial (or cross-version) reviews.
7. **Manuscript Health Record** — consolidated manuscript quality timeline across versions and reviews.
8. **Recommendation lifecycle** for action items:
   - New
   - In Progress
   - Resolved
   - Deferred
   - Intentional
9. **Expert recruitment** — route each Literary Agent action item to a subject-matter expert workflow.
10. **Full-manuscript Track Changes revision output** — DOCX redline export of suggested edits across the manuscript.

## Editorial Workflow Engine (Milestone 1 shipped in code; enable via flag)

Implemented foundation (feature flag off by default):

- `editorial_workflows` + `editorial_workflow_events` (Supabase source of truth)
- Generic metadata columns: department, owner, purpose, participating experts, next best action
- Trigger.dev task `literary-agent-review` (durable orchestration)
- Publishing Workflow UI card (Literary Agent first workflow type)
- Production sync kill via `sync-policy.ts` — no silent fallback when flag is off

**Deferred from Milestone 1:**

- Memo-only rubric optimization (reduce full-manuscript token passes)
- Step artifacts + resumable reuse of memo/rubric outputs on retry
- `editorial_workflow_steps` / `editorial_workflow_artifacts` tables
- Model-call cost ledger
- Global Mission Control UI
- Other workflow types (craft, Producer, StoryDNA discovery, treatments, decks, documents)
- Email notifications on workflow completion
- Full multi-user RLS on workflow tables
- Exact ETA / progress percentages
- Workflow priority reordering
- Editorial Decision Log persistence
- Author-guidance pause mid-workflow
- Next Best Action panel on completion

## Review only what changed (decided December 12, 2026; not built yet)

Implements the Constitution's delta review policy ("Expert re-review policy" and "Delta analysis"). When the author saves a new draft, the experts are split by how far a change can reach. The author's concern that drove this split: a partial reread must never miss continuity errors.

- **Sentence experts reread only the chapters that changed:** Line Editor and Humanizer. A sentence fix does not ripple outward.
- **Continuity experts check changed chapters against the whole book:** the Archivist reads every changed chapter against the full story bible, so a new detail is compared with everything already established. The Medical Expert carries its injury tracker forward from unchanged chapters in the same way.
- **Whole-book experts always read the whole book:** Developmental Editor (and Literary Agent when run), because structure, pacing and arcs depend on the full shape of the story.
- A full reread of every expert still happens on a new author goal, a major draft change, or a regression (a fixed problem returning), as the Constitution requires.

## Screen Adaptation Expert (next after the Medical Expert; not built yet)

Requested by the author on December 12, 2026. Reads the book the way a showrunner would.

- Maps the book into a season: episode breaks, storylines that carry across episodes, act breaks.
- Flags what is too internal to film and scenes that would be costly or hard to shoot; suggests characters to combine or expand.
- Drafts a logline, a series pitch and a pilot outline, building on the existing producer read and treatment tools.
- **Episode to teleplay:** the author picks one mapped episode and the expert rewrites those chapters as a full teleplay in screenplay format (scene headings, action lines, dialogue, TV act breaks), turning inner thought into action or dialogue. Downloadable as a Word file and in Final Draft format. Every page is a proposal the author approves.

## Regrade at the end of a round (requested December 14, 2026; not built yet)

After the author finishes a round of expert fixes and saves the draft, the manuscript is regraded once, not after every save, so the grade is not noisy and costs stay low.

- Trigger: the end of a round (the author saves after working through a revision plan), offered as a one-click regrade or run automatically.
- Reuse the existing "Revisions and score" check, which rechecks a revised draft against the open issues.
- Show the new grade beside the previous one, with what moved it: issues resolved, issues still open, and anything new.
