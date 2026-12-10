-- SmartHost AI — 20261208000100: observability (auth events, telemetry, traceable audit log) + rate limiting
-- docs/LOGGING_ARCHITECTURE.md · docs/PERFORMANCE_ARCHITECTURE.md
-- Additive only (expand step). Rollback: see the "ROLLBACK" block at the end of this file.

-- ───────────────────────────────────────────────────────────────────────────
-- 1. Audit log: event_id (idempotency / external reference), request_id (trace), metadata
-- ───────────────────────────────────────────────────────────────────────────
alter table public.audit_logs
  add column event_id   uuid  not null default gen_random_uuid(),
  add column request_id text,
  add column metadata   jsonb not null default '{}'::jsonb;
create unique index audit_logs_event_id_key on public.audit_logs (event_id);

-- PostgREST exposes the incoming HTTP headers as the GUC `request.headers` (JSON). The web app sends
-- `x-request-id` on every Supabase call, so trigger-written audit rows carry the same trace id as the app logs.
-- (xác minh với tài liệu PostgREST "Accessing request headers" trên Supabase thật)
create or replace function private.request_header(p_name text)
returns text
language sql stable
set search_path = ''
as $$
  select nullif(current_setting('request.headers', true), '')::json ->> lower(p_name);
$$;

create or replace function private.audit_row()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row jsonb := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
begin
  insert into public.audit_logs (owner_id, actor_id, action, entity_type, entity_id, before, after,
                                 request_id, ip, user_agent)
  values (
    (v_row ->> 'owner_id')::uuid,
    (select auth.uid()),
    tg_table_name || '.' || lower(tg_op),
    tg_table_name,
    v_row ->> 'id',
    case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end,
    case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end,
    left(private.request_header('x-request-id'), 64),
    left(split_part(coalesce(private.request_header('x-forwarded-for'), ''), ',', 1), 64),
    left(private.request_header('user-agent'), 256)
  );
  return null;
end;
$$;

-- Rooms are core business data too (create / edit / status change) — audit them as well.
create trigger audit after insert or update or delete on public.rooms
  for each row execute function private.audit_row();

-- ───────────────────────────────────────────────────────────────────────────
-- 2. Authentication events — written ONLY by the backend (service role), never by the browser.
-- ───────────────────────────────────────────────────────────────────────────
create table public.auth_events (
  id          bigint generated always as identity primary key,
  event_id    uuid not null unique,
  event_type  text not null check (event_type in (
                'login_success', 'login_failure', 'logout', 'signup', 'password_reset_requested',
                'password_changed', 'rate_limited', 'suspicious')),
  user_id     uuid,            -- no FK: the event must outlive account deletion
  email_hmac  text,            -- HMAC(email) for brute-force correlation; raw email is never stored
  ip          text,
  user_agent  text check (char_length(user_agent) <= 256),
  request_id  text check (char_length(request_id) <= 64),
  metadata    jsonb not null default '{}'::jsonb check (pg_column_size(metadata) <= 2048),
  created_at  timestamptz not null default now()
);
create index auth_events_user_idx  on public.auth_events (user_id, created_at desc) where user_id is not null;
create index auth_events_ip_idx    on public.auth_events (ip, created_at desc);
create index auth_events_email_idx on public.auth_events (email_hmac, created_at desc) where email_hmac is not null;
create index auth_events_type_idx  on public.auth_events (event_type, created_at desc);

alter table public.auth_events enable row level security;
-- Platform admins see everything; a signed-in user sees their own sign-in history. No write policies.
create policy auth_events_select on public.auth_events for select to authenticated
  using ((select private.is_super_admin()) or user_id = (select auth.uid()));

create trigger auth_events_immutable before update or delete on public.auth_events
  for each row execute function private.block_audit_mutation();

-- ───────────────────────────────────────────────────────────────────────────
-- 3. Application telemetry (best-effort, batched, idempotent, short retention)
-- ───────────────────────────────────────────────────────────────────────────
create table public.telemetry_events (
  id           bigint generated always as identity primary key,
  event_id     uuid not null unique,
  event_type   text not null check (event_type ~ '^[a-z0-9_.]{1,64}$'),
  user_id      uuid,
  occurred_at  timestamptz not null,
  received_at  timestamptz not null default now(),
  request_id   text check (char_length(request_id) <= 64),
  props        jsonb not null default '{}'::jsonb check (pg_column_size(props) <= 4096)
);
create index telemetry_events_received_idx on public.telemetry_events (received_at);
create index telemetry_events_type_idx on public.telemetry_events (event_type, received_at desc);

alter table public.telemetry_events enable row level security;
create policy telemetry_events_select on public.telemetry_events for select to authenticated
  using ((select private.is_super_admin()));

-- One statement per batch (not per event). Duplicates (client retries) are ignored by event_id.
create or replace function public.ingest_telemetry(p_events jsonb, p_user_id uuid, p_request_id text)
returns table (accepted integer, duplicates integer)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_total integer;
  v_inserted integer;
