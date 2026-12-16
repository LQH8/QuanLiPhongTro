-- Homi — 20261216000700: platform admin locks / unlocks a landlord account (no data is deleted)
-- docs/DATABASE_DESIGN.md §2 (profiles.locked_*), §3 (lock in the access helpers), §4 (admin_set_owner_lock)
-- Additive + `create or replace` of access helpers with the same semantics PLUS "owner not locked". Rollback at the end.
--
-- Enforcement (database = last line of defence, the web session strips owner-side roles on top of it):
--   * A locked owner id is removed from EVERY owner-side access path: private.has_owner_access, private.accessible_owner_ids
--     (InitPlan fast path), and the STAFF helpers (can_access_property, staff_property_ids, staff_room_ids). So the owner AND
--     all of their MANAGER/STAFF lose read and write access to that owner's business data, RPCs included (they all check
--     these helpers). Renters are unaffected (their path is tenants.user_id → contract_tenants): they still see invoices and
--     the SePay webhook (service role) still records payments.
--   * profiles.locked_* are not client-writable (column grant on profiles is full_name, phone, avatar_url only — SEC-009).
--   * Only SUPER_ADMIN can call admin_set_owner_lock(); a reason is mandatory; every change writes audit_logs.

alter table public.profiles
  add column locked_at      timestamptz,
  add column locked_reason  text check (locked_reason is null or char_length(locked_reason) between 5 and 500),
  add column locked_by      uuid references public.profiles (id) on delete set null,
  add constraint profiles_lock_complete check ((locked_at is null) = (locked_reason is null));

create index profiles_locked_idx on public.profiles (id) where locked_at is not null;

