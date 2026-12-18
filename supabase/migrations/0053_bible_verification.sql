-- Bible audit: whether each story bible entry is backed by the books.
-- verification is null until an entry is checked. Only 'supported' entries
-- and the author's own decisions ('author_decision') count as proof for the
-- experts and the fact check; 'contradicted' entries are left out of what the
-- experts read until the author fixes or keeps them. Nothing is deleted
-- (Constitution Section 7: no AI inference silently becomes canon).

BEGIN;

alter table public.story_bible_entries
  add column if not exists verification text null,
  add column if not exists verification_quote text null,
  add column if not exists verification_source text null,
  add column if not exists verification_why text null,
  add column if not exists verified_at timestamptz null;

alter table public.story_bible_entries
  drop constraint if exists story_bible_entries_verification_check;
alter table public.story_bible_entries
  add constraint story_bible_entries_verification_check check (
    verification is null or verification in ('supported', 'partly', 'contradicted', 'not_found', 'author_decision')
  );

-- Entries the author wrote or edited by hand, and the author's rules, themes
-- and decisions, are the author's own calls.
update public.story_bible_entries
   set verification = 'author_decision', verified_at = now()
 where verification is null
   and (source = 'author' or kind in ('theme', 'rule', 'decision'));

COMMIT;