begin
  if jsonb_typeof(p_events) <> 'array' then
    raise exception 'INVALID_ARGUMENT' using errcode = 'P0001';
  end if;
  v_total := jsonb_array_length(p_events);
  if v_total = 0 or v_total > 50 then
    raise exception 'INVALID_ARGUMENT' using errcode = 'P0001';
  end if;

  insert into public.telemetry_events (event_id, event_type, user_id, occurred_at, request_id, props)
  select e.event_id, e.type, p_user_id,
         -- clamp client clocks: never in the future, never older than 7 days
         least(greatest(coalesce(e.ts, now()), now() - interval '7 days'), now()),
         left(p_request_id, 64),
         coalesce(e.props, '{}'::jsonb)
  from jsonb_to_recordset(p_events) as e(event_id uuid, type text, ts timestamptz, props jsonb)
  on conflict (event_id) do nothing;
  get diagnostics v_inserted = row_count;

  return query select v_inserted, v_total - v_inserted;
end;
$$;

create or replace function private.purge_telemetry(p_retention_days integer default 30)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare v_deleted integer;
begin
  delete from public.telemetry_events where received_at < now() - make_interval(days => p_retention_days);
  get diagnostics v_deleted = row_count;
  return v_deleted;
end;
$$;

-- ───────────────────────────────────────────────────────────────────────────
-- 4. Rate limiting — fixed window counters shared by every app instance (stateless app tier).
--    UNLOGGED: counters are disposable; after a DB crash they reset (acceptable for rate limits,
--    and it avoids WAL traffic for every request). No Redis needed at the target load.
-- ───────────────────────────────────────────────────────────────────────────
create unlogged table private.rate_limit_counters (
  bucket        text not null check (char_length(bucket) <= 200),
  window_start  timestamptz not null,
  hits          integer not null default 0,
  primary key (bucket, window_start)
);

create or replace function public.rate_limit_hit(p_bucket text, p_limit integer, p_window_seconds integer)
returns table (allowed boolean, remaining integer, retry_after_seconds integer)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_start timestamptz;
  v_hits integer;
begin
  if p_bucket is null or char_length(p_bucket) > 200 or p_limit < 1 or p_window_seconds < 1 or p_window_seconds > 86400 then
    raise exception 'INVALID_ARGUMENT' using errcode = 'P0001';
  end if;
  v_start := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);

  insert into private.rate_limit_counters as c (bucket, window_start, hits)
  values (p_bucket, v_start, 1)
  on conflict (bucket, window_start) do update set hits = c.hits + 1
  returning c.hits into v_hits;

  return query select
    v_hits <= p_limit,
    greatest(p_limit - v_hits, 0),
    case when v_hits <= p_limit then 0
         else greatest(1, ceil(extract(epoch from (v_start + make_interval(secs => p_window_seconds) - now())))::integer)
    end;
end;
$$;

create or replace function private.purge_rate_limit_counters()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare v_deleted integer;
begin
  delete from private.rate_limit_counters where window_start < now() - interval '1 day';
  get diagnostics v_deleted = row_count;
  return v_deleted;
end;
$$;

-- ───────────────────────────────────────────────────────────────────────────
-- 5. Privileges. On Supabase, default privileges grant new tables to anon/authenticated —
--    revoke explicitly. Writes to these tables happen only via the service role (server).
-- ───────────────────────────────────────────────────────────────────────────
revoke all on public.auth_events, public.telemetry_events from anon, authenticated;
grant select on public.auth_events, public.telemetry_events to authenticated;   -- rows still filtered by RLS
grant all on public.auth_events, public.telemetry_events to service_role;
grant usage, select on all sequences in schema public to service_role;

revoke execute on function public.ingest_telemetry(jsonb, uuid, text) from public, anon, authenticated;
revoke execute on function public.rate_limit_hit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.ingest_telemetry(jsonb, uuid, text) to service_role;
grant execute on function public.rate_limit_hit(text, integer, integer) to service_role;
revoke all on function private.purge_telemetry(integer), private.purge_rate_limit_counters(), private.request_header(text)
  from public, anon, authenticated;
grant execute on function private.request_header(text) to authenticated, service_role; -- used inside triggers
revoke all on private.rate_limit_counters from public, anon, authenticated;

-- ───────────────────────────────────────────────────────────────────────────
-- ROLLBACK (manual, reviewed): drop function public.rate_limit_hit(text,integer,integer);
--   drop function private.purge_rate_limit_counters(); drop table private.rate_limit_counters;
--   drop function public.ingest_telemetry(jsonb,uuid,text); drop function private.purge_telemetry(integer);
--   drop table public.telemetry_events; drop table public.auth_events; drop trigger audit on public.rooms;
--   restore private.audit_row() from 20261207000900_triggers.sql; drop function private.request_header(text);
--   alter table public.audit_logs drop column metadata, drop column request_id, drop column event_id;
-- ───────────────────────────────────────────────────────────────────────────
