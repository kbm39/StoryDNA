-- Developmental Editor + Line Editor non-authoritative draft review publish.
-- Follows Literary Agent atomic RPC pattern and Archivist staging separation:
-- dedicated draft tables (not reviews.perspective), service_role-only RPCs,
-- authoritative forced false, no accepted-canon / Series Bible writes,
-- no editorial_workflows type expansion (Publishing Workflow Run stays LA-only).
-- Depends on: manuscripts, manuscript_versions (0019).

BEGIN;

-- ---------------------------------------------------------------------------
-- developmental_editor_draft_reviews
-- ---------------------------------------------------------------------------
create table if not exists public.developmental_editor_draft_reviews (
  id                      uuid primary key default gen_random_uuid(),
  manuscript_id           uuid not null references public.manuscripts(id) on delete restrict,
  manuscript_version_id   uuid not null,
  content_hash            text not null,
  workflow_id             uuid null,
  expert_key              text not null default 'developmental_editor',
  expert_version          text not null,
  definition_hash         text not null,
  perspective             text not null default 'story_architecture',
  authoritative           boolean not null default false,
  lifecycle_status        text not null default 'active',
  provider                text null,
  model                   text null,
  review_json             jsonb not null,
  metadata                jsonb not null default '{}'::jsonb,
  created_at              timestamptz not null default now(),

  constraint developmental_editor_draft_reviews_expert_check check (
    expert_key = 'developmental_editor'
  ),
  constraint developmental_editor_draft_reviews_perspective_check check (
    perspective = 'story_architecture'
  ),
  constraint developmental_editor_draft_reviews_authoritative_check check (
    authoritative = false
  ),
  constraint developmental_editor_draft_reviews_lifecycle_check check (
    lifecycle_status in ('active', 'superseded')
  ),
  constraint developmental_editor_draft_reviews_hash_format check (
    content_hash ~ '^[a-f0-9]{64}$'
    and definition_hash ~ '^[a-f0-9]{64}$'
  ),
  constraint developmental_editor_draft_reviews_version_fk foreign key (
    manuscript_version_id, manuscript_id
  ) references public.manuscript_versions(id, manuscript_id) on delete restrict
);

create unique index if not exists developmental_editor_draft_one_active_per_version
  on public.developmental_editor_draft_reviews (manuscript_version_id)
  where lifecycle_status = 'active';

create index if not exists developmental_editor_draft_manuscript_idx
  on public.developmental_editor_draft_reviews (manuscript_id, created_at desc);

-- ---------------------------------------------------------------------------
-- line_editor_draft_reviews
-- ---------------------------------------------------------------------------
create table if not exists public.line_editor_draft_reviews (
  id                      uuid primary key default gen_random_uuid(),
  manuscript_id           uuid not null references public.manuscripts(id) on delete restrict,
  manuscript_version_id   uuid not null,
  content_hash            text not null,
  workflow_id             uuid null,
  expert_key              text not null default 'line_editor',
  expert_version          text not null,
  definition_hash         text not null,
  perspective             text not null default 'prose_craft',
  authoritative           boolean not null default false,
  lifecycle_status        text not null default 'active',
  provider                text null,
  model                   text null,
  review_json             jsonb not null,
  metadata                jsonb not null default '{}'::jsonb,
  created_at              timestamptz not null default now(),

  constraint line_editor_draft_reviews_expert_check check (
    expert_key = 'line_editor'
  ),
  constraint line_editor_draft_reviews_perspective_check check (
    perspective = 'prose_craft'
  ),
  constraint line_editor_draft_reviews_authoritative_check check (
    authoritative = false
  ),
  constraint line_editor_draft_reviews_lifecycle_check check (
    lifecycle_status in ('active', 'superseded')
  ),
  constraint line_editor_draft_reviews_hash_format check (
    content_hash ~ '^[a-f0-9]{64}$'
    and definition_hash ~ '^[a-f0-9]{64}$'
  ),
  constraint line_editor_draft_reviews_version_fk foreign key (
    manuscript_version_id, manuscript_id
  ) references public.manuscript_versions(id, manuscript_id) on delete restrict
);

create unique index if not exists line_editor_draft_one_active_per_version
  on public.line_editor_draft_reviews (manuscript_version_id)
  where lifecycle_status = 'active';

