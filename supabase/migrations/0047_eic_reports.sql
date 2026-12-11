-- Editor-in-Chief, step two: one adjudicated report per run. The findings the
-- EIC read are snapshotted with the report so every reference stays valid
-- after experts run again. Expert findings themselves are never modified.

BEGIN;

create table if not exists public.eic_reports (
  id                     uuid primary key default gen_random_uuid(),
  manuscript_id          uuid not null references public.manuscripts(id) on delete cascade,
  manuscript_version_id  uuid null,
  intent_key             text not null,
  author_note            text null,
  findings               jsonb not null default '[]'::jsonb,
  report                 jsonb not null,
  model                  text null,
  cost_usd               numeric(10, 4) null,
  created_at             timestamptz not null default now()
);

create index if not exists eic_reports_manuscript_idx
  on public.eic_reports (manuscript_id, created_at desc);

alter table public.eic_reports enable row level security;
revoke all on public.eic_reports from anon, authenticated;

COMMIT;
