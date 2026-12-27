-- Homi — 20270107000100: what the platform admin is told and may see
-- skills database-architect, multi-tenant-security, cybersecurity-audit
--
-- §1 verification news both ways: admins hear about a new file, the landlord hears the decision; the decision is audited
-- §2 admin_audit_logs()   the admin's log without the content of landlords' records (renters, bank accounts, amounts)
--                         and the raw rows of audit_logs are no longer readable by admins
-- §3 admin_role_counts(), admin_list_employees()   accounts other than landlords
--
-- Rollback: drop the triggers, functions below; restore audit_logs_select from 20261208000200.

-- ════════════════════════════════════════════════════════════════════════════
-- §1 No document path and no ID digits in a notice or in the audit row.
-- ════════════════════════════════════════════════════════════════════════════
create or replace function private.notify_verification_submitted()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.notifications (owner_id, recipient_user_id, type, title, body, data, channel, status)
  select new.owner_id, ur.user_id, 'verification_submitted',
         coalesce((select nullif(trim(p.full_name), '') from public.profiles p where p.id = new.owner_id), 'Một chủ nhà') || ' gửi hồ sơ xác minh',
         'Mở mục Xác minh để xem giấy tờ và duyệt.',
         jsonb_build_object('verificationId', new.id), 'in_app', 'sent'
    from public.user_roles ur
   where ur.role = 'SUPER_ADMIN';
  return null;
end;
$$;
revoke all on function private.notify_verification_submitted() from public, anon, authenticated;
create trigger notify_verification_submitted after insert on public.owner_verifications
  for each row when (new.status = 'pending') execute function private.notify_verification_submitted();

create or replace function private.verification_reviewed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.audit_logs (owner_id, actor_id, action, entity_type, entity_id, before, after, metadata)
  values (new.owner_id, (select auth.uid()), 'verification.' || new.status, 'owner_verifications', new.id::text,
          jsonb_build_object('status', old.status), jsonb_build_object('status', new.status),
          jsonb_strip_nulls(jsonb_build_object('reason', new.rejection_reason)));
  perform private.notify(new.owner_id, new.owner_id, 'verification_reviewed',
    case new.status when 'approved' then 'Hồ sơ xác minh đã được duyệt' else 'Hồ sơ xác minh chưa được duyệt' end,
    case new.status when 'approved' then 'Tài khoản của bạn đã có dấu xác minh.'
                    else 'Lý do: ' || new.rejection_reason || '. Mở Cài đặt để gửi lại giấy tờ.' end,
    jsonb_build_object('verificationId', new.id));
  return null;
end;
$$;
revoke all on function private.verification_reviewed() from public, anon, authenticated;
create trigger verification_reviewed after update of status on public.owner_verifications
  for each row when (old.status = 'pending' and new.status in ('approved', 'rejected'))
  execute function private.verification_reviewed();

-- ════════════════════════════════════════════════════════════════════════════
-- §2 Who, when, which kind of change, whose account. The reason is given only for the platform's own actions: a reason typed
--    by a landlord ("khách A chưa trả…") may name a renter. A renter who acted is not named either.
-- ════════════════════════════════════════════════════════════════════════════
drop policy if exists audit_logs_select on public.audit_logs;
create policy audit_logs_select on public.audit_logs for select to authenticated
  using (owner_id = any ((select private.accessible_owner_ids(array['OWNER']))::uuid[]));

create or replace function public.admin_audit_logs(
  p_limit integer default 100, p_before bigint default null, p_platform_only boolean default false
)
returns table (
  id bigint, created_at timestamptz, action text, entity_type text,
  actor_kind text, actor_name text, owner_name text, reason text, plan_code text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.is_super_admin() then perform private.forbid(); end if;
  return query
  select l.id, l.created_at, l.action, l.entity_type, k.kind,
         case when k.kind in ('admin', 'owner', 'employee') then ap.full_name end,
         op.full_name,
         case when k.platform then l.metadata ->> 'reason' end,
         case when k.platform then coalesce(l.after ->> 'plan_code', case when l.entity_type = 'subscription_plans' then l.after ->> 'code' end) end
    from public.audit_logs l
    cross join lateral (
      select case
               when l.actor_id is null then 'system'
               when exists (select 1 from public.user_roles r where r.user_id = l.actor_id and r.role = 'SUPER_ADMIN') then 'admin'
               when l.actor_id = l.owner_id then 'owner'
               when exists (select 1 from public.employees e where e.owner_id = l.owner_id and e.user_id = l.actor_id) then 'employee'
               else 'renter'
             end as kind,
             l.entity_type in ('profiles', 'subscriptions', 'owner_verifications', 'subscription_plans') as platform
    ) k
    left join public.profiles ap on ap.id = l.actor_id
    left join public.profiles op on op.id = l.owner_id
   where (p_before is null or l.id < p_before)
     and (not p_platform_only or k.platform)
   order by l.id desc
   limit least(greatest(coalesce(p_limit, 100), 1), 200);
end;
$$;
revoke all on function public.admin_audit_logs(integer, bigint, boolean) from public, anon;
grant execute on function public.admin_audit_logs(integer, bigint, boolean) to authenticated;

-- ════════════════════════════════════════════════════════════════════════════
-- §3 Renters are only counted: their details belong to their landlord.
-- ════════════════════════════════════════════════════════════════════════════
create or replace function public.admin_role_counts()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.is_super_admin() then perform private.forbid(); end if;
  return (select coalesce(jsonb_object_agg(x.role, x.n), '{}')
            from (select ur.role::text as role, count(distinct ur.user_id) as n from public.user_roles ur group by ur.role) x);
end;
$$;
revoke all on function public.admin_role_counts() from public, anon;
grant execute on function public.admin_role_counts() to authenticated;

create or replace function public.admin_list_employees()
returns table (
  employee_id uuid, full_name text, email text, role text, status text, owner_id uuid, owner_name text,
  property_count bigint, created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.is_super_admin() then perform private.forbid(); end if;
  return query
  select e.id, e.full_name, e.email::text, e.role::text, e.status::text, e.owner_id, p.full_name,
         -- a manager works on every property of the landlord
         case when e.role = 'MANAGER' then (select count(*) from public.properties pr where pr.owner_id = e.owner_id)
              else (select count(distinct a.property_id) from public.employee_assignments a where a.employee_id = e.id) end,
         e.created_at
    from public.employees e
    join public.profiles p on p.id = e.owner_id;
end;
$$;
revoke all on function public.admin_list_employees() from public, anon;
grant execute on function public.admin_list_employees() to authenticated;