create index if not exists line_editor_draft_manuscript_idx
  on public.line_editor_draft_reviews (manuscript_id, created_at desc);

-- RLS: service-role writes only (same posture as editorial_workflows / archivist staging).
alter table public.developmental_editor_draft_reviews enable row level security;
alter table public.line_editor_draft_reviews enable row level security;

revoke insert, update, delete on public.developmental_editor_draft_reviews from anon, authenticated;
revoke insert, update, delete on public.line_editor_draft_reviews from anon, authenticated;

create policy developmental_editor_draft_reviews_select_anon
  on public.developmental_editor_draft_reviews
  for select to anon, authenticated using (false);

create policy line_editor_draft_reviews_select_anon
  on public.line_editor_draft_reviews
  for select to anon, authenticated using (false);

-- ---------------------------------------------------------------------------
-- publish_developmental_editor_review_draft
-- ---------------------------------------------------------------------------
create or replace function public.publish_developmental_editor_review_draft(
  p_manuscript_id uuid,
  p_manuscript_version_id uuid,
  p_content_hash text,
  p_workflow_id uuid,
  p_expert_version text,
  p_definition_hash text,
  p_provider text,
  p_model text,
  p_review jsonb,
  p_metadata jsonb default '{}'::jsonb
) returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_new_id uuid;
  v_review jsonb;
begin
  if p_manuscript_id is null then
    raise exception 'MISSING_MANUSCRIPT_ID';
  end if;
  if p_manuscript_version_id is null then
    raise exception 'MISSING_MANUSCRIPT_VERSION_ID';
  end if;
  if p_content_hash is null or p_content_hash !~ '^[a-f0-9]{64}$' then
    raise exception 'INVALID_CONTENT_HASH';
  end if;
  if p_definition_hash is null or p_definition_hash !~ '^[a-f0-9]{64}$' then
    raise exception 'INVALID_DEFINITION_HASH';
  end if;
  if nullif(trim(coalesce(p_expert_version, '')), '') is null then
    raise exception 'MISSING_EXPERT_VERSION';
  end if;
  if p_review is null or p_review = 'null'::jsonb or jsonb_typeof(p_review) <> 'object' then
    raise exception 'MISSING_REVIEW_JSON';
  end if;
  if coalesce(p_review->>'expert_key', '') <> 'developmental_editor' then
    raise exception 'INVALID_EXPERT_KEY:%', p_review->>'expert_key';
  end if;
  if coalesce((p_review->>'authoritative')::boolean, false) then
    raise exception 'AUTHORITATIVE_PUBLISH_FORBIDDEN';
  end if;

  -- Force non-authoritative draft shape regardless of payload.
  v_review := jsonb_set(p_review, '{authoritative}', 'false'::jsonb, true);

  perform public.acquire_manuscript_editorial_lock(p_manuscript_id);

  update public.developmental_editor_draft_reviews
  set lifecycle_status = 'superseded'
  where manuscript_version_id = p_manuscript_version_id
    and lifecycle_status = 'active';

  insert into public.developmental_editor_draft_reviews (
    manuscript_id,
    manuscript_version_id,
    content_hash,
    workflow_id,
    expert_key,
    expert_version,
    definition_hash,
    perspective,
    authoritative,
    lifecycle_status,
    provider,
    model,
    review_json,
    metadata
  ) values (
    p_manuscript_id,
    p_manuscript_version_id,
    p_content_hash,
    p_workflow_id,
    'developmental_editor',
    p_expert_version,
    p_definition_hash,
    'story_architecture',
    false,
    'active',
    nullif(trim(coalesce(p_provider, '')), ''),
    nullif(trim(coalesce(p_model, '')), ''),
    v_review,
    coalesce(p_metadata, '{}'::jsonb)
  )
  returning id into v_new_id;

  return jsonb_build_object(
    'review_id', v_new_id,
    'rpc_name', 'publish_developmental_editor_review_draft',
    'authoritative', false,
    'lifecycle_status', 'active'
  );
end;
$$;

