-- Homi — 20261216000600: renter rates a finished repair (1–5 stars + short comment), once
-- docs/DATABASE_DESIGN.md §2 (maintenance_requests.rating*), §4 (rate_maintenance_request)
-- Additive only (nullable columns). Rollback block at the end.
--
-- Security model
--   * Only the renter the request belongs to may rate: the caller must be a `tenants` row of the SAME owner linked to their
--     login, and that row is the request's tenant_id, or the caller reported it themselves. Staff who reported a repair are
--     not renters of the owner, so they cannot rate. Anyone else → MAINTENANCE_NOT_FOUND (no existence oracle).
--   * The rating columns are written only inside public.rate_maintenance_request() (SECURITY DEFINER). Owner-side users keep
--     their UPDATE on maintenance_requests for status/assignee/cost, but a trigger refuses any change of the rating columns
--     made directly by an API role (authenticated/anon) — so an owner cannot fake or erase a renter's review.

alter table public.maintenance_requests
  add column rating          smallint check (rating is null or rating between 1 and 5),
  add column rating_comment  text check (rating_comment is null or char_length(rating_comment) <= 500),
  add column rated_at        timestamptz,
  add column rated_by        uuid references public.profiles (id) on delete set null,
  add constraint maintenance_rating_complete check ((rating is null) = (rated_at is null));

create index maintenance_rated_idx on public.maintenance_requests (owner_id, rated_at desc) where rating is not null;

create or replace function private.guard_maintenance_rating()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- current_user is the function owner inside SECURITY DEFINER functions, the API role for direct PostgREST writes
  if current_user in ('authenticated', 'anon')
     and (new.rating is distinct from old.rating or new.rating_comment is distinct from old.rating_comment
          or new.rated_at is distinct from old.rated_at or new.rated_by is distinct from old.rated_by) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger guard_maintenance_rating before update on public.maintenance_requests
  for each row execute function private.guard_maintenance_rating();

create or replace function public.rate_maintenance_request(p_request_id uuid, p_rating integer, p_comment text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_m public.maintenance_requests;
  v_comment text := nullif(trim(coalesce(p_comment, '')), '');
begin
  if v_uid is null then perform private.forbid(); end if;
  select * into v_m from public.maintenance_requests where id = p_request_id for update;
  if not found or not exists (
    select 1 from public.tenants t
     where t.user_id = v_uid and t.owner_id = v_m.owner_id
       and (t.id = v_m.tenant_id or v_m.reported_by = v_uid)
  ) then
    raise exception 'MAINTENANCE_NOT_FOUND' using errcode = 'P0001';
  end if;
  if v_m.status not in ('resolved', 'closed') then
    raise exception 'MAINTENANCE_NOT_COMPLETED' using errcode = 'P0001';
  end if;
  if v_m.rating is not null then
    raise exception 'MAINTENANCE_ALREADY_RATED' using errcode = 'P0001';
  end if;
  if p_rating is null or p_rating < 1 or p_rating > 5 or (v_comment is not null and char_length(v_comment) > 500) then
    raise exception 'INVALID_INPUT' using errcode = 'P0001';
  end if;

  update public.maintenance_requests
     set rating = p_rating, rating_comment = v_comment, rated_at = now(), rated_by = v_uid
   where id = v_m.id;

  perform private.notify(v_m.owner_id, v_m.owner_id, 'maintenance_rated', 'Người thuê đánh giá sửa chữa',
    v_m.title || ': ' || p_rating || '/5 sao', jsonb_build_object('requestId', v_m.id, 'rating', p_rating));
  return v_m.id;
end;
$$;

revoke execute on function public.rate_maintenance_request(uuid, integer, text) from public, anon;
grant execute on function public.rate_maintenance_request(uuid, integer, text) to authenticated, service_role;
revoke all on function private.guard_maintenance_rating() from public, anon;

-- ────────────────────────────────────────────────────────────────────────────
-- ROLLBACK (manual, reviewed): drop function public.rate_maintenance_request(uuid, integer, text);
--   drop trigger guard_maintenance_rating on public.maintenance_requests; drop function private.guard_maintenance_rating();
--   drop index public.maintenance_rated_idx;
--   alter table public.maintenance_requests drop constraint maintenance_rating_complete,
--     drop column rated_by, drop column rated_at, drop column rating_comment, drop column rating;
-- ────────────────────────────────────────────────────────────────────────────
