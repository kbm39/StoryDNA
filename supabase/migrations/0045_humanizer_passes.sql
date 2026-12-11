-- Humanizer expert: one row per chapter batch it reads. Findings are proposals
-- (Constitution Amendment 004); the author's picks go to expert_edit_choices
-- and out as Word tracked changes. The stored manuscript is never modified.

BEGIN;

create table if not exists public.humanizer_passes (
  id                     uuid primary key default gen_random_uuid(),
  manuscript_id          uuid not null references public.manuscripts(id) on delete cascade,
  manuscript_version_id  uuid null,
  batch_label            text not null,
  chapter_indices        int[] not null default '{}',
  findings               jsonb not null default '[]'::jsonb,
  model                  text null,
  cost_usd               numeric(10, 4) null,
  created_at             timestamptz not null default now()
);

create index if not exists humanizer_passes_manuscript_idx
  on public.humanizer_passes (manuscript_id, created_at desc);

alter table public.humanizer_passes enable row level security;
revoke all on public.humanizer_passes from anon, authenticated;

COMMIT;
