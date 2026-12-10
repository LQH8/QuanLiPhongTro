-- SmartHost AI — 20261208000300: security hardening (red-team findings SEC-001 … SEC-015)
-- docs/VULNERABILITY_REGISTER.md · docs/SECURITY_REMEDIATION_REPORT.md
-- Additive / non-destructive: no table or column is dropped and no data is deleted. Old entry points that are
-- unsafe (link_tenant_account, accept_employee_invites) are REVOKED, not dropped. Rollback block at the end.

-- ════════════════════════════════════════════════════════════════════════════
-- SEC-001  Forced employee association / session-context hijack
--   Owners may only create `invited` rows without a user; only the invited person can accept ONE invitation
--   explicitly (verified email match). user_id / joined_at are never writable by the client.
-- ════════════════════════════════════════════════════════════════════════════
revoke insert, update on public.employees from authenticated;
grant insert (owner_id, full_name, email, phone, role) on public.employees to authenticated;
grant update (full_name, phone, role, status) on public.employees to authenticated;

drop policy if exists employees_insert on public.employees;
create policy employees_insert on public.employees for insert to authenticated
  with check (
    private.has_owner_access(owner_id, array['OWNER'])
    and user_id is null and status = 'invited' and joined_at is null
  );
drop policy if exists employees_update on public.employees;
create policy employees_update on public.employees for update to authenticated
  using (private.has_owner_access(owner_id, array['OWNER']))
  with check (
    private.has_owner_access(owner_id, array['OWNER'])
    -- an 'active' row must belong to someone who accepted; an unaccepted row can only be invited/disabled
    and (status <> 'active' or user_id is not null)
  );

-- invite_employee is SECURITY INVOKER: it must not name columns the client may not write (status → default).
create or replace function public.invite_employee(
  p_full_name text, p_email text, p_phone text, p_role text, p_property_ids uuid[]
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_owner uuid := (select auth.uid());
  v_id uuid;
  v_prop uuid;
begin
  if v_owner is null or not private.has_owner_access(v_owner, array['OWNER']) then
    perform private.forbid();
  end if;
  insert into public.employees (owner_id, full_name, email, phone, role)
  values (v_owner, trim(p_full_name), lower(trim(p_email)), p_phone, p_role)
  returning id into v_id;
  foreach v_prop in array coalesce(p_property_ids, '{}') loop
    insert into public.employee_assignments (owner_id, employee_id, property_id) values (v_owner, v_id, v_prop);
  end loop;
  return v_id;
end;
$$;

-- The caller's CONFIRMED email (null when unconfirmed / anonymous).
create or replace function private.my_verified_email()
returns text
language sql stable security definer
set search_path = ''
as $$
  select lower(u.email) from auth.users u
  where u.id = (select auth.uid()) and u.email_confirmed_at is not null;
$$;

-- Accept ONE employee invitation, explicitly, as the invited person.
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
  update public.employees set user_id = v_uid, status = 'active', joined_at = now() where id = v_e.id;
  insert into public.user_roles (user_id, role) values (v_uid, v_e.role) on conflict do nothing;
  return v_e.owner_id;
end;
$$;

-- Bulk auto-accept is withdrawn: it would silently accept an attacker's invitation together with real ones.
revoke execute on function public.accept_employee_invites() from authenticated;

-- Deterministic owner context: own OWNER account first, else the EARLIEST accepted employment
-- (joined_at is set only by accept_employee_invite, so a later invitation can never take over the context).
create or replace function public.current_session_context()
returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'user_id', (select auth.uid()),
    'full_name', (select p.full_name from public.profiles p where p.id = (select auth.uid())),
    'email', (select p.email from public.profiles p where p.id = (select auth.uid())),
    'roles', coalesce((
      select jsonb_agg(distinct r.role) from (
        select ur.role from public.user_roles ur where ur.user_id = (select auth.uid())
        union
        select e.role from public.employees e where e.user_id = (select auth.uid()) and e.status = 'active'
      ) r
    ), '[]'::jsonb),
    'owner_id', coalesce(
      (select ur.user_id from public.user_roles ur where ur.user_id = (select auth.uid()) and ur.role = 'OWNER'),
      (select e.owner_id from public.employees e
       where e.user_id = (select auth.uid()) and e.status = 'active'
       order by e.joined_at asc nulls last, e.id asc limit 1)
    )
  )
  where (select auth.uid()) is not null;
