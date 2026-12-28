-- Homi — 20261218000200: receiving-account routing hardening (docs/DEEP_AUDIT.md S-M2)
--
-- WHY: bank_accounts is unique on (bank_bin, account_number), but the SePay webhook resolves the owner from the
-- account number alone. Owner A could register owner B's account number under a different bank BIN; every transfer
-- to B then matched two owners, was stored with owner_id = null ('manual', AMBIGUOUS_ACCOUNT) and could not be
-- matched by B — B's automatic payments stopped. save_bank_account now refuses an account number that another owner
-- already registered under ANY bank. The webhook additionally narrows a multi-owner match by the transfer's gateway
-- (backend/api/src/server/sepay.ts) for rows that existed before this migration.
-- Residual risk (documented): whoever registers a number first keeps it; a disputed account is resolved by support.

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

revoke all on function public.save_bank_account(uuid, text, text, text, text, text, boolean) from public, anon;

-- S-L6: SUPER_ADMIN read every raw SePay payload (renter names in transfer content, full account numbers) through the
-- REST API, while the admin screen deliberately uses admin_system_monitoring() (no payload, account masked to 4 digits).
-- The platform view goes through that function only; the table stays readable by the owner side.
drop policy if exists webhook_events_select on public.payment_webhook_events;
create policy webhook_events_select on public.payment_webhook_events for select to authenticated
  using (private.has_owner_access(owner_id, array['OWNER', 'MANAGER']));
