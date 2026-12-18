-- Fact checks on expert findings and their proposed fixes. One run per book
-- replaces the last. A check is a note for the author, never a decision: it
-- quotes the passage or story bible entry that contradicts a finding or a
-- fix, or names a fix that invents a name found nowhere in the series
-- (Constitution Sections 6 and 7). target 'run' rows record when the book was
-- last checked and how much was checked.

BEGIN;

create table if not exists public.finding_fact_checks (
  id                     uuid primary key default gen_random_uuid(),
  manuscript_id          uuid not null references public.manuscripts(id) on delete cascade,
  manuscript_version_id  uuid null,
  finding_key            text not null,
  expert_key             text not null,
  target                 text not null check (target in ('finding', 'option', 'run')),
  option_index           int null,
  verdict                text not null check (verdict in ('contradicted', 'partly', 'not_in_books', 'none')),
  quote                  text null,
  source                 text null,
  why                    text not null default '',
  cost_usd               numeric(10, 4) null,
  created_at             timestamptz not null default now()
);

create index if not exists finding_fact_checks_manuscript_idx
  on public.finding_fact_checks (manuscript_id, finding_key);

alter table public.finding_fact_checks enable row level security;
revoke all on public.finding_fact_checks from anon, authenticated;

COMMIT;
