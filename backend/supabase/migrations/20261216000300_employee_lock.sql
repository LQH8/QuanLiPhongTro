-- SmartHost AI — 20261216000300: lock / unlock an employee account (khóa / mở khóa nhân viên)
-- docs/DATABASE_DESIGN.md §Khóa tài khoản nhân viên · skill multi-tenant-security
--
-- A locked employee = employees.status 'disabled'. Every access helper already requires status = 'active':
--   private.has_owner_access, can_access_property, can_access_room, accessible_owner_ids, staff_property_ids,
--   staff_room_ids (→ staff_contract_ids / staff_tenant_ids), so all RLS policies and business functions stop
--   granting that person anything of this owner FROM THE NEXT STATEMENT (no token refresh needed).
-- Gaps closed here:
--   1. status could be changed by a plain UPDATE (column grant), with no reason and no explicit audit
--      → status is no longer client-writable; only set_employee_locked() changes it (reason + audit row).
--   (current_session_context() still lists MANAGER/STAFF from user_roles with owner_id = null for a locked employee;
--    it is redefined later by 20261216000700_owner_account_lock.sql, so it is not touched here. The web session
--    (lib/auth/session.ts) already takes MANAGER/STAFF only from ACTIVE employment, and RLS denies all data anyway.)
-- Unlock returns to 'active' when the invitation had been accepted (user_id + joined_at), else to 'invited'.
-- Re-activation still passes the plan limit trigger (enforce_plan_limits_on_reactivate, SEC-007).

alter table public.employees
  add column disabled_at timestamptz,
  add column disabled_reason text check (disabled_reason is null or char_length(disabled_reason) between 3 and 300);

-- status leaves the client column grant (20261208000300 granted full_name, phone, role, status)
revoke update on public.employees from authenticated;
grant update (full_name, phone, role) on public.employees to authenticated;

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

  return v_new;
end;
$$;

revoke all on function public.set_employee_locked(uuid, boolean, text) from public, anon;
grant execute on function public.set_employee_locked(uuid, boolean, text) to authenticated;
