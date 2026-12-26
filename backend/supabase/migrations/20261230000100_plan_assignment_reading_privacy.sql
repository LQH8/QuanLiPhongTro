-- Homi — 20261230000100: review fixes, batch 1
--   §1 admin_set_owner_plan(): SUPER_ADMIN assigns a plan by hand (nothing in the app could write `subscriptions` before,
--      so every self-registered owner was stuck on the free limits)
--   §2 admin_list_owners(): + plan_id, plan_ends_at
--   §3 utility_readings: a renter sees only the months of their own stay, not the previous renter's
--   §4 maintenance_requests.resolution_note: the "Ghi chú" of the update form was silently dropped
-- Rollback at the end.

-- ── §1 assign a plan ────────────────────────────────────────────────────────
-- Closes the live subscription (kept as history) and opens a new one from now for p_months. Limits never delete data:
-- an owner above the new plan's limits keeps everything and only cannot add more (enforce_plan_limits).
-- A passed period end does not downgrade the account by itself; the admin list shows the date.
create or replace function public.admin_set_owner_plan(p_owner_id uuid, p_plan_id uuid, p_months integer, p_reason text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reason text := trim(coalesce(p_reason, ''));
  v_plan public.subscription_plans;
  v_old public.subscriptions;
  v_end timestamptz;
  v_id uuid;
begin
  if not private.is_super_admin() then perform private.forbid(); end if;
  if p_months is null or p_months < 1 or p_months > 36 or char_length(v_reason) < 5 or char_length(v_reason) > 500 then
    raise exception 'INVALID_INPUT' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.user_roles ur where ur.user_id = p_owner_id and ur.role = 'OWNER') then
    raise exception 'OWNER_NOT_FOUND' using errcode = 'P0001';
  end if;
  select * into v_plan from public.subscription_plans where id = p_plan_id and is_active;
  if not found then
    raise exception 'PLAN_NOT_FOUND' using errcode = 'P0001';
  end if;

  -- serialise two admins working on the same owner
  perform 1 from public.profiles where id = p_owner_id for update;
  select * into v_old from public.subscriptions
   where owner_id = p_owner_id and status in ('trialing', 'active', 'past_due') for update;
  if found then
    update public.subscriptions set status = 'cancelled', cancel_at = now() where id = v_old.id;
  end if;

  v_end := now() + make_interval(months => p_months);
  insert into public.subscriptions (owner_id, plan_id, status, current_period_start, current_period_end)
  values (p_owner_id, v_plan.id, 'active', now(), v_end)
  returning id into v_id;

  insert into public.audit_logs (owner_id, actor_id, action, entity_type, entity_id, before, after, metadata)
  values (
    p_owner_id, (select auth.uid()), 'subscription.assigned', 'subscriptions', v_id::text,
    case when v_old.id is not null
         then jsonb_build_object('plan_id', v_old.plan_id, 'current_period_end', v_old.current_period_end) end,
    jsonb_build_object('plan_id', v_plan.id, 'plan_code', v_plan.code, 'current_period_end', v_end),
    jsonb_build_object('reason', v_reason, 'months', p_months)
  );
  perform private.notify(p_owner_id, p_owner_id, 'subscription_assigned', 'Gói dịch vụ đã được cập nhật',
    'Tài khoản của bạn đang dùng gói ' || v_plan.name || ' đến ' ||
      to_char(v_end at time zone 'Asia/Ho_Chi_Minh', 'DD/MM/YYYY') || '.',
    jsonb_build_object('planCode', v_plan.code));
  return p_owner_id;
end;
$$;
revoke execute on function public.admin_set_owner_plan(uuid, uuid, integer, text) from public, anon;
grant execute on function public.admin_set_owner_plan(uuid, uuid, integer, text) to authenticated, service_role;

-- ── §2 owners list: + plan_id, plan_ends_at (return type changes → drop and recreate; same access rule) ─────
drop function if exists public.admin_list_owners();
create function public.admin_list_owners()
returns table (
  owner_id uuid, full_name text, email text, phone text, plan_code text, verification_status text,
  property_count bigint, room_count bigint, created_at timestamptz, locked_at timestamptz, locked_reason text,
  plan_id uuid, plan_ends_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.is_super_admin() then perform private.forbid(); end if;
  return query
  select p.id, p.full_name, p.email, p.phone, sub.code,
         coalesce((select v.status from public.owner_verifications v where v.owner_id = p.id
                   order by v.submitted_at desc limit 1), 'none'),
         (select count(*) from public.properties pr where pr.owner_id = p.id),
         (select count(*) from public.rooms r where r.owner_id = p.id),
         ur.created_at, p.locked_at, p.locked_reason, sub.pid, sub.ends_at
    from public.user_roles ur
    join public.profiles p on p.id = ur.user_id
    left join lateral (
      select sp.code, sp.id as pid, s.current_period_end as ends_at
        from public.subscriptions s join public.subscription_plans sp on sp.id = s.plan_id
       where s.owner_id = p.id and s.status in ('trialing', 'active', 'past_due') limit 1
    ) sub on true
   where ur.role = 'OWNER'
   order by ur.created_at desc;
end;
$$;
revoke execute on function public.admin_list_owners() from public, anon;
grant execute on function public.admin_list_owners() to authenticated, service_role;

-- ── §3 readings: only the renter's own stay ─────────────────────────────────
-- One row per contract of mine on a room I live in now. The month the stay starts in is included (it is on my first
-- invoice). An earlier contract of the same person in the same room keeps its months.
create or replace function private.my_room_periods()
returns table (room_id uuid, from_period date, to_date date)
language sql stable security definer
set search_path = ''
as $$
  select c.room_id,
         date_trunc('month', c.start_date::timestamp)::date,
         coalesce(ct.left_at, case when c.status = 'active' then 'infinity'::date else c.end_date end)
  from public.rental_contracts c
  join public.contract_tenants ct on ct.contract_id = c.id
  join public.tenants t on t.id = ct.tenant_id
  where t.user_id = (select auth.uid())
    and c.status <> 'draft'
    and c.room_id in (select private.my_room_ids());
$$;
revoke all on function private.my_room_periods() from public, anon;
grant execute on function private.my_room_periods() to authenticated, service_role;

drop policy if exists readings_select on public.utility_readings;
create policy readings_select on public.utility_readings for select to authenticated
  using (
    owner_id = any ((select private.accessible_owner_ids(array['OWNER', 'MANAGER']))::uuid[])
    or room_id = any ((select private.staff_room_ids())::uuid[])
    or exists (
      select 1 from private.my_room_periods() mp
       where mp.room_id = utility_readings.room_id
         and utility_readings.period >= mp.from_period
         and utility_readings.period <= mp.to_date
    )
  );

-- ── §4 note on a repair ─────────────────────────────────────────────────────
-- Written by whoever handles the repair (maintenance_update policy); the renter who reported it can read it.
alter table public.maintenance_requests
  add column resolution_note text check (resolution_note is null or char_length(resolution_note) <= 1000);

-- ────────────────────────────────────────────────────────────────────────────
-- ROLLBACK (manual, reviewed): alter table public.maintenance_requests drop column resolution_note;
--   recreate readings_select (20261208000200); drop function private.my_room_periods();
--   recreate admin_list_owners (20261216000700); drop function public.admin_set_owner_plan(uuid, uuid, integer, text).
-- ────────────────────────────────────────────────────────────────────────────
