-- Homi — 20261225000200: audit fixes, batch 1 (security & money integrity)
-- Findings from the 2026-12-25 audit; each section names the bug it closes. Not applied remotely until approved.
--
-- §1  bank_accounts: owners could INSERT/UPDATE the table directly over PostgREST and skip save_bank_account()'s
--     cross-owner check (BANK_ACCOUNT_TAKEN). A copied account number then made every SePay transfer to the real owner
--     AMBIGUOUS (owner_id = null) — automatic and manual matching both stopped. Writes now go through the function only;
--     the function also serialises on the account number so two owners cannot register it concurrently.
-- Rollback §1: grant insert, update on public.bank_accounts to authenticated; re-run 20261218000200's save_bank_account.
--
-- §2  A contract signed ahead of its start date leaves the room 'reserved'; nothing ever moved it to 'occupied', so the
--     room never appeared on the meter-reading page and its invoices silently had no điện/nước lines.
--     activate_started_contracts() (daily cron, service role) flips such rooms once start_date <= today (VN).
-- Rollback §2: drop function public.activate_started_contracts();
--
-- §3  A MANAGER could invite their own e-mail to an unlinked renter and accept it: their login became that renter, and
--     kept the renter's contract, invoices, phone, CCCD last-4 and the owner's bank accounts after being let go.
--     accept_tenant_invitation() now refuses the owner and anyone who is (or was) an employee of that owner.
-- Rollback §3: re-run accept_tenant_invitation from 20261208000300.
--
-- §4  Meter readings: the "already billed — void the invoice first" rule lived only in TypeScript, so STAFF could PATCH
--     a billed reading over PostgREST; the owner's confirmation stayed on the changed value and nothing was logged.
--     Now (trigger reading_guard): values of a reading on a non-void invoice cannot change (READING_BILLED); a value
--     change by someone who cannot confirm (STAFF) drops the confirmation; every insert/update/delete is audited.
-- Rollback §4: drop trigger reading_guard on public.utility_readings; drop trigger audit on public.utility_readings;
--              drop function private.reading_guard();

-- ════════════════════════════════════════════════════════════════════════════
-- §1 bank_accounts: writes only through save_bank_account()
-- ════════════════════════════════════════════════════════════════════════════
revoke insert, update on public.bank_accounts from authenticated;
drop policy if exists bank_accounts_insert on public.bank_accounts;
drop policy if exists bank_accounts_update on public.bank_accounts;

