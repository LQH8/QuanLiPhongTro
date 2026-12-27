-- Homi 20270106000300: work handed between the landlord, managers and staff
-- docs/DATABASE_DESIGN.md §Nhân viên. Needs 20270106000200 (private.notify also reaches managers).
--
-- §1 a repair is given only to someone who can see it
-- §2 locking a person or taking a property away gives their open repairs back
-- §3 staff see who has a repair (they cannot read the employee list)
-- §4 news upwards: a repair is done, meter readings wait for approval
-- §5 repairs are in the audit log, so the landlord can see who changed what

-- ════════════════════════════════════════════════════════════════════════════
-- §1 Same scope as private.staff_room_ids(): the property decides.
-- ════════════════════════════════════════════════════════════════════════════
create or replace function private.employee_covers_room(p_employee_id uuid, p_room_id uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1
      from public.employees e
      join public.rooms r on r.id = p_room_id and r.owner_id = e.owner_id
     where e.id = p_employee_id and e.status = 'active'
       and (e.role = 'MANAGER' or exists (
         select 1 from public.employee_assignments a where a.employee_id = e.id and a.property_id = r.property_id))
  );
$$;

create or replace function private.guard_repair_assignee()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.assigned_employee_id is not null
     and (tg_op = 'INSERT' or new.assigned_employee_id is distinct from old.assigned_employee_id)
     and not private.employee_covers_room(new.assigned_employee_id, new.room_id) then
    raise exception 'EMPLOYEE_NOT_ASSIGNABLE' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
create trigger guard_repair_assignee before insert or update of assigned_employee_id on public.maintenance_requests
  for each row execute function private.guard_repair_assignee();

