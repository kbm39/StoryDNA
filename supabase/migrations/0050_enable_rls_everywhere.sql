-- Applied to production on 2026-12-14.
-- Turn on row-level security for every public table that lacks it. The app
-- reads and writes through the service role key, which bypasses RLS, so
-- nothing in the app changes; the public (anon) key can no longer read these
-- tables. No policies are added, so anon and authenticated get no rows.
-- The live progress subscription reads editorial_workflows, which already has
-- RLS on with its own select policy.
do $$
declare t record;
begin
  for t in
    select c.relname
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity
  loop
    execute format('alter table public.%I enable row level security', t.relname);
  end loop;
end $$;
