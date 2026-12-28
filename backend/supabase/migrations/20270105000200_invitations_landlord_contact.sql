-- Homi — 20270105000200: employee invitations that are easy to follow, the landlord's phone for renters, one money format
-- docs/DATABASE_DESIGN.md §Nhân viên · skill multi-tenant-security
--
-- §1 invitation_preview()       who invites, for which job and which email. The id is random and only in the link the landlord sends.
-- §2 accept_employee_invite     an EMPTY landlord account (no property, renter or employee) turns into the employee's account.
-- §3 update_invited_email()     the landlord fixes a mistyped email while nobody has accepted yet.
-- §4 my_landlord_contacts()     a renter sees the name and phone of the landlord of their own contracts.
-- §5 notifications              amounts written as "1.500.000 ₫" everywhere (some functions still wrote "1,500,000 đ").
--
-- Rollback: drop functions invitation_preview, update_invited_email, my_landlord_contacts; restore accept_employee_invite
--   from 20261231000100. §5 only changes wording.

-- ── §1 ──────────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.invitation_preview(p_invitation_id uuid)
returns table (owner_name text, role text, full_name text, email text, property_names text[])
language sql stable security definer
set search_path = ''
as $$
  select p.full_name, e.role, e.full_name, e.email,
         array(select distinct pr.name from public.employee_assignments a join public.properties pr on pr.id = a.property_id
                where a.employee_id = e.id order by pr.name)
    from public.employees e join public.profiles p on p.id = e.owner_id
   where e.id = p_invitation_id and e.status = 'invited' and e.user_id is null;
$$;
revoke all on function public.invitation_preview(uuid) from public;
grant execute on function public.invitation_preview(uuid) to anon, authenticated;

-- ── §2 copied from 20261231000100; the change is marked "§2" ─────────────────────────────────────────────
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
  update public.employees set user_id = v_uid, status = 'active', joined_at = now() where id = v_e.id;
  insert into public.user_roles (user_id, role) values (v_uid, v_e.role) on conflict do nothing;
  return v_e.owner_id;
end;
$$;

-- ── §3 ──────────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.update_invited_email(p_employee_id uuid, p_email text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_e public.employees;
  v_email text := lower(trim(coalesce(p_email, '')));
begin
  select * into v_e from public.employees where id = p_employee_id for update;
  if not found or not private.has_owner_access(v_e.owner_id, array['OWNER']) then
    perform private.forbid();
  end if;
  if v_e.user_id is not null or v_e.joined_at is not null or v_e.status <> 'invited' then
    raise exception 'INVALID_STATE' using errcode = 'P0001';
  end if;
  if v_email !~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$' or char_length(v_email) > 254 then
    raise exception 'INVALID_INPUT' using errcode = 'P0001';
  end if;
  if v_email <> lower(v_e.email) then
    update public.employees set email = v_email where id = v_e.id;
    insert into public.audit_logs (owner_id, actor_id, action, entity_type, entity_id, before, after)
    values (v_e.owner_id, (select auth.uid()), 'employees.update_invited_email', 'employees', v_e.id::text,
      jsonb_build_object('email', v_e.email), jsonb_build_object('email', v_email));
  end if;
  return v_e.id;
end;
$$;
revoke all on function public.update_invited_email(uuid, text) from public, anon;
grant execute on function public.update_invited_email(uuid, text) to authenticated;

-- ── §4 ──────────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.my_landlord_contacts()
returns table (contract_id uuid, owner_name text, phone text)
language sql stable security definer
set search_path = ''
as $$
  select c.id, p.full_name, nullif(trim(coalesce(p.phone, '')), '')
    from public.rental_contracts c join public.profiles p on p.id = c.owner_id
   where c.id in (select private.my_contract_ids()) and c.status <> 'draft';
$$;
revoke all on function public.my_landlord_contacts() from public, anon;
grant execute on function public.my_landlord_contacts() to authenticated;

-- ── §5 rewrites only the "to_char(x, '…') || ' đ" pieces of the live functions, nothing else in them ─────
do $$
declare
  v_f record;
begin
  for v_f in
    select p.oid, pg_get_functiondef(p.oid) as def
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname in ('public', 'private') and p.prosrc like '%''FM999G999G999G999'') || '' đ%'
  loop
    execute regexp_replace(v_f.def, 'to_char\(([a-z_.]+), ''FM999G999G999G999''\) \|\| '' đ', 'private.format_vnd(\1::bigint) || ''', 'g');
  end loop;
  if exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname in ('public', 'private') and p.prosrc like '%''FM999G999G999G999'')%'
  ) then
    raise exception 'a notification still uses the old money format';
  end if;
end $$;
