-- Check facts reads every line of the book, re-checks passages already fixed,
-- remembers how often each item comes back, and keeps a skip list.
--
-- finding_fact_checks.target gains 'line' (a conflict in the draft itself)
-- and 'fixed' (a problem in a passage already revised); verdict gains 'flow'
-- (a revision that does not read smoothly in place).
--
-- fact_check_runs holds a Check facts run while it works through the book in
-- steps, each short enough for one request.
--
-- screen_fact_checks holds the fact checks of Screen Adaptation output.
--
-- fact_check_history counts the runs that flagged each item. On the third,
-- the author is asked whether to put it on the skip list; skipped items are
-- left out of later runs until the author takes them off.

BEGIN;

alter table public.finding_fact_checks drop constraint if exists finding_fact_checks_target_check;
alter table public.finding_fact_checks
  add constraint finding_fact_checks_target_check check (target in ('finding', 'option', 'run', 'line', 'fixed'));

alter table public.finding_fact_checks drop constraint if exists finding_fact_checks_verdict_check;
alter table public.finding_fact_checks
  add constraint finding_fact_checks_verdict_check check (verdict in ('contradicted', 'partly', 'not_in_books', 'flow', 'none'));

create table if not exists public.fact_check_runs (
  id                     uuid primary key default gen_random_uuid(),
  manuscript_id          uuid not null references public.manuscripts(id) on delete cascade,
  manuscript_version_id  uuid null,
  stage                  text not null,
  state                  jsonb not null default '{}'::jsonb,
  cost_usd               numeric null,
  error                  text null,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now()
);
create index if not exists fact_check_runs_manuscript_idx on public.fact_check_runs (manuscript_id, created_at desc);
alter table public.fact_check_runs enable row level security;
revoke all on public.fact_check_runs from anon, authenticated;

create table if not exists public.fact_check_history (
  id             uuid primary key default gen_random_uuid(),
  manuscript_id  uuid not null references public.manuscripts(id) on delete cascade,
  item_key       text not null,
  title          text null,
  excerpt        text null,
  locator        text null,
  why            text null,
  times_seen     integer not null default 0,
  last_seen_at   timestamptz not null default now(),
  skip_status    text null check (skip_status is null or skip_status in ('skipped', 'keep')),
  skip_decided_at timestamptz null,
  unique (manuscript_id, item_key)
);
alter table public.fact_check_history enable row level security;
revoke all on public.fact_check_history from anon, authenticated;

-- Fact checks of Screen Adaptation output, one row per season map or
-- teleplay act. Kept apart from expert_passes.notes so a check never races an
-- act being written.
create table if not exists public.screen_fact_checks (
  id             uuid primary key default gen_random_uuid(),
  manuscript_id  uuid not null references public.manuscripts(id) on delete cascade,
  pass_id        uuid not null references public.expert_passes(id) on delete cascade,
  part           text not null,
  check_json     jsonb not null,
  updated_at     timestamptz not null default now(),
  unique (pass_id, part)
);
alter table public.screen_fact_checks enable row level security;
revoke all on public.screen_fact_checks from anon, authenticated;

COMMIT;
