-- Fact check review list: every flagged fact carries at least three proposed
-- fixes, one marked as recommended. Each is a proposal, never a decision
-- (Constitution Amendment 004); the author accepts one or rejects them all.
--
-- proposals holds the choices in order; recommended_index points at the one
-- the fact checker recommends. proposed_action, proposed_text and
-- proposed_summary keep holding the recommended one.

BEGIN;

alter table public.finding_fact_checks
  add column if not exists proposals jsonb null,
  add column if not exists recommended_index integer null;

alter table public.finding_fact_checks
  drop constraint if exists finding_fact_checks_proposed_action_check;
alter table public.finding_fact_checks
  add constraint finding_fact_checks_proposed_action_check check (
    proposed_action is null or proposed_action in (
      'use_text', 'use_option', 'set_aside', 'keep_as_written', 'revise_by_hand', 'keep_finding', 'avoid_option'
    )
  );

alter table public.fact_check_reviews
  add column if not exists chosen_index integer null;

COMMIT;
