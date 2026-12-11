-- Author-chosen expert alternatives queued for a tracked-changes Word export.
-- Constitution Amendment 004: each choice is a BEFORE/AFTER pair the author
-- picked. Choices never modify the stored manuscript; the export writes them
-- as Word tracked changes for the author to accept or reject.

BEGIN;

create table if not exists public.expert_edit_choices (
  id               uuid primary key default gen_random_uuid(),
  manuscript_id    uuid not null references public.manuscripts(id) on delete cascade,
  expert_key       text not null,
  finding_id       text not null,
  finding_title    text null,
  chapter_label    text null,
  before_text      text not null,
  after_text       text not null default '',
  status           text not null default 'queued',
  created_at       timestamptz not null default now(),

  constraint expert_edit_choices_status_check check (status in ('queued', 'exported')),
  constraint expert_edit_choices_before_check check (length(btrim(before_text)) > 0)
);

create index if not exists expert_edit_choices_manuscript_idx
  on public.expert_edit_choices (manuscript_id, created_at);

-- One queued choice per finding: choosing a different option replaces it.
create unique index if not exists expert_edit_choices_one_per_finding
  on public.expert_edit_choices (manuscript_id, expert_key, finding_id, md5(before_text))
  where status = 'queued';

alter table public.expert_edit_choices enable row level security;
revoke all on public.expert_edit_choices from anon, authenticated;

COMMIT;
