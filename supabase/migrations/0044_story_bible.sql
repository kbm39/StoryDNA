-- Story Bible (Living Story Bible, Amendment 003), Stage 1.
-- Follows the founder's series-bible format: an overview page with prose
-- sections (Overview, Continuity Flags, Revisions baked in, Open Threads) and
-- entry tables (Books, Characters, Locations, Organizations, Weapons and
-- Equipment, Timeline, Themes and Through-Lines, Canon and Style Rules,
-- Resolved-Decisions Ledger).
-- One bible per series, or per standalone manuscript. Entries proposed by the
-- Archivist stay "proposed" until the author confirms them (authors decide).
-- Numbered after the live database's own history (last applied: 0043).

BEGIN;

create table if not exists public.story_bibles (
  id                      uuid primary key default gen_random_uuid(),
  series_id               uuid null references public.series(id) on delete cascade,
  standalone_manuscript_id uuid null references public.manuscripts(id) on delete cascade,
  title                   text not null,
  overview                text not null default '',
  continuity_flags        text not null default '',
  revisions_baked_in      text not null default '',
  open_threads            text not null default '',
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now(),
  constraint story_bibles_scope_xor check (
    (series_id is not null and standalone_manuscript_id is null)
    or (series_id is null and standalone_manuscript_id is not null)
  )
);

create unique index if not exists story_bibles_series_uidx
  on public.story_bibles (series_id) where series_id is not null;
create unique index if not exists story_bibles_standalone_uidx
  on public.story_bibles (standalone_manuscript_id) where standalone_manuscript_id is not null;

create table if not exists public.story_bible_entries (
  id                  uuid primary key default gen_random_uuid(),
  bible_id            uuid not null references public.story_bibles(id) on delete cascade,
  kind                text not null,
  name                text not null,
  fields              jsonb not null default '{}'::jsonb,
  status              text not null default 'confirmed',
  source              text not null default 'author',
  source_manuscript_id uuid null references public.manuscripts(id) on delete set null,
  evidence            jsonb not null default '[]'::jsonb,
  sort_order          integer null,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  constraint story_bible_entries_kind_check check (
    kind in ('book', 'character', 'location', 'organization', 'equipment',
             'timeline', 'theme', 'rule', 'decision', 'flag')
  ),
  constraint story_bible_entries_status_check check (
    status in ('confirmed', 'proposed', 'rejected')
  ),
  constraint story_bible_entries_source_check check (
    source in ('author', 'notion_import', 'archivist')
  )
);

create index if not exists story_bible_entries_bible_idx
  on public.story_bible_entries (bible_id, kind, status);

create table if not exists public.archivist_runs (
  id              uuid primary key default gen_random_uuid(),
  manuscript_id   uuid not null references public.manuscripts(id) on delete cascade,
  bible_id        uuid null references public.story_bibles(id) on delete set null,
  status          text not null,
  cost_usd        numeric(10, 4) null,
  model           text null,
  proposed_count  integer not null default 0,
  error_message   text null,
  review_json     jsonb null,
  created_at      timestamptz not null default now()
);

create index if not exists archivist_runs_manuscript_idx
  on public.archivist_runs (manuscript_id, created_at desc);

alter table public.story_bibles enable row level security;
alter table public.story_bible_entries enable row level security;
alter table public.archivist_runs enable row level security;
revoke all on public.story_bibles, public.story_bible_entries, public.archivist_runs
  from anon, authenticated;

COMMIT;
