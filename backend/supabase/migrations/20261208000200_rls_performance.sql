-- SmartHost AI — 20261208000200: RLS performance (evaluate access once per statement, not once per row).
--
-- WHY (measured, scripts/bench-rls.mjs → scripts/bench-results/rls-2026-12-08.md, PGlite, 291k rows):
--   select policies on the large tables called SECURITY DEFINER helpers (has_owner_access / can_access_room)
--   for EVERY row. Those functions cannot be inlined, so e.g. listing 25,200 invoices of one owner spent
--   531 ms in the per-row filter. Resolving the caller's accessible owners / staff rooms ONCE per statement
--   (InitPlan) cut server execution time 12–37× for OWNER/MANAGER and up to 36× for STAFF.
--
-- SEMANTICS ARE UNCHANGED (only SELECT policies are replaced; insert/update/delete policies are untouched):
--   * private.accessible_owner_ids(roles) returns exactly the owner ids for which has_owner_access(owner, roles) is true.
--   * private.staff_property_ids()/staff_room_ids() are exactly can_access_property/can_access_room's STAFF branch.
--   * Composite FKs (owner_id, room_id) → rooms and (owner_id, invoice_id) → invoices guarantee a row's owner_id
--     equals its room's / invoice's owner_id, so "owner_id ∈ accessible set" ≡ the old per-row calls.
--   The benchmark compares row counts of every query × role (OWNER/MANAGER/STAFF/TENANT) before/after and fails on any
--   difference; scripts/validate-migrations.mjs re-checks cross-owner, STAFF and TENANT isolation.
--
-- NOTE: `= any ((select f())::uuid[])` — the cast makes the sub-select a scalar (InitPlan, evaluated once);
-- without it Postgres treats it as a set-returning subquery of uuid[] rows.


-- Owner ids the current user may act for with one of p_roles (same rule as private.has_owner_access).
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
  ) x;
$$;

-- Properties assigned to the current user as an active STAFF member (same rule as can_access_property's 2nd branch).
create or replace function private.staff_property_ids()
returns uuid[]
language sql stable security definer
set search_path = ''
as $$
  select coalesce(array_agg(distinct ea.property_id), '{}')
  from public.employees e
  join public.employee_assignments ea on ea.employee_id = e.id and ea.owner_id = e.owner_id
  where e.user_id = (select auth.uid()) and e.status = 'active' and e.role = 'STAFF';
$$;

-- Rooms inside those properties (same rule as can_access_room's 2nd branch).
create or replace function private.staff_room_ids()
returns uuid[]
language sql stable security definer
set search_path = ''
as $$
  select coalesce(array_agg(r.id), '{}')
  from public.employees e
  join public.employee_assignments ea on ea.employee_id = e.id and ea.owner_id = e.owner_id
  join public.rooms r on r.owner_id = e.owner_id and r.property_id = ea.property_id
  where e.user_id = (select auth.uid()) and e.status = 'active' and e.role = 'STAFF';
$$;

revoke all on function private.accessible_owner_ids(text[]), private.staff_property_ids(), private.staff_room_ids() from public, anon;
grant execute on function private.accessible_owner_ids(text[]), private.staff_property_ids(), private.staff_room_ids()
  to authenticated, service_role;

-- ── select policies on the large tables ──────────────────────────────────────
-- Composite FKs (owner_id, room_id) → rooms and (owner_id, invoice_id) → invoices guarantee that a row's
-- owner_id equals its room's / invoice's owner_id, so "owner in accessible set" ≡ the old per-row helper calls.

drop policy if exists rooms_select on public.rooms;
create policy rooms_select on public.rooms for select to authenticated
  using (
    owner_id = any ((select private.accessible_owner_ids(array['OWNER', 'MANAGER']))::uuid[])
    or property_id = any ((select private.staff_property_ids())::uuid[])
    or id in (select private.my_room_ids())
    or (select private.is_super_admin())
  );

drop policy if exists tenants_select on public.tenants;
create policy tenants_select on public.tenants for select to authenticated
  using (owner_id = any ((select private.accessible_owner_ids())::uuid[]) or id in (select private.my_tenant_ids()));

drop policy if exists contracts_select on public.rental_contracts;
create policy contracts_select on public.rental_contracts for select to authenticated
  using (
    owner_id = any ((select private.accessible_owner_ids(array['OWNER', 'MANAGER']))::uuid[])
    or room_id = any ((select private.staff_room_ids())::uuid[])
    or id in (select private.my_contract_ids())
  );

drop policy if exists contract_tenants_select on public.contract_tenants;
create policy contract_tenants_select on public.contract_tenants for select to authenticated
  using (owner_id = any ((select private.accessible_owner_ids())::uuid[]) or contract_id in (select private.my_contract_ids()));

drop policy if exists readings_select on public.utility_readings;
create policy readings_select on public.utility_readings for select to authenticated
  using (
    owner_id = any ((select private.accessible_owner_ids(array['OWNER', 'MANAGER']))::uuid[])
    or room_id = any ((select private.staff_room_ids())::uuid[])
    or room_id in (select private.my_room_ids())
  );

drop policy if exists invoices_select on public.invoices;
create policy invoices_select on public.invoices for select to authenticated
  using (
    owner_id = any ((select private.accessible_owner_ids(array['OWNER', 'MANAGER']))::uuid[])
    or room_id = any ((select private.staff_room_ids())::uuid[])
    or (contract_id in (select private.my_contract_ids()) and status <> 'draft')
  );

-- Fast path first; the original correlated check stays as the fallback (STAFF / TENANT), so the visible set
-- is still exactly "items whose invoice is visible".
drop policy if exists invoice_items_select on public.invoice_items;
create policy invoice_items_select on public.invoice_items for select to authenticated
  using (
    owner_id = any ((select private.accessible_owner_ids(array['OWNER', 'MANAGER']))::uuid[])
    or exists (select 1 from public.invoices i where i.id = invoice_id)
  );

drop policy if exists payments_select on public.payments;
create policy payments_select on public.payments for select to authenticated
  using (
    owner_id = any ((select private.accessible_owner_ids(array['OWNER', 'MANAGER']))::uuid[])
    or exists (
      select 1 from public.invoices i
      where i.id = invoice_id and i.contract_id in (select private.my_contract_ids())
    )
    or (select private.is_super_admin())
  );

drop policy if exists maintenance_select on public.maintenance_requests;
create policy maintenance_select on public.maintenance_requests for select to authenticated
  using (
    owner_id = any ((select private.accessible_owner_ids(array['OWNER', 'MANAGER']))::uuid[])
    or room_id = any ((select private.staff_room_ids())::uuid[])
    or tenant_id in (select private.my_tenant_ids())
    or reported_by = (select auth.uid())
  );

drop policy if exists audit_logs_select on public.audit_logs;
create policy audit_logs_select on public.audit_logs for select to authenticated
  using (owner_id = any ((select private.accessible_owner_ids(array['OWNER']))::uuid[]) or (select private.is_super_admin()));
