-- SmartHost AI — 0100: extensions, schemas, shared trigger functions
-- Isolation key across the schema: owner_id (= OWNER's profiles.id = auth.users.id).

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;
create extension if not exists btree_gist with schema extensions;

-- Helpers used by RLS policies and SECURITY DEFINER functions live here.
-- This schema must NOT be added to the API's exposed schemas.
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated, service_role;

-- updated_at maintenance
create or replace function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- Today's date in Vietnam (business dates / billing periods)
create or replace function private.today_vn()
returns date
language sql
stable
set search_path = ''
as $$
  select (now() at time zone 'Asia/Ho_Chi_Minh')::date;
$$;

-- Safe text → uuid cast (storage paths); returns null instead of raising
create or replace function private.try_uuid(p text)
returns uuid
language plpgsql
immutable
set search_path = ''
as $$
begin
  return p::uuid;
exception when others then
  return null;
end;
$$;
