-- Homi 20270106000200: the same employee details and the same news for the landlord, managers and staff
-- docs/DATABASE_DESIGN.md §Nhân viên
--
-- §1 employees.full_name/phone/email follow the person's own profile while they work there
-- §2 accept_employee_invite(): fills a blank phone, tells the landlord
-- §3 private.notify(): what the landlord is told about daily work also reaches the managers (and, for a new repair
--    request, the staff of that property)
-- §4 existing employees are brought in line once

-- ════════════════════════════════════════════════════════════════════════════
-- §1 One source. Before the invitation is accepted the landlord's text stands. Once the person works there
--    (status 'active') their profile wins, because one person may work for several landlords. A disabled employment
--    is frozen; unlocking it copies again. A blank profile value never erases a known one.
-- ════════════════════════════════════════════════════════════════════════════
create or replace function private.employee_from_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_p public.profiles;
begin
  if tg_op = 'UPDATE' then
    new.phone := coalesce(new.phone, old.phone);
    if new.status = 'disabled' then
      new.full_name := old.full_name;
      new.phone := old.phone;
      new.email := old.email;
    end if;
  end if;
  if new.status <> 'active' then return new; end if;
  select * into v_p from public.profiles where id = new.user_id;
  if not found then return new; end if;
  new.full_name := coalesce(nullif(trim(v_p.full_name), ''), new.full_name);
  new.phone := coalesce(nullif(trim(v_p.phone), ''), new.phone);
  -- unique (owner_id, email): keep the old address when another row of this landlord already uses the new one
  if nullif(trim(v_p.email), '') is not null and not exists (
    select 1 from public.employees e where e.owner_id = new.owner_id and e.email = lower(v_p.email) and e.id <> new.id
  ) then
    new.email := lower(v_p.email);
  end if;
  return new;
end;
$$;
create trigger employee_from_profile before insert or update on public.employees
  for each row when (new.user_id is not null)
  execute function private.employee_from_profile();

create or replace function private.profile_to_employees()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.employees set updated_at = now() where user_id = new.id and status = 'active';  -- §1 trigger copies
  return null;
end;
$$;
create trigger profile_to_employees after update of full_name, phone, email on public.profiles
  for each row when ((old.full_name, old.phone, old.email) is distinct from (new.full_name, new.phone, new.email))
  execute function private.profile_to_employees();
revoke all on function private.employee_from_profile(), private.profile_to_employees() from public, anon, authenticated;

-- ════════════════════════════════════════════════════════════════════════════
-- §2 (body from 20270105000200)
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
  v_name text;
begin
  if v_uid is null or v_email is null then perform private.forbid(); end if;
  select * into v_e from public.employees where id = p_employee_id for update;
  if not found or v_e.status <> 'invited' or v_e.user_id is not null
     or lower(v_e.email) <> v_email or v_e.owner_id = v_uid then
    raise exception 'INVITATION_NOT_FOUND' using errcode = 'P0001';  -- same error for every mismatch
  end if;
  if exists (select 1 from public.user_roles r where r.user_id = v_uid and r.role = 'OWNER') then
    -- §2: signed up as a landlord by mistake and never added anything → becomes an employee account
    if exists (select 1 from public.properties p where p.owner_id = v_uid)
       or exists (select 1 from public.tenants t where t.owner_id = v_uid)
       or exists (select 1 from public.employees e where e.owner_id = v_uid) then
      raise exception 'INVITATION_OWNER_ACCOUNT' using errcode = 'P0001';
    end if;
    delete from public.user_roles r where r.user_id = v_uid and r.role = 'OWNER';
    insert into public.audit_logs (owner_id, actor_id, action, entity_type, entity_id, before, after)
    values (v_uid, v_uid, 'user_roles.owner_to_employee', 'user_roles', v_uid::text,
      jsonb_build_object('role', 'OWNER'), jsonb_build_object('role', v_e.role));
  end if;
  -- the phone the landlord typed fills a blank one; from here on the person's own account is the source (§1)
  update public.profiles set phone = v_e.phone where id = v_uid and nullif(trim(phone), '') is null and v_e.phone is not null;
  update public.employees set user_id = v_uid, status = 'active', joined_at = now() where id = v_e.id;
  insert into public.user_roles (user_id, role) values (v_uid, v_e.role) on conflict do nothing;
  select e.full_name into v_name from public.employees e where e.id = v_e.id;
  perform private.notify(v_e.owner_id, v_e.owner_id, 'employee_joined', v_name || ' đã nhận lời mời',
    case v_e.role when 'MANAGER' then 'Quản lý này' else 'Nhân viên này' end || ' có thể bắt đầu làm việc.',
    jsonb_build_object('employeeId', v_e.id));
  return v_e.owner_id;
end;
$$;

-- ════════════════════════════════════════════════════════════════════════════
-- §3 Only news of daily work, never subscription or employee matters. The person who caused it is not told.
--    data.side = 'manage' lets push open the management pages. Someone working for several landlords also sees whose
--    house it is.
-- ════════════════════════════════════════════════════════════════════════════
create or replace function private.notify(
  p_owner_id uuid, p_recipient uuid, p_type text, p_title text, p_body text, p_data jsonb default '{}'
)
returns void language sql volatile security definer set search_path = '' as $$
  insert into public.notifications (owner_id, recipient_user_id, type, title, body, data, channel, status)
  select p_owner_id, p_recipient, p_type, p_title, p_body, coalesce(p_data, '{}'), 'in_app', 'sent'
  where p_recipient is not null;

  insert into public.notifications (owner_id, recipient_user_id, type, title, body, data, channel, status)
  select p_owner_id, e.user_id, p_type, p_title,
         case when exists (select 1 from public.employees o where o.user_id = e.user_id and o.status = 'active' and o.owner_id <> p_owner_id)
              then coalesce((select nullif(trim(p.full_name), '') || ': ' from public.profiles p where p.id = p_owner_id), '') else '' end || p_body,
         coalesce(p_data, '{}') || '{"side": "manage"}', 'in_app', 'sent'
    from public.employees e
   where p_recipient = p_owner_id
     and e.owner_id = p_owner_id and e.status = 'active' and e.user_id is not null
     and e.user_id is distinct from (select auth.uid())
     and p_type in ('maintenance_reported', 'maintenance_rated', 'contract_request', 'contract_document_signed',
                    'contract_amendment_answered', 'consent_withdrawn', 'viewing_request', 'owner_payment_received',
                    'transfer_needs_match', 'maintenance_done', 'maintenance_unassigned', 'readings_waiting')
     and (
       e.role = 'MANAGER'
       or (p_type = 'maintenance_reported' and exists (
         select 1
           from public.maintenance_requests m
           join public.rooms r on r.id = m.room_id
           join public.employee_assignments a on a.employee_id = e.id and a.property_id = r.property_id
                                              and (a.building_id is null or a.building_id = r.building_id)
          where m.id::text = p_data ->> 'requestId'))
     );
$$;

-- ════════════════════════════════════════════════════════════════════════════
-- §4 Runs the §1 trigger once for everyone already working. Only name, phone and email can change.
-- ════════════════════════════════════════════════════════════════════════════
update public.employees set updated_at = now() where user_id is not null and status = 'active';

-- ROLLBACK (manual, reviewed): drop trigger employee_from_profile on public.employees; drop trigger profile_to_employees on
--   public.profiles; drop function private.employee_from_profile(), private.profile_to_employees(); restore
--   accept_employee_invite (20270105000200) and private.notify (20261207000800).