$$;

-- ════════════════════════════════════════════════════════════════════════════
-- SEC-002  Tenant account linking without consent + user-id oracle
--   Replaced by invitation + explicit acceptance by the renter. No function reveals whether an email exists.
-- ════════════════════════════════════════════════════════════════════════════
create table public.tenant_invitations (
  id           uuid primary key default gen_random_uuid(),
  owner_id     uuid not null references public.profiles (id) on delete cascade,
  tenant_id    uuid not null,
  email        text not null check (email = lower(email) and char_length(email) between 3 and 254),
  status       text not null default 'pending' check (status in ('pending', 'accepted', 'revoked')),
  created_by   uuid,
  created_at   timestamptz not null default now(),
  expires_at   timestamptz not null default now() + interval '14 days',
  accepted_at  timestamptz,
  foreign key (owner_id, tenant_id) references public.tenants (owner_id, id) on delete cascade
);
create unique index tenant_invitations_one_pending on public.tenant_invitations (tenant_id) where status = 'pending';
create index tenant_invitations_email_idx on public.tenant_invitations (email) where status = 'pending';

alter table public.tenant_invitations enable row level security;
create policy tenant_invitations_select on public.tenant_invitations for select to authenticated
  using (owner_id = any ((select private.accessible_owner_ids(array['OWNER', 'MANAGER']))::uuid[]));
revoke all on public.tenant_invitations from anon, authenticated;
grant select on public.tenant_invitations to authenticated;
grant all on public.tenant_invitations to service_role;