revoke all on function public.publish_developmental_editor_review_draft(
  uuid, uuid, text, uuid, text, text, text, text, jsonb, jsonb
) from public;
revoke execute on function public.publish_developmental_editor_review_draft(
  uuid, uuid, text, uuid, text, text, text, text, jsonb, jsonb
) from anon;
revoke execute on function public.publish_developmental_editor_review_draft(
  uuid, uuid, text, uuid, text, text, text, text, jsonb, jsonb
) from authenticated;
grant execute on function public.publish_developmental_editor_review_draft(
  uuid, uuid, text, uuid, text, text, text, text, jsonb, jsonb
) to service_role;

-- ---------------------------------------------------------------------------
-- publish_line_editor_review_draft
-- ---------------------------------------------------------------------------
create or replace function public.publish_line_editor_review_draft(
  p_manuscript_id uuid,
  p_manuscript_version_id uuid,
  p_content_hash text,
  p_workflow_id uuid,
  p_expert_version text,
  p_definition_hash text,
  p_provider text,
  p_model text,
  p_review jsonb,
  p_metadata jsonb default '{}'::jsonb
) returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_new_id uuid;
  v_review jsonb;
begin
  if p_manuscript_id is null then
    raise exception 'MISSING_MANUSCRIPT_ID';
  end if;
  if p_manuscript_version_id is null then
    raise exception 'MISSING_MANUSCRIPT_VERSION_ID';
  end if;
  if p_content_hash is null or p_content_hash !~ '^[a-f0-9]{64}$' then
    raise exception 'INVALID_CONTENT_HASH';
  end if;
  if p_definition_hash is null or p_definition_hash !~ '^[a-f0-9]{64}$' then
    raise exception 'INVALID_DEFINITION_HASH';
  end if;
  if nullif(trim(coalesce(p_expert_version, '')), '') is null then
    raise exception 'MISSING_EXPERT_VERSION';
  end if;
  if p_review is null or p_review = 'null'::jsonb or jsonb_typeof(p_review) <> 'object' then
    raise exception 'MISSING_REVIEW_JSON';
  end if;
  if coalesce(p_review->>'expert_key', '') <> 'line_editor' then
    raise exception 'INVALID_EXPERT_KEY:%', p_review->>'expert_key';
  end if;
  if coalesce((p_review->>'authoritative')::boolean, false) then
    raise exception 'AUTHORITATIVE_PUBLISH_FORBIDDEN';
  end if;

  v_review := jsonb_set(p_review, '{authoritative}', 'false'::jsonb, true);

  perform public.acquire_manuscript_editorial_lock(p_manuscript_id);

  update public.line_editor_draft_reviews
  set lifecycle_status = 'superseded'
  where manuscript_version_id = p_manuscript_version_id
    and lifecycle_status = 'active';

  insert into public.line_editor_draft_reviews (
    manuscript_id,
    manuscript_version_id,
    content_hash,
    workflow_id,
    expert_key,
    expert_version,
    definition_hash,
    perspective,
    authoritative,
    lifecycle_status,
    provider,
    model,
    review_json,
    metadata
  ) values (
    p_manuscript_id,
    p_manuscript_version_id,
    p_content_hash,
    p_workflow_id,
    'line_editor',
    p_expert_version,
    p_definition_hash,
    'prose_craft',
    false,
    'active',
    nullif(trim(coalesce(p_provider, '')), ''),
    nullif(trim(coalesce(p_model, '')), ''),
    v_review,
    coalesce(p_metadata, '{}'::jsonb)
  )
  returning id into v_new_id;

  return jsonb_build_object(
    'review_id', v_new_id,
    'rpc_name', 'publish_line_editor_review_draft',
    'authoritative', false,
    'lifecycle_status', 'active'
  );
end;
$$;

revoke all on function public.publish_line_editor_review_draft(
  uuid, uuid, text, uuid, text, text, text, text, jsonb, jsonb
) from public;
revoke execute on function public.publish_line_editor_review_draft(
  uuid, uuid, text, uuid, text, text, text, text, jsonb, jsonb
) from anon;
revoke execute on function public.publish_line_editor_review_draft(
  uuid, uuid, text, uuid, text, text, text, text, jsonb, jsonb
) from authenticated;
grant execute on function public.publish_line_editor_review_draft(
  uuid, uuid, text, uuid, text, text, text, text, jsonb, jsonb
) to service_role;

COMMIT;
