-- The author's decision on each expert finding (Constitution Section 9:
-- Accept, Accept Modified, Reject, Defer, Reopen). Append-only: the newest
-- row per (manuscript, finding_key) is the current decision, and the full
-- history stays. finding_key is stable across expert runs (it comes from the
-- quoted passage, or the expert and title when nothing is quoted), so a
-- rejected point is recognized when an expert raises it again.
-- 'raised_again' logs each time a decided point comes back (it never changes
-- the current decision); 'suppressed' is the author's "Don't ask me again".

BEGIN;

create table if not exists public.finding_decisions (
  id                     uuid primary key default gen_random_uuid(),
  manuscript_id          uuid not null references public.manuscripts(id) on delete cascade,
  manuscript_version_id  uuid null,
  finding_key            text not null,
  expert_key             text not null,
  finding_id             text null,
  finding_title          text null,
  excerpt                text null,
  decision               text not null check (decision in ('accepted', 'accepted_modified', 'rejected', 'deferred', 'reopened', 'suppressed', 'raised_again')),
  chosen_text            text null,
  note                   text null,
  created_at             timestamptz not null default now()
);

create index if not exists finding_decisions_lookup_idx
  on public.finding_decisions (manuscript_id, finding_key, created_at desc);

alter table public.finding_decisions enable row level security;
revoke all on public.finding_decisions from anon, authenticated;

COMMIT;