create or replace function public.invite_tenant_account(p_tenant_id uuid, p_email text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_t public.tenants;
  v_email text := lower(trim(p_email));
  v_id uuid;
begin
  select * into v_t from public.tenants where id = p_tenant_id for update;
  if not found or not private.has_owner_access(v_t.owner_id, array['OWNER', 'MANAGER']) then
    perform private.forbid();
  end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'INVALID_INPUT' using errcode = 'P0001';
  end if;
  if v_t.user_id is not null then
    raise exception 'TENANT_ALREADY_LINKED' using errcode = 'P0001';
  end if;
  update public.tenant_invitations set status = 'revoked' where tenant_id = v_t.id and status = 'pending';
  insert into public.tenant_invitations (owner_id, tenant_id, email, created_by)
  values (v_t.owner_id, v_t.id, v_email, (select auth.uid()))
  returning id into v_id;
  -- deliberately no lookup of auth.users: the response is identical whether or not the email is registered
  return v_id;
end;
$$;

create or replace function public.accept_tenant_invitation(p_invitation_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_email text := private.my_verified_email();
  v_i public.tenant_invitations;
  v_rows integer;
begin
  if v_uid is null or v_email is null then perform private.forbid(); end if;
  select * into v_i from public.tenant_invitations where id = p_invitation_id for update;
  if not found or v_i.status <> 'pending' or v_i.expires_at < now() or v_i.email <> v_email then
    raise exception 'INVITATION_NOT_FOUND' using errcode = 'P0001';
  end if;
  update public.tenants set user_id = v_uid where id = v_i.tenant_id and user_id is null;
  get diagnostics v_rows = row_count;
  if v_rows = 0 then raise exception 'INVITATION_NOT_FOUND' using errcode = 'P0001'; end if;
  update public.tenant_invitations set status = 'accepted', accepted_at = now() where id = v_i.id;
  insert into public.user_roles (user_id, role) values (v_uid, 'TENANT') on conflict do nothing;
  return v_i.tenant_id;
end;
$$;

-- What the signed-in person has been invited to (only invitations addressed to THEIR confirmed email).
create or replace function public.my_pending_invitations()
returns table (kind text, invitation_id uuid, owner_name text, role text, created_at timestamptz)
language sql stable security definer
set search_path = ''
as $$
  select 'employee', e.id, p.full_name, e.role, e.invited_at
  from public.employees e join public.profiles p on p.id = e.owner_id
  where e.status = 'invited' and e.user_id is null and lower(e.email) = private.my_verified_email()
    and e.owner_id <> (select auth.uid())
  union all
  select 'tenant', i.id, p.full_name, 'TENANT', i.created_at
  from public.tenant_invitations i join public.profiles p on p.id = i.owner_id
  where i.status = 'pending' and i.expires_at > now() and i.email = private.my_verified_email();
$$;

revoke execute on function public.link_tenant_account(uuid, text) from authenticated;

-- tenants.user_id is set ONLY by accept_tenant_invitation()
revoke insert, update on public.tenants from authenticated;
grant insert (owner_id, full_name, phone, email, date_of_birth, gender, id_number_hash, id_number_last4, id_consent_at,
              permanent_address, occupation, emergency_contact_name, emergency_contact_phone, status, notes)
  on public.tenants to authenticated;
grant update (full_name, phone, email, date_of_birth, gender, id_number_hash, id_number_last4, id_consent_at,
              permanent_address, occupation, emergency_contact_name, emergency_contact_phone, status, notes)
  on public.tenants to authenticated;

-- ════════════════════════════════════════════════════════════════════════════
-- SEC-005  STAFF limited to renters / people of their assigned properties
-- ════════════════════════════════════════════════════════════════════════════
create or replace function private.staff_contract_ids()
returns uuid[]
language sql stable security definer
set search_path = ''
as $$
  select coalesce(array_agg(c.id), '{}')
  from public.rental_contracts c
  where c.room_id = any (private.staff_room_ids());
$$;

create or replace function private.staff_tenant_ids()
returns uuid[]
language sql stable security definer
set search_path = ''
as $$
  select coalesce(array_agg(distinct ct.tenant_id), '{}')
  from public.contract_tenants ct
  where ct.contract_id = any (private.staff_contract_ids());
$$;

drop policy if exists tenants_select on public.tenants;
create policy tenants_select on public.tenants for select to authenticated
  using (
    owner_id = any ((select private.accessible_owner_ids(array['OWNER', 'MANAGER']))::uuid[])
    or id = any ((select private.staff_tenant_ids())::uuid[])
    or id in (select private.my_tenant_ids())
  );

drop policy if exists contract_tenants_select on public.contract_tenants;
create policy contract_tenants_select on public.contract_tenants for select to authenticated
  using (
    owner_id = any ((select private.accessible_owner_ids(array['OWNER', 'MANAGER']))::uuid[])
    or contract_id = any ((select private.staff_contract_ids())::uuid[])
    or contract_id in (select private.my_contract_ids())
  );

-- colleagues' names/emails/phones: OWNER/MANAGER, or your own row
drop policy if exists employees_select on public.employees;
create policy employees_select on public.employees for select to authenticated
  using (private.has_owner_access(owner_id, array['OWNER', 'MANAGER']) or user_id = (select auth.uid()));
drop policy if exists assignments_select on public.employee_assignments;
create policy assignments_select on public.employee_assignments for select to authenticated
  using (
    private.has_owner_access(owner_id, array['OWNER', 'MANAGER'])
    or employee_id in (select e.id from public.employees e where e.user_id = (select auth.uid()))
  );

-- ════════════════════════════════════════════════════════════════════════════
-- SEC-006  Maintenance photos: path {owner_id}/{room_id}/{file}; tenants only for rooms they CURRENTLY rent
-- ════════════════════════════════════════════════════════════════════════════
create or replace function private.object_room(p_name text)
returns uuid
language sql immutable
set search_path = ''
as $$
  select private.try_uuid((storage.foldername(p_name))[2]);
$$;

drop policy if exists maintenance_photos_select on storage.objects;
create policy maintenance_photos_select on storage.objects for select to authenticated
  using (
    bucket_id = 'maintenance-photos'
    and (
      private.has_owner_access(private.object_owner(name), array['OWNER', 'MANAGER'])
      or private.object_room(name) = any ((select private.staff_room_ids())::uuid[])
      or private.object_room(name) in (select private.my_room_ids())
    )
  );
drop policy if exists maintenance_photos_insert on storage.objects;
create policy maintenance_photos_insert on storage.objects for insert to authenticated
  with check (
    bucket_id = 'maintenance-photos'
    and (
      private.has_owner_access(private.object_owner(name), array['OWNER', 'MANAGER'])
      or private.object_room(name) = any ((select private.staff_room_ids())::uuid[])
      or private.object_room(name) in (select private.my_room_ids())
    )
    -- the room must belong to the owner named in the first segment
    and exists (select 1 from public.rooms r where r.id = private.object_room(name) and r.owner_id = private.object_owner(name))
  );

-- ════════════════════════════════════════════════════════════════════════════
-- SEC-007  Plan limits also on re-activation (archived → active, disabled → invited/active)
-- ════════════════════════════════════════════════════════════════════════════
create or replace function private.enforce_plan_limits_on_reactivate()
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
  if tg_table_name = 'properties' and not (old.status <> 'active' and new.status = 'active') then
    return new;
  end if;
  if tg_table_name = 'employees' and not (old.status = 'disabled' and new.status <> 'disabled') then
    return new;
  end if;
  perform private.lock_owner(new.owner_id);
  v_plan := private.owner_plan(new.owner_id);
  if tg_table_name = 'properties' then
    v_limit := v_plan.max_properties;
    select count(*) into v_count from public.properties where owner_id = new.owner_id and status = 'active' and id <> new.id;
  else
    v_limit := v_plan.max_employees;
    select count(*) into v_count from public.employees where owner_id = new.owner_id and status <> 'disabled' and id <> new.id;
  end if;
  if v_limit is not null and v_count >= v_limit then
    raise exception 'PLAN_LIMIT_REACHED' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger enforce_plan_limit_reactivate before update of status on public.properties
  for each row execute function private.enforce_plan_limits_on_reactivate();
create trigger enforce_plan_limit_reactivate before update of status on public.employees
  for each row execute function private.enforce_plan_limits_on_reactivate();

-- ════════════════════════════════════════════════════════════════════════════
-- SEC-008  A co-tenant who moved out keeps the history up to the move-out date, nothing after it
-- ════════════════════════════════════════════════════════════════════════════
create or replace function private.tenant_period_visible(p_contract_id uuid, p_period date)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.contract_tenants ct
    join public.tenants t on t.id = ct.tenant_id
    where ct.contract_id = p_contract_id and t.user_id = (select auth.uid())
      and (ct.left_at is null or p_period <= ct.left_at)
  );
$$;

drop policy if exists invoices_select on public.invoices;
create policy invoices_select on public.invoices for select to authenticated
  using (
    owner_id = any ((select private.accessible_owner_ids(array['OWNER', 'MANAGER']))::uuid[])
    or room_id = any ((select private.staff_room_ids())::uuid[])
    or (contract_id in (select private.my_contract_ids()) and status <> 'draft'
        and private.tenant_period_visible(contract_id, period))
  );

drop policy if exists payments_select on public.payments;
create policy payments_select on public.payments for select to authenticated
  using (
    owner_id = any ((select private.accessible_owner_ids(array['OWNER', 'MANAGER']))::uuid[])
    or exists (
      select 1 from public.invoices i
      where i.id = invoice_id and i.contract_id in (select private.my_contract_ids())
        and private.tenant_period_visible(i.contract_id, i.period)
    )
    or (select private.is_super_admin())
  );
-- invoice_items already follows invoice visibility (exists … invoices under RLS) — unchanged.

-- ════════════════════════════════════════════════════════════════════════════
-- SEC-009  Profile email is owned by Supabase Auth, not editable through the API
-- ════════════════════════════════════════════════════════════════════════════
revoke update on public.profiles from authenticated;
grant update (full_name, phone, avatar_url) on public.profiles to authenticated;

create or replace function private.sync_profile_email()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.profiles set email = new.email where id = new.id;
  return new;
end;
$$;
create trigger sync_profile_email after update of email on auth.users
  for each row when (new.email is distinct from old.email)
  execute function private.sync_profile_email();

-- ════════════════════════════════════════════════════════════════════════════
-- SEC-010  Who recorded / confirmed a meter reading is decided by the server, not by the request
-- ════════════════════════════════════════════════════════════════════════════
create or replace function private.reading_attribution()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_can_confirm boolean;
begin
  if v_uid is null then
    return new;  -- service role / migrations / seed
  end if;
  v_can_confirm := private.has_owner_access(new.owner_id, array['OWNER', 'MANAGER']);
  if tg_op = 'INSERT' then
    new.recorded_by := v_uid;
    if v_can_confirm and new.confirmed_by is not null then
      new.confirmed_by := v_uid;
      new.confirmed_at := now();
    else
      new.confirmed_by := null;
      new.confirmed_at := null;
    end if;
  else
    new.recorded_by := old.recorded_by;  -- never re-attributed
    if new.confirmed_by is distinct from old.confirmed_by or new.confirmed_at is distinct from old.confirmed_at then
      if v_can_confirm and new.confirmed_by is not null then
        new.confirmed_by := v_uid;
        new.confirmed_at := now();
      elsif v_can_confirm then
        new.confirmed_at := null;       -- an OWNER/MANAGER may withdraw a confirmation
      else
        new.confirmed_by := old.confirmed_by;
        new.confirmed_at := old.confirmed_at;
      end if;
    end if;
  end if;
  return new;
end;
$$;
create trigger reading_attribution before insert or update on public.utility_readings
  for each row execute function private.reading_attribution();

-- ════════════════════════════════════════════════════════════════════════════
-- SEC-015  Audit rows: header values sent by the caller are labelled as client-reported, never stored as facts.
--          Trusted attribution = actor_id (from the verified JWT) + created_at. The client-reported trace id is
--          still searchable for correlation: metadata->'client_reported'->>'request_id'.
-- ════════════════════════════════════════════════════════════════════════════
create or replace function private.audit_row()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row jsonb := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  v_rid text := private.request_header('x-request-id');
begin
  insert into public.audit_logs (owner_id, actor_id, action, entity_type, entity_id, before, after, metadata)
  values (
    (v_row ->> 'owner_id')::uuid,
    (select auth.uid()),
    tg_table_name || '.' || lower(tg_op),
    tg_table_name,
    v_row ->> 'id',
    case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end,
    case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end,
    jsonb_build_object('client_reported', jsonb_strip_nulls(jsonb_build_object(
      'request_id', case when v_rid ~ '^[A-Za-z0-9-]{8,64}$' then v_rid end,
      'ip', left(split_part(coalesce(private.request_header('x-forwarded-for'), ''), ',', 1), 64),
      'user_agent', left(private.request_header('user-agent'), 256)
    )))
  );
  return null;
end;
$$;

-- ── privileges for new functions ────────────────────────────────────────────
revoke execute on function public.accept_employee_invite(uuid), public.invite_tenant_account(uuid, text),
  public.accept_tenant_invitation(uuid), public.my_pending_invitations() from public, anon;
grant execute on function public.accept_employee_invite(uuid), public.invite_tenant_account(uuid, text),
  public.accept_tenant_invitation(uuid), public.my_pending_invitations() to authenticated, service_role;
revoke all on function private.my_verified_email(), private.staff_contract_ids(), private.staff_tenant_ids(),
  private.tenant_period_visible(uuid, date), private.object_room(text) from public, anon;
grant execute on function private.my_verified_email(), private.staff_contract_ids(), private.staff_tenant_ids(),
  private.tenant_period_visible(uuid, date), private.object_room(text) to authenticated, service_role;

-- ════════════════════════════════════════════════════════════════════════════
-- ROLLBACK (manual, reviewed — restores the vulnerable behaviour, use only to unblock an outage):
--   grant insert, update on public.employees, public.tenants to authenticated; grant update on public.profiles to authenticated;
--   grant execute on function public.link_tenant_account(uuid,text), public.accept_employee_invites() to authenticated;
--   drop trigger reading_attribution on public.utility_readings; drop trigger sync_profile_email on auth.users;
--   drop trigger enforce_plan_limit_reactivate on public.properties; … on public.employees;
--   recreate the previous policies/functions from 20261207000700, 20261207000800, 20261207001000,
--   20261208000100 (audit_row) and 20261208000200 (tenants/contract_tenants/invoices/payments select);
--   drop table public.tenant_invitations; drop the new private helper functions.
-- ════════════════════════════════════════════════════════════════════════════
