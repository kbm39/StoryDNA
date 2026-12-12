-- Shared store for batch-reading experts added from now on (first: the Medical
-- Expert). One row per chapter batch an expert reads. Findings are proposals
-- (Constitution Amendment 004); the author's picks go to expert_edit_choices
-- and out as Word tracked changes. The stored manuscript is never modified.
-- notes holds expert-specific carry-forward data, such as the Medical
-- Expert's injury log and what each batch gets right.

BEGIN;

create table if not exists public.expert_passes (
  id                     uuid primary key default gen_random_uuid(),
  expert_key             text not null,
  manuscript_id          uuid not null references public.manuscripts(id) on delete cascade,
  manuscript_version_id  uuid null,
  batch_label            text not null,
  chapter_indices        int[] not null default '{}',
  findings               jsonb not null default '[]'::jsonb,
  notes                  jsonb not null default '{}'::jsonb,
  model                  text null,
  cost_usd               numeric(10, 4) null,
  created_at             timestamptz not null default now()
);

create index if not exists expert_passes_manuscript_idx
  on public.expert_passes (manuscript_id, expert_key, created_at desc);

alter table public.expert_passes enable row level security;
revoke all on public.expert_passes from anon, authenticated;

COMMIT;
