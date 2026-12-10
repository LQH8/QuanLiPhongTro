-- SmartHost AI — 0900: triggers (updated_at, new-user bootstrap, plan limits, room status guard, audit)

-- ── updated_at on every table that has the column ─────────────────────────
do $$
declare
  t text;
begin
  for t in
    select c.table_name
    from information_schema.columns c
    join information_schema.tables tb on tb.table_schema = c.table_schema and tb.table_name = c.table_name
    where c.table_schema = 'public' and c.column_name = 'updated_at' and tb.table_type = 'BASE TABLE'
  loop
    execute format(
      'create trigger set_updated_at before update on public.%I for each row execute function private.set_updated_at()',
      t
    );
  end loop;
end;
$$;

-- ── auth.users → profiles + user_roles ────────────────────────────────────
-- Only OWNER or TENANT can come from sign-up metadata. SUPER_ADMIN / MANAGER / STAFF are never self-assigned.
create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_type text := upper(coalesce(new.raw_user_meta_data ->> 'account_type', ''));
begin
  insert into public.profiles (id, full_name, email, phone)
  values (
    new.id,
    left(coalesce(new.raw_user_meta_data ->> 'full_name', ''), 120),
    new.email,
    coalesce(new.phone, new.raw_user_meta_data ->> 'phone')
  )
  on conflict (id) do nothing;

  if v_type in ('OWNER', 'TENANT') then
    insert into public.user_roles (user_id, role) values (new.id, v_type) on conflict do nothing;
  end if;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

-- ── plan limits (rooms, properties, employees) ────────────────────────────
create or replace function private.enforce_plan_limits()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_plan public.subscription_plans;
  v_limit integer;
  v_count integer;
begin
  perform private.lock_owner(new.owner_id);
  v_plan := private.owner_plan(new.owner_id);
  if tg_table_name = 'rooms' then
    v_limit := v_plan.max_rooms;
    select count(*) into v_count from public.rooms where owner_id = new.owner_id;
  elsif tg_table_name = 'properties' then
    v_limit := v_plan.max_properties;
    select count(*) into v_count from public.properties where owner_id = new.owner_id and status = 'active';
  elsif tg_table_name = 'employees' then
    v_limit := v_plan.max_employees;
    select count(*) into v_count from public.employees where owner_id = new.owner_id and status <> 'disabled';
  end if;
  if v_limit is not null and v_count >= v_limit then
    raise exception 'PLAN_LIMIT_REACHED' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger enforce_plan_limit before insert on public.rooms
  for each row execute function private.enforce_plan_limits();
create trigger enforce_plan_limit before insert on public.properties
  for each row execute function private.enforce_plan_limits();
create trigger enforce_plan_limit before insert on public.employees
  for each row execute function private.enforce_plan_limits();

-- ── rooms.status 'occupied' is owned by the contract functions ───────────
create or replace function private.guard_room_status()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status is distinct from old.status
     and (new.status = 'occupied' or old.status = 'occupied')
     and coalesce(current_setting('smarthost.contract_op', true), '') <> 'on' then
    raise exception 'ROOM_STATUS_MANAGED' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger guard_room_status before update of status on public.rooms
  for each row execute function private.guard_room_status();

-- ── append-only audit log for financial / contractual tables ──────────────
create or replace function private.audit_row()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row jsonb := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
begin
  insert into public.audit_logs (owner_id, actor_id, action, entity_type, entity_id, before, after)
  values (
    (v_row ->> 'owner_id')::uuid,
    (select auth.uid()),
    tg_table_name || '.' || lower(tg_op),
    tg_table_name,
    v_row ->> 'id',
    case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end,
    case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end
  );
  return null;
end;
$$;

create trigger audit after insert or update or delete on public.invoices
  for each row execute function private.audit_row();
create trigger audit after insert or update or delete on public.payments
  for each row execute function private.audit_row();
create trigger audit after insert or update or delete on public.rental_contracts
  for each row execute function private.audit_row();
create trigger audit after insert or update or delete on public.bank_accounts
  for each row execute function private.audit_row();

-- audit_logs itself can never be changed, even by mistake from a SECURITY DEFINER path
create or replace function private.block_audit_mutation()
returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception 'AUDIT_LOG_IMMUTABLE' using errcode = 'P0001';
end;
$$;
create trigger audit_logs_immutable before update or delete on public.audit_logs
  for each row execute function private.block_audit_mutation();