create or replace function public.save_bank_account(
  p_owner_id uuid,
  p_bank_bin text,
  p_bank_code text,
  p_bank_name text,
  p_account_number text,
  p_account_name text,
  p_make_default boolean default true
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_existing public.bank_accounts;
  v_id uuid;
  v_default boolean;
begin
  if p_owner_id is null or not private.has_owner_access(p_owner_id, array['OWNER']) then
    perform private.forbid();
  end if;
  if p_bank_bin !~ '^\d{6}$' or p_account_number !~ '^\d{4,19}$'
     or coalesce(trim(p_bank_code), '') = '' or coalesce(trim(p_bank_name), '') = '' or coalesce(trim(p_account_name), '') = '' then
    raise exception 'INVALID_INPUT' using errcode = 'P0001';
  end if;

  perform private.lock_owner(p_owner_id);
  -- two different owners registering the same number at once would both pass the check below: serialise per number
  perform pg_advisory_xact_lock(hashtextextended('bank_account:' || p_account_number, 0));

  -- the SePay webhook routes a transfer by account number: the same number under ANOTHER bank BIN of another owner
  -- would make every transfer to the real owner ambiguous (owner_id = null) — refuse it whatever the BIN
  if exists (
    select 1 from public.bank_accounts b
     where b.account_number = p_account_number and b.owner_id <> p_owner_id
  ) then
    raise exception 'BANK_ACCOUNT_TAKEN' using errcode = 'P0001';
  end if;
  select * into v_existing from public.bank_accounts b
   where b.owner_id = p_owner_id and b.bank_bin = p_bank_bin and b.account_number = p_account_number;

  -- the first account is always the default; otherwise only when asked
  v_default := coalesce(p_make_default, false)
    or not exists (select 1 from public.bank_accounts b where b.owner_id = p_owner_id and b.is_default
                   and b.id is distinct from v_existing.id);
  if v_default then
    update public.bank_accounts set is_default = false
     where owner_id = p_owner_id and is_default and id is distinct from v_existing.id;
  end if;

  if v_existing.id is not null then
    update public.bank_accounts
       set bank_code = upper(trim(p_bank_code)), bank_name = trim(p_bank_name),
           account_name = upper(trim(p_account_name)), is_default = v_default or v_existing.is_default
     where id = v_existing.id;
    v_id := v_existing.id;
  else
    insert into public.bank_accounts (owner_id, bank_bin, bank_code, bank_name, account_number, account_name, is_default)
    values (p_owner_id, p_bank_bin, upper(trim(p_bank_code)), trim(p_bank_name), p_account_number,
            upper(trim(p_account_name)), v_default)
    returning id into v_id;
  end if;
  -- bank_accounts already carries the generic audit trigger (before/after rows)
  return v_id;
end;
$$;

-- ════════════════════════════════════════════════════════════════════════════
-- §2 reserved → occupied when an active contract has started (daily job)
-- ════════════════════════════════════════════════════════════════════════════
create or replace function public.activate_started_contracts()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  if not (private.is_service_role() or private.is_super_admin()) then
    perform private.forbid();
  end if;
  perform set_config('smarthost.contract_op', 'on', true); -- guard_room_status: occupied is owned by contract code
  update public.rooms r
     set status = 'occupied'
   where r.status = 'reserved'
     and exists (
       select 1 from public.rental_contracts c
        where c.room_id = r.id and c.status = 'active'
          and c.start_date <= private.today_vn() and c.end_date >= private.today_vn()
     );
  get diagnostics v_count = row_count;
  perform set_config('smarthost.contract_op', 'off', true);
  return v_count;
end;
$$;

revoke all on function public.activate_started_contracts() from public, anon, authenticated;
grant execute on function public.activate_started_contracts() to service_role;

-- ════════════════════════════════════════════════════════════════════════════
-- §3 staff / owner accounts cannot accept a renter invitation of the same owner
-- ════════════════════════════════════════════════════════════════════════════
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
  -- the owner's own staff (current or former) and the owner cannot become one of the owner's renters
  if v_uid = v_i.owner_id
     or exists (select 1 from public.employees e where e.owner_id = v_i.owner_id and e.user_id = v_uid) then
    raise exception 'INVITATION_STAFF_ACCOUNT' using errcode = 'P0001';
  end if;
  update public.tenants set user_id = v_uid where id = v_i.tenant_id and user_id is null;
  get diagnostics v_rows = row_count;
  if v_rows = 0 then raise exception 'INVITATION_NOT_FOUND' using errcode = 'P0001'; end if;
  update public.tenant_invitations set status = 'accepted', accepted_at = now() where id = v_i.id;
  insert into public.user_roles (user_id, role) values (v_uid, 'TENANT') on conflict do nothing;
  return v_i.tenant_id;
end;
$$;

-- ════════════════════════════════════════════════════════════════════════════
-- §4 billed readings are frozen; STAFF edits need re-confirmation; readings are audited
-- ════════════════════════════════════════════════════════════════════════════
create or replace function private.reading_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (new.previous_value, new.current_value, new.meter_reset, new.utility_type, new.period, new.room_id)
     is distinct from (old.previous_value, old.current_value, old.meter_reset, old.utility_type, old.period, old.room_id) then
    if exists (
      select 1 from public.invoice_items ii join public.invoices i on i.id = ii.invoice_id
       where ii.utility_reading_id = old.id and i.status <> 'void'
    ) then
      raise exception 'READING_BILLED' using errcode = 'P0001';
    end if;
    -- runs after reading_attribution (trigger names fire alphabetically): a STAFF value change is no longer "confirmed"
    if (select auth.uid()) is not null and not private.has_owner_access(new.owner_id, array['OWNER', 'MANAGER']) then
      new.confirmed_by := null;
      new.confirmed_at := null;
    end if;
  end if;
  return new;
end;
$$;

create trigger reading_guard before update on public.utility_readings
  for each row execute function private.reading_guard();
create trigger audit after insert or update or delete on public.utility_readings
  for each row execute function private.audit_row();

revoke all on function private.reading_guard() from public, anon;