-- ════════════════════════════════════════════════════════════════════════════
-- §2 Called at the end of set_employee_locked() and update_employee(). Finished repairs keep the name.
-- ════════════════════════════════════════════════════════════════════════════
create or replace function private.release_repairs(p_employee_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
  v_e public.employees;
begin
  update public.maintenance_requests m
     set assigned_employee_id = null, status = case when m.status = 'assigned' then 'open' else m.status end
   where m.assigned_employee_id = p_employee_id
     and m.status in ('open', 'assigned', 'in_progress')
     and not private.employee_covers_room(p_employee_id, m.room_id);
  get diagnostics v_count = row_count;
  if v_count > 0 then
    select * into v_e from public.employees where id = p_employee_id;
    perform private.notify(v_e.owner_id, v_e.owner_id, 'maintenance_unassigned', v_count || ' việc sửa chữa cần giao lại',
      v_e.full_name || ' không còn phụ trách. Mở mục Sửa chữa để giao người khác.', jsonb_build_object('employeeId', v_e.id));
  end if;
  return v_count;
end;
$$;

-- body from 20261216000300
create or replace function public.set_employee_locked(p_employee_id uuid, p_locked boolean, p_reason text default null)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_e public.employees;
  v_reason text := nullif(left(trim(coalesce(p_reason, '')), 300), '');
  v_new text;
begin
  select * into v_e from public.employees where id = p_employee_id for update;
  -- OWNER only (a MANAGER cannot lock colleagues or unlock themselves)
  if not found or not private.has_owner_access(v_e.owner_id, array['OWNER']) then
    perform private.forbid();
  end if;
  if p_locked is null then
    raise exception 'INVALID_INPUT' using errcode = 'P0001';
  end if;

  if p_locked then
    if v_reason is null or char_length(v_reason) < 3 then
      raise exception 'INVALID_INPUT' using errcode = 'P0001';
    end if;
    if v_e.status = 'disabled' then
      return 'disabled'; -- idempotent: a second click changes nothing
    end if;
    v_new := 'disabled';
    update public.employees
       set status = 'disabled', disabled_at = now(), disabled_reason = v_reason
     where id = v_e.id;
  else
    if v_e.status <> 'disabled' then
      return v_e.status;
    end if;
    v_new := case when v_e.user_id is not null and v_e.joined_at is not null then 'active' else 'invited' end;
    update public.employees
       set status = v_new, disabled_at = null, disabled_reason = null
     where id = v_e.id;
  end if;

  insert into public.audit_logs (owner_id, actor_id, action, entity_type, entity_id, before, after)
  values (
    v_e.owner_id, v_uid, case when p_locked then 'employees.lock' else 'employees.unlock' end, 'employees', v_e.id::text,
    jsonb_build_object('status', v_e.status, 'disabled_reason', v_e.disabled_reason),
    jsonb_build_object('status', v_new, 'reason', v_reason)
  );

  perform private.notify(v_e.owner_id, v_e.user_id,
    case when p_locked then 'employee_locked' else 'employee_unlocked' end,
    case when p_locked then 'Tài khoản nhân viên đã bị khóa' else 'Tài khoản nhân viên đã được mở khóa' end,
    case when p_locked then 'Chủ nhà đã tạm khóa quyền truy cập của bạn. Liên hệ chủ nhà nếu cần hỗ trợ.'
         else 'Bạn có thể đăng nhập và làm việc lại như trước.' end,
    jsonb_build_object('employeeId', v_e.id));

  perform private.release_repairs(v_e.id);

  return v_new;
end;
$$;

-- body from 20261231000100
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
  perform private.release_repairs(v_e.id);
  return v_e.id;
end;
$$;

-- body from 20261231000200: only the last title changed (a repair now goes back to "open" when nobody has it)
create or replace function private.notify_repair_progress()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid;
begin
  select t.user_id into v_user from public.tenants t where t.id = new.tenant_id;
  if v_user is not null and v_user is distinct from (select auth.uid()) then
    perform private.notify(new.owner_id, v_user, 'maintenance_update',
      case when new.status = old.status then 'Có ghi chú mới về sửa chữa'
           else case new.status
             when 'assigned' then 'Yêu cầu sửa chữa đã được phân công'
             when 'in_progress' then 'Đang sửa'
             when 'resolved' then 'Đã sửa xong'
             when 'closed' then 'Yêu cầu sửa chữa đã đóng'
             when 'cancelled' then 'Yêu cầu sửa chữa đã hủy'
             else 'Yêu cầu sửa chữa đang chờ giao người sửa' end
      end,
      new.title || case when new.status = 'resolved' then '. Bạn có thể đánh giá trong mục Sửa chữa.' else '' end,
      jsonb_build_object('requestId', new.id));
  end if;
  return null;
end;
$$;

-- ════════════════════════════════════════════════════════════════════════════
-- §3 Names only, and only of people on repairs the caller can already see.
-- ════════════════════════════════════════════════════════════════════════════
create or replace function public.repair_assignees(p_owner_id uuid)
returns table (id uuid, full_name text)
language sql stable security definer
set search_path = ''
as $$
  select distinct e.id, e.full_name
    from public.maintenance_requests m
    join public.employees e on e.id = m.assigned_employee_id
   where m.owner_id = p_owner_id
     and (m.owner_id = any ((select private.accessible_owner_ids(array['OWNER', 'MANAGER']))::uuid[])
          or m.room_id = any ((select private.staff_room_ids())::uuid[]));
$$;
revoke all on function public.repair_assignees(uuid) from public, anon;
grant execute on function public.repair_assignees(uuid) to authenticated;

-- ════════════════════════════════════════════════════════════════════════════
-- §4 The landlord's own actions are not reported back to them.
-- ════════════════════════════════════════════════════════════════════════════
create or replace function private.notify_repair_done()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_who text;
begin
  if v_uid is null or v_uid = new.owner_id then return null; end if;
  select e.full_name into v_who from public.employees e where e.owner_id = new.owner_id and e.user_id = v_uid;
  perform private.notify(new.owner_id, new.owner_id, 'maintenance_done',
    case new.status when 'resolved' then 'Đã sửa xong phòng ' else 'Đã hủy yêu cầu sửa chữa phòng ' end ||
      coalesce((select r.code from public.rooms r where r.id = new.room_id), ''),
    new.title || coalesce('. Người cập nhật: ' || v_who, ''),
    jsonb_build_object('requestId', new.id));
  return null;
end;
$$;
create trigger notify_repair_done after update of status on public.maintenance_requests
  for each row when (new.status is distinct from old.status and new.status in ('resolved', 'cancelled'))
  execute function private.notify_repair_done();

-- One notice per staff member, property and month in 12 hours, not one per meter.
create or replace function private.notify_readings_waiting()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_property public.properties;
  v_who text;
begin
  select e.full_name into v_who from public.employees e
   where e.owner_id = new.owner_id and e.user_id = v_uid and e.role = 'STAFF' and e.status = 'active';
  if v_who is null then return null; end if;
  select p.* into v_property from public.properties p join public.rooms r on r.property_id = p.id where r.id = new.room_id;
  if exists (
    select 1 from public.notifications n
     where n.recipient_user_id = new.owner_id and n.type = 'readings_waiting' and n.created_at > now() - interval '12 hours'
       and n.data ->> 'by' = v_uid::text and n.data ->> 'propertyId' = v_property.id::text and n.data ->> 'period' = new.period::text
  ) then
    return null;
  end if;
  perform private.notify(new.owner_id, new.owner_id, 'readings_waiting', 'Có số điện nước chờ duyệt',
    v_who || ' đang ghi số tháng ' || to_char(new.period, 'MM/YYYY') || ' ở ' || v_property.name || '. Duyệt xong mới lên hóa đơn.',
    jsonb_build_object('by', v_uid, 'propertyId', v_property.id, 'period', new.period));
  return null;
end;
$$;
create trigger notify_readings_waiting after insert or update of current_value on public.utility_readings
  for each row when (new.confirmed_at is null)
  execute function private.notify_readings_waiting();

-- ════════════════════════════════════════════════════════════════════════════
-- §5
-- ════════════════════════════════════════════════════════════════════════════
create trigger audit after insert or update or delete on public.maintenance_requests
  for each row execute function private.audit_row();

revoke all on function private.employee_covers_room(uuid, uuid), private.guard_repair_assignee(), private.release_repairs(uuid),
  private.notify_repair_done(), private.notify_readings_waiting() from public, anon, authenticated;

-- ROLLBACK (manual, reviewed): drop triggers guard_repair_assignee, notify_repair_done, audit on public.maintenance_requests and
--   notify_readings_waiting on public.utility_readings; drop the functions above and public.repair_assignees(uuid); restore
--   set_employee_locked (20261216000300), update_employee (20261231000100), notify_repair_progress (20261231000200).