create or replace function private.owner_is_locked(p_owner_id uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (select 1 from public.profiles p where p.id = p_owner_id and p.locked_at is not null);
$$;

-- ── access helpers: same rules as 0600 / 0200 (rls_performance), plus "the owner is not locked" ───────────
create or replace function private.has_owner_access(
  p_owner_id uuid,
  p_roles text[] default array['OWNER', 'MANAGER', 'STAFF']
)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select p_owner_id is not null and not private.owner_is_locked(p_owner_id) and (
    ('OWNER' = any (p_roles) and p_owner_id = (select auth.uid()))
    or exists (
      select 1 from public.employees e
      where e.owner_id = p_owner_id
        and e.user_id = (select auth.uid())
        and e.status = 'active'
        and e.role = any (p_roles)
    )
  );
$$;

create or replace function private.can_access_property(p_owner_id uuid, p_property_id uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select private.has_owner_access(p_owner_id, array['OWNER', 'MANAGER'])
      or (not private.owner_is_locked(p_owner_id) and exists (
        select 1
        from public.employees e
        join public.employee_assignments ea on ea.employee_id = e.id
        where e.owner_id = p_owner_id
          and e.user_id = (select auth.uid())
          and e.status = 'active'
          and e.role = 'STAFF'
          and ea.property_id = p_property_id
      ));
$$;

create or replace function private.accessible_owner_ids(
  p_roles text[] default array['OWNER', 'MANAGER', 'STAFF']
)
returns uuid[]
language sql stable security definer
set search_path = ''
as $$
  select coalesce(array_agg(x.owner_id), '{}')
  from (
    select (select auth.uid()) as owner_id
    where 'OWNER' = any (p_roles) and (select auth.uid()) is not null
    union
    select e.owner_id
    from public.employees e
    where e.user_id = (select auth.uid()) and e.status = 'active' and e.role = any (p_roles)
  ) x
  where not exists (select 1 from public.profiles p where p.id = x.owner_id and p.locked_at is not null);
$$;

create or replace function private.staff_property_ids()
returns uuid[]
language sql stable security definer
set search_path = ''
as $$
  select coalesce(array_agg(distinct ea.property_id), '{}')
  from public.employees e
  join public.employee_assignments ea on ea.employee_id = e.id and ea.owner_id = e.owner_id
  join public.profiles o on o.id = e.owner_id and o.locked_at is null
  where e.user_id = (select auth.uid()) and e.status = 'active' and e.role = 'STAFF';
$$;

create or replace function private.staff_room_ids()
returns uuid[]
language sql stable security definer
set search_path = ''
as $$
  select coalesce(array_agg(r.id), '{}')
  from public.employees e
  join public.employee_assignments ea on ea.employee_id = e.id and ea.owner_id = e.owner_id
  join public.profiles o on o.id = e.owner_id and o.locked_at is null
  join public.rooms r on r.owner_id = e.owner_id and r.property_id = ea.property_id
  where e.user_id = (select auth.uid()) and e.status = 'active' and e.role = 'STAFF';
$$;

-- ── session context: same as 20261216000300 (employee roles only from ACTIVE employment) + `owner_locked` ───
create or replace function public.current_session_context()
returns jsonb
language sql stable security definer
set search_path = ''
as $$
  with ctx as (
    select coalesce(
      (select ur.user_id from public.user_roles ur where ur.user_id = (select auth.uid()) and ur.role = 'OWNER'),
      (select e.owner_id from public.employees e
       where e.user_id = (select auth.uid()) and e.status = 'active'
       order by e.joined_at asc nulls last, e.id asc limit 1)
    ) as owner_id
  )
  select jsonb_build_object(
    'user_id', (select auth.uid()),
    'full_name', (select p.full_name from public.profiles p where p.id = (select auth.uid())),
    'email', (select p.email from public.profiles p where p.id = (select auth.uid())),
    'roles', coalesce((
      select jsonb_agg(distinct r.role) from (
        select ur.role from public.user_roles ur
        where ur.user_id = (select auth.uid()) and ur.role not in ('MANAGER', 'STAFF')
        union
        select e.role from public.employees e where e.user_id = (select auth.uid()) and e.status = 'active'
      ) r
    ), '[]'::jsonb),
    'owner_id', (select owner_id from ctx),
    'owner_locked', coalesce((select private.owner_is_locked(owner_id) from ctx), false)
  )
  where (select auth.uid()) is not null;
$$;

-- Lock state of the caller's OWN owner context (own account, else earliest accepted employment). Used by the web session.
create or replace function public.my_account_lock()
returns table (owner_id uuid, locked boolean, locked_at timestamptz, locked_reason text)
language sql stable security definer
set search_path = ''
as $$
  with ctx as (
    select coalesce(
      (select ur.user_id from public.user_roles ur where ur.user_id = (select auth.uid()) and ur.role = 'OWNER'),
      (select e.owner_id from public.employees e
       where e.user_id = (select auth.uid()) and e.status = 'active'
       order by e.joined_at asc nulls last, e.id asc limit 1)
    ) as owner_id
  )
  select ctx.owner_id, p.locked_at is not null, p.locked_at,
         -- the reason is shown to the owner only, not to their employees
         case when ctx.owner_id = (select auth.uid()) then p.locked_reason end
    from ctx join public.profiles p on p.id = ctx.owner_id
   where (select auth.uid()) is not null;
$$;

-- ── admin action ──────────────────────────────────────────────────────────
create or replace function public.admin_set_owner_lock(p_owner_id uuid, p_locked boolean, p_reason text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_reason text := trim(coalesce(p_reason, ''));
  v_before public.profiles;
begin
  if not private.is_super_admin() then perform private.forbid(); end if;
  if p_locked is null or char_length(v_reason) < 5 or char_length(v_reason) > 500 then
    raise exception 'INVALID_INPUT' using errcode = 'P0001';
  end if;
  -- only landlord accounts; never a platform admin (also blocks locking yourself)
  if not exists (select 1 from public.user_roles ur where ur.user_id = p_owner_id and ur.role = 'OWNER')
     or exists (select 1 from public.user_roles ur where ur.user_id = p_owner_id and ur.role = 'SUPER_ADMIN') then
    raise exception 'OWNER_NOT_FOUND' using errcode = 'P0001';
  end if;
  select * into v_before from public.profiles where id = p_owner_id for update;
  if (v_before.locked_at is not null) = p_locked then
    raise exception 'INVALID_STATE' using errcode = 'P0001';
  end if;

  if p_locked then
    update public.profiles set locked_at = now(), locked_reason = v_reason, locked_by = v_uid where id = p_owner_id;
  else
    update public.profiles set locked_at = null, locked_reason = null, locked_by = null where id = p_owner_id;
  end if;

  insert into public.audit_logs (owner_id, actor_id, action, entity_type, entity_id, before, after, metadata)
  values (
    p_owner_id, v_uid, case when p_locked then 'account.locked' else 'account.unlocked' end, 'profiles', p_owner_id::text,
    jsonb_build_object('locked_at', v_before.locked_at, 'locked_reason', v_before.locked_reason),
    (select jsonb_build_object('locked_at', p.locked_at, 'locked_reason', p.locked_reason) from public.profiles p where p.id = p_owner_id),
    jsonb_build_object('reason', v_reason)
  );
  return p_owner_id;
end;
$$;

-- admin_list_owners: + lock columns (return type changes → drop and recreate; same access rule)
drop function if exists public.admin_list_owners();
create function public.admin_list_owners()
returns table (
  owner_id uuid, full_name text, email text, phone text, plan_code text, verification_status text,
  property_count bigint, room_count bigint, created_at timestamptz, locked_at timestamptz, locked_reason text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.is_super_admin() then perform private.forbid(); end if;
  return query
  select p.id, p.full_name, p.email, p.phone,
         (select sp.code from public.subscriptions s join public.subscription_plans sp on sp.id = s.plan_id
           where s.owner_id = p.id and s.status in ('trialing', 'active', 'past_due') limit 1),
         coalesce((select v.status from public.owner_verifications v where v.owner_id = p.id
                   order by v.submitted_at desc limit 1), 'none'),
         (select count(*) from public.properties pr where pr.owner_id = p.id),
         (select count(*) from public.rooms r where r.owner_id = p.id),
         ur.created_at, p.locked_at, p.locked_reason
    from public.user_roles ur
    join public.profiles p on p.id = ur.user_id
   where ur.role = 'OWNER'
   order by ur.created_at desc;
end;
$$;

revoke execute on function public.admin_set_owner_lock(uuid, boolean, text), public.admin_list_owners(),
  public.my_account_lock(), public.current_session_context() from public, anon;
grant execute on function public.admin_set_owner_lock(uuid, boolean, text), public.admin_list_owners(),
  public.my_account_lock(), public.current_session_context() to authenticated, service_role;
-- only ever called from inside SECURITY DEFINER helpers → API roles need no EXECUTE (no "is X locked?" oracle)
revoke all on function private.owner_is_locked(uuid) from public, anon, authenticated;
grant execute on function private.owner_is_locked(uuid) to service_role;

-- ────────────────────────────────────────────────────────────────────────────
-- ROLLBACK (manual, reviewed): unlock first (update public.profiles set locked_at = null, locked_reason = null, locked_by = null);
--   recreate has_owner_access / can_access_property (20261207000600), accessible_owner_ids / staff_property_ids /
--   staff_room_ids (20261208000200), current_session_context (20261208000300), admin_list_owners (20261207000800);
--   drop function public.admin_set_owner_lock(uuid, boolean, text), public.my_account_lock(), private.owner_is_locked(uuid);
--   alter table public.profiles drop constraint profiles_lock_complete, drop column locked_by, drop column locked_reason,
--     drop column locked_at;
-- ────────────────────────────────────────────────────────────────────────────
