-- The fact check review list. Each flagged fact carries what the author needs
-- to decide on it in one place: the finding it belongs to, the passage, the
-- option it checks and a proposed fix. A proposed fix is a proposal, never a
-- decision (Constitution Amendment 004).
--
-- fact_check_reviews holds the author's answers. It is keyed by item, not by
-- check row, so a new fact check run keeps every answer already given.

BEGIN;

alter table public.finding_fact_checks
  add column if not exists item_key text null,
  add column if not exists expert_label text null,
  add column if not exists finding_id text null,
  add column if not exists finding_title text null,
  add column if not exists claim text null,
  add column if not exists excerpt text null,
  add column if not exists locator text null,
  add column if not exists option_text text null,
  add column if not exists proposed_action text null,
  add column if not exists proposed_text text null,
  add column if not exists proposed_summary text null;

alter table public.finding_fact_checks
  drop constraint if exists finding_fact_checks_proposed_action_check;
alter table public.finding_fact_checks
  add constraint finding_fact_checks_proposed_action_check check (
    proposed_action is null or proposed_action in ('use_text', 'set_aside', 'avoid_option', 'keep_finding')
  );

create table if not exists public.fact_check_reviews (
  id               uuid primary key default gen_random_uuid(),
  manuscript_id    uuid not null references public.manuscripts(id) on delete cascade,
  item_key         text not null,
  status           text not null check (status in ('accepted', 'rejected')),
  proposed_action  text null,
  chosen_text      text null,
  note             text null,
  decided_at       timestamptz not null default now(),
  unique (manuscript_id, item_key)
);

alter table public.fact_check_reviews enable row level security;
revoke all on public.fact_check_reviews from anon, authenticated;

COMMIT;
