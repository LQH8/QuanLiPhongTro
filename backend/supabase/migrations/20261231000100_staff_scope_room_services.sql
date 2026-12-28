-- Homi — 20261231000100: staff & manager fixes + services per room
-- docs/DATABASE_DESIGN.md §Nhân viên, §Dịch vụ theo phòng · skill multi-tenant-security
--
-- §1 update_employee / cancel_employee_invite   OWNER edits name, phone, role and properties; withdraws an unaccepted invite
-- §2 accept_employee_invite                     a landlord account is refused (its session always opens its OWN data)
-- §3 subscriptions_select                       MANAGER reads the plan (the web otherwise shows the free limits)
-- §4 tenants_select + tenant_contacts()         STAFF no longer reads whole renter rows (date of birth, address, CCCD hash…)
-- §5 storage                                    STAFF: meter photos and handover files of assigned properties only
-- §6 save_room_services                         replace the services attached to one room, atomically
-- §7 notify the employee who is given a repair

-- ════════════════════════════════════════════════════════════════════════════
-- §1 employees
-- ════════════════════════════════════════════════════════════════════════════
create or replace function public.update_employee(
  p_employee_id uuid, p_full_name text, p_phone text, p_role text, p_property_ids uuid[]
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_e public.employees;
  v_props uuid[] := (select coalesce(array_agg(distinct x), '{}') from unnest(coalesce(p_property_ids, '{}')) x);
  v_before uuid[];
begin
  select * into v_e from public.employees where id = p_employee_id for update;
  if not found or not private.has_owner_access(v_e.owner_id, array['OWNER']) then
    perform private.forbid();
  end if;
  if p_role is null or p_role not in ('MANAGER', 'STAFF')
     or char_length(trim(coalesce(p_full_name, ''))) not between 1 and 120
     or (p_role = 'STAFF' and cardinality(v_props) = 0) then
    raise exception 'INVALID_INPUT' using errcode = 'P0001';
  end if;
  if (select count(*) from public.properties p where p.id = any (v_props) and p.owner_id = v_e.owner_id) <> cardinality(v_props) then
    perform private.forbid();
  end if;

  select coalesce(array_agg(distinct a.property_id), '{}') into v_before
    from public.employee_assignments a where a.employee_id = v_e.id;

  update public.employees set full_name = trim(p_full_name), phone = p_phone, role = p_role where id = v_e.id;
  -- a property that stays keeps its rows (including a narrower building assignment)
  delete from public.employee_assignments a where a.employee_id = v_e.id and a.property_id <> all (v_props);
  insert into public.employee_assignments (owner_id, employee_id, property_id)
  select v_e.owner_id, v_e.id, x from unnest(v_props) x where x <> all (v_before);

  -- user_roles mirrors the accepted employment; drop the old role unless another active employment still gives it
  if v_e.user_id is not null and v_e.role <> p_role then
    insert into public.user_roles (user_id, role) values (v_e.user_id, p_role) on conflict do nothing;
    delete from public.user_roles r
     where r.user_id = v_e.user_id and r.role = v_e.role
       and not exists (select 1 from public.employees e where e.user_id = v_e.user_id and e.role = v_e.role and e.status = 'active');
  end if;

  insert into public.audit_logs (owner_id, actor_id, action, entity_type, entity_id, before, after)
  values (v_e.owner_id, (select auth.uid()), 'employees.update', 'employees', v_e.id::text,
    jsonb_build_object('role', v_e.role, 'property_ids', v_before),
    jsonb_build_object('role', p_role, 'property_ids', v_props));

  if v_e.status = 'active' and (v_e.role <> p_role or not (v_before @> v_props and v_props @> v_before)) then
    perform private.notify(v_e.owner_id, v_e.user_id, 'employee_updated', 'Công việc của bạn đã thay đổi',
      'Chủ nhà vừa đổi vai trò hoặc khu trọ bạn phụ trách. Mở lại trang để xem.', jsonb_build_object('employeeId', v_e.id));
  end if;
  return v_e.id;
end;
$$;

-- Only an invitation nobody accepted: an accepted employee is locked instead (their readings and repairs stay traceable).
create or replace function public.cancel_employee_invite(p_employee_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_e public.employees;
begin
  select * into v_e from public.employees where id = p_employee_id for update;
  if not found or not private.has_owner_access(v_e.owner_id, array['OWNER']) then
    perform private.forbid();
  end if;
  if v_e.user_id is not null or v_e.joined_at is not null then
    raise exception 'INVALID_STATE' using errcode = 'P0001';
  end if;
  delete from public.employees where id = v_e.id;
  insert into public.audit_logs (owner_id, actor_id, action, entity_type, entity_id, before)
  values (v_e.owner_id, (select auth.uid()), 'employees.cancel_invite', 'employees', v_e.id::text,
    jsonb_build_object('email', v_e.email, 'role', v_e.role));
  return v_e.id;
end;
$$;

-- ════════════════════════════════════════════════════════════════════════════
-- §2 accept_employee_invite: same as 20261208000300 plus the landlord-account refusal
-- ════════════════════════════════════════════════════════════════════════════
create or replace function public.accept_employee_invite(p_employee_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_email text := private.my_verified_email();
  v_e public.employees;
begin
  if v_uid is null or v_email is null then perform private.forbid(); end if;
  select * into v_e from public.employees where id = p_employee_id for update;
  if not found or v_e.status <> 'invited' or v_e.user_id is not null
     or lower(v_e.email) <> v_email or v_e.owner_id = v_uid then
    raise exception 'INVITATION_NOT_FOUND' using errcode = 'P0001';  -- same error for every mismatch
  end if;
  if exists (select 1 from public.user_roles r where r.user_id = v_uid and r.role = 'OWNER') then
    raise exception 'INVITATION_OWNER_ACCOUNT' using errcode = 'P0001';
  end if;
  update public.employees set user_id = v_uid, status = 'active', joined_at = now() where id = v_e.id;
  insert into public.user_roles (user_id, role) values (v_uid, v_e.role) on conflict do nothing;
  return v_e.owner_id;
end;
$$;

-- ════════════════════════════════════════════════════════════════════════════
-- §3 the plan is readable by the MANAGER (read only; writes stay with admin_set_owner_plan)
-- ════════════════════════════════════════════════════════════════════════════
drop policy if exists subscriptions_select on public.subscriptions;
create policy subscriptions_select on public.subscriptions for select to authenticated
  using (private.has_owner_access(owner_id, array['OWNER', 'MANAGER']) or (select private.is_super_admin()));

-- ════════════════════════════════════════════════════════════════════════════
-- §4 STAFF: name and phone of renters in assigned properties, nothing else
-- ════════════════════════════════════════════════════════════════════════════
drop policy if exists tenants_select on public.tenants;
create policy tenants_select on public.tenants for select to authenticated
  using (
    owner_id = any ((select private.accessible_owner_ids(array['OWNER', 'MANAGER']))::uuid[])
    or id in (select private.my_tenant_ids())
  );

create or replace function public.tenant_contacts(p_owner_id uuid)
returns table (id uuid, owner_id uuid, user_id uuid, full_name text, phone text, status text, created_at timestamptz, updated_at timestamptz)
language sql stable security definer
set search_path = ''
as $$
  select t.id, t.owner_id, t.user_id, t.full_name, t.phone, t.status, t.created_at, t.updated_at
  from public.tenants t
  where t.owner_id = p_owner_id
    and (
      p_owner_id = any ((select private.accessible_owner_ids(array['OWNER', 'MANAGER']))::uuid[])
      or t.id = any ((select private.staff_tenant_ids())::uuid[])
    );
$$;

-- ════════════════════════════════════════════════════════════════════════════
-- §5 storage objects: STAFF limited to assigned rooms
-- ════════════════════════════════════════════════════════════════════════════
-- meter-photos: {owner_id}/meter/{room_id}/{period}/{uuid}.{ext}
drop policy if exists meter_photos_select on storage.objects;
create policy meter_photos_select on storage.objects for select to authenticated
  using (
    bucket_id = 'meter-photos'
    and (
      private.has_owner_access(private.object_owner(name), array['OWNER', 'MANAGER'])
      or private.try_uuid((storage.foldername(name))[3]) = any ((select private.staff_room_ids())::uuid[])
    )
  );
drop policy if exists meter_photos_insert on storage.objects;
create policy meter_photos_insert on storage.objects for insert to authenticated
  with check (
    bucket_id = 'meter-photos'
    and (
      private.has_owner_access(private.object_owner(name), array['OWNER', 'MANAGER'])
      or private.try_uuid((storage.foldername(name))[3]) = any ((select private.staff_room_ids())::uuid[])
    )
    -- the room must belong to the owner named in the first segment
    and exists (
      select 1 from public.rooms r
       where r.id = private.try_uuid((storage.foldername(name))[3]) and r.owner_id = private.object_owner(name)
    )
  );

create or replace function private.can_read_handover_object(p_name text)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select private.has_owner_access(private.object_owner(p_name), array['OWNER', 'MANAGER'])
      or exists (
        select 1 from public.handover_reports r
         where r.id = private.try_uuid((storage.foldername(p_name))[2])
           and r.owner_id = private.object_owner(p_name)
           and (r.contract_id in (select private.my_contract_ids()) or r.room_id = any (private.staff_room_ids()))
      );
$$;

-- ════════════════════════════════════════════════════════════════════════════
-- §6 services of one room.  p_services: [{ service_id, unit_price_amount | null }]  null = price list
-- ════════════════════════════════════════════════════════════════════════════
create or replace function public.save_room_services(p_room_id uuid, p_services jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner uuid;
  v_ids uuid[];
  v_n integer;
begin
  select r.owner_id into v_owner from public.rooms r where r.id = p_room_id for update;
  if v_owner is null or not private.has_owner_access(v_owner, array['OWNER', 'MANAGER']) then
    perform private.forbid();
  end if;
  if p_services is null or jsonb_typeof(p_services) <> 'array' or jsonb_array_length(p_services) > 20 then
    raise exception 'INVALID_INPUT' using errcode = 'P0001';
  end if;
  v_n := jsonb_array_length(p_services);
  select coalesce(array_agg(distinct (x ->> 'service_id')::uuid), '{}') into v_ids from jsonb_array_elements(p_services) x;
  -- every item: a distinct, switched-on, non-metered service of this owner (điện/nước are billed from readings)
  if cardinality(v_ids) <> v_n or (
    select count(*) from public.services s
     where s.id = any (v_ids) and s.owner_id = v_owner and s.is_active and s.pricing_type <> 'metered'
  ) <> v_n then
    raise exception 'INVALID_INPUT' using errcode = 'P0001';
  end if;

  -- services that are switched off or metered are not on the form, so their rows are left alone
  delete from public.room_services rs using public.services s
   where rs.room_id = p_room_id and s.id = rs.service_id and s.is_active and s.pricing_type <> 'metered'
     and rs.service_id <> all (v_ids);
  insert into public.room_services (owner_id, room_id, service_id, unit_price_amount)
  select v_owner, p_room_id, (x ->> 'service_id')::uuid, (x ->> 'unit_price_amount')::bigint from jsonb_array_elements(p_services) x
  on conflict (room_id, service_id) do update set unit_price_amount = excluded.unit_price_amount, is_active = true;

  insert into public.audit_logs (owner_id, actor_id, action, entity_type, entity_id, after)
  values (v_owner, (select auth.uid()), 'room_services.save', 'rooms', p_room_id::text, jsonb_build_object('services', p_services));
  return v_n;
end;
$$;

-- ════════════════════════════════════════════════════════════════════════════
-- §7 tell the employee about a repair that was given to them
-- ════════════════════════════════════════════════════════════════════════════
create or replace function private.notify_repair_assignee()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid;
begin
  if new.assigned_employee_id is null or (tg_op = 'UPDATE' and new.assigned_employee_id is not distinct from old.assigned_employee_id) then
    return null;
  end if;
  select e.user_id into v_user from public.employees e where e.id = new.assigned_employee_id and e.status = 'active';
  if v_user is distinct from (select auth.uid()) then
    perform private.notify(new.owner_id, v_user, 'maintenance_assigned', 'Bạn được giao việc sửa chữa',
      format('Phòng %s: %s', (select r.code from public.rooms r where r.id = new.room_id), new.title),
      jsonb_build_object('maintenanceRequestId', new.id));
  end if;
  return null;
end;
$$;
drop trigger if exists notify_repair_assignee on public.maintenance_requests;
create trigger notify_repair_assignee after insert or update of assigned_employee_id on public.maintenance_requests
  for each row execute function private.notify_repair_assignee();

revoke all on function private.notify_repair_assignee() from public, anon, authenticated;
revoke all on function public.update_employee(uuid, text, text, text, uuid[]) from public, anon;
revoke all on function public.cancel_employee_invite(uuid) from public, anon;
revoke all on function public.tenant_contacts(uuid) from public, anon;
revoke all on function public.save_room_services(uuid, jsonb) from public, anon;
grant execute on function public.update_employee(uuid, text, text, text, uuid[]) to authenticated;
grant execute on function public.cancel_employee_invite(uuid) to authenticated;
grant execute on function public.tenant_contacts(uuid) to authenticated;
grant execute on function public.save_room_services(uuid, jsonb) to authenticated;

-- Rollback: drop trigger notify_repair_assignee on public.maintenance_requests; drop functions private.notify_repair_assignee(),
--   public.update_employee, public.cancel_employee_invite, public.tenant_contacts, public.save_room_services;
--   restore accept_employee_invite + tenants_select (20261208000300), subscriptions_select (20261207000700),
--   meter_photos_* (20261207001000), private.can_read_handover_object (20261227000100).
