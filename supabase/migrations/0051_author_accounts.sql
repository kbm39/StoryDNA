-- Separate author accounts. Each author signs in with email and password and
-- sees only their own books, series and profile. Invite only: the first
-- account (the site owner) is created by claiming the existing site password,
-- and that account takes ownership of every existing book and series.

BEGIN;

create table if not exists public.app_users (
  id                uuid primary key default gen_random_uuid(),
  email             text not null,
  name              text null,
  password_hash     text not null,
  is_admin          boolean not null default false,
  session_version   integer not null default 1,
  failed_attempts   integer not null default 0,
  locked_until      timestamptz null,
  reset_token_hash  text null,
  reset_expires_at  timestamptz null,
  created_at        timestamptz not null default now(),
  last_login_at     timestamptz null
);
create unique index if not exists app_users_email_lower_idx on public.app_users (lower(email));

create table if not exists public.app_invites (
  id          uuid primary key default gen_random_uuid(),
  token_hash  text not null unique,
  email       text null,
  invited_by  uuid not null references public.app_users(id) on delete cascade,
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null,
  used_at     timestamptz null,
  used_by     uuid null references public.app_users(id) on delete set null
);

alter table public.manuscripts add column if not exists owner_id uuid null references public.app_users(id) on delete set null;
alter table public.series add column if not exists owner_id uuid null references public.app_users(id) on delete set null;
create index if not exists manuscripts_owner_idx on public.manuscripts (owner_id);
create index if not exists series_owner_idx on public.series (owner_id);

alter table public.app_users enable row level security;
alter table public.app_invites enable row level security;
revoke all on public.app_users from anon, authenticated;
revoke all on public.app_invites from anon, authenticated;

COMMIT;
