-- Editor-in-Chief, step one: the recommended editorial team for a manuscript,
-- given the author's goal (Constitution Sections 0 and 10). The plan is a
-- recommendation; the author decides which experts to run.

BEGIN;

create table if not exists public.eic_team_plans (
  id                     uuid primary key default gen_random_uuid(),
  manuscript_id          uuid not null references public.manuscripts(id) on delete cascade,
  manuscript_version_id  uuid null,
  intent_key             text not null,
  author_note            text null,
  plan                   jsonb not null,
  model                  text null,
  cost_usd               numeric(10, 4) null,
  created_at             timestamptz not null default now()
);

create index if not exists eic_team_plans_manuscript_idx
  on public.eic_team_plans (manuscript_id, created_at desc);

alter table public.eic_team_plans enable row level security;
revoke all on public.eic_team_plans from anon, authenticated;

COMMIT;
