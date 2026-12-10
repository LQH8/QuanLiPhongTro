-- SmartHost AI — 0600: RLS helper functions (schema private, SECURITY DEFINER, empty search_path)
-- SECURITY DEFINER lets helpers read employees/tenants without recursing into those tables' own policies.

create or replace function private.is_super_admin()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.user_roles ur
    where ur.user_id = (select auth.uid()) and ur.role = 'SUPER_ADMIN'
  );
$$;

-- Callers acting as the platform backend (webhook, cron): service_role JWT or a direct DB superuser session.
create or replace function private.is_service_role()
returns boolean
language sql stable
set search_path = ''
as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', '') = 'service_role'
      or session_user in ('postgres', 'supabase_admin');
$$;

-- OWNER of p_owner_id, or an ACTIVE employee of that owner with one of p_roles.
create or replace function private.has_owner_access(
  p_owner_id uuid,
  p_roles text[] default array['OWNER', 'MANAGER', 'STAFF']
)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select p_owner_id is not null and (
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

-- OWNER and MANAGER: every property of the owner. STAFF: only assigned properties.
create or replace function private.can_access_property(p_owner_id uuid, p_property_id uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select private.has_owner_access(p_owner_id, array['OWNER', 'MANAGER'])
      or exists (
        select 1
        from public.employees e
        join public.employee_assignments ea on ea.employee_id = e.id
        where e.owner_id = p_owner_id
          and e.user_id = (select auth.uid())
          and e.status = 'active'
          and e.role = 'STAFF'
          and ea.property_id = p_property_id
      );
$$;

create or replace function private.can_access_room(p_owner_id uuid, p_room_id uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select private.has_owner_access(p_owner_id, array['OWNER', 'MANAGER'])
      or exists (
        select 1 from public.rooms r
        where r.id = p_room_id and r.owner_id = p_owner_id
          and private.can_access_property(r.owner_id, r.property_id)
      );
$$;

-- Tenant (renter) side: rows of `tenants` linked to the current login
create or replace function private.my_tenant_ids()
returns setof uuid
language sql stable security definer
set search_path = ''
as $$
  select t.id from public.tenants t where t.user_id = (select auth.uid());
$$;

create or replace function private.my_contract_ids()
returns setof uuid
language sql stable security definer
set search_path = ''
as $$
  select ct.contract_id
  from public.contract_tenants ct
  join public.tenants t on t.id = ct.tenant_id
  where t.user_id = (select auth.uid());
$$;

-- Rooms the current tenant lives in (active contracts only)
create or replace function private.my_room_ids()
returns setof uuid
language sql stable security definer
set search_path = ''
as $$
  select c.room_id
  from public.rental_contracts c
  join public.contract_tenants ct on ct.contract_id = c.id and ct.left_at is null
  join public.tenants t on t.id = ct.tenant_id
  where t.user_id = (select auth.uid()) and c.status = 'active';
$$;

create or replace function private.is_tenant_of_owner(p_owner_id uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.tenants t
    where t.owner_id = p_owner_id and t.user_id = (select auth.uid())
  );
$$;

revoke all on all functions in schema private from public, anon;
grant execute on all functions in schema private to authenticated, service_role;
