-- Fixes for Developmental Editor notes. Each note can carry at least two
-- concrete plans, each a list of real edits (exact draft words and what
-- replaces them), one recommended, plus "Revise it on my own". The author
-- can talk the note through with the editor, who may offer a new plan.
-- Every plan is a proposal, never a decision (Constitution Amendment 004).

BEGIN;

create table if not exists public.dev_fix_proposals (
  id             uuid primary key default gen_random_uuid(),
  manuscript_id  uuid not null references public.manuscripts(id) on delete cascade,
  review_id      uuid null,
  finding_key    text not null,
  finding_title  text null,
  plans          jsonb not null default '[]'::jsonb,
  recommended    integer not null default 0,
  thread         jsonb not null default '[]'::jsonb,
  status         text null check (status is null or status in ('accepted', 'rejected')),
  chosen         jsonb null,
  decided_at     timestamptz null,
  cost_usd       numeric null,
  updated_at     timestamptz not null default now(),
  unique (manuscript_id, finding_key)
);
alter table public.dev_fix_proposals enable row level security;
revoke all on public.dev_fix_proposals from anon, authenticated;

COMMIT;
