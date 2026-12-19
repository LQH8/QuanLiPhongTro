-- SmartHost AI — 20261216000400: first-run setup writes (bảng giá điện nước, dịch vụ, tài khoản nhận tiền)
-- docs/DATABASE_DESIGN.md §Thiết lập lần đầu · used by /onboarding/setup steps 3–4 (and reusable from Cài đặt)
--
-- Each function is atomic (several rows change together), SECURITY DEFINER with an explicit owner check, and takes
-- p_owner_id from the SERVER session (never from a form) — the check rejects any owner the caller cannot act for.
--   set_utility_rate      OWNER/MANAGER  close the current rate of the same scope and open the new one
--                                         (history kept: rows are never deleted, invoices already issued keep their lines)
--   save_services         OWNER/MANAGER  upsert services by (owner_id, code); optionally attach them to every room
--   save_bank_account     OWNER only     add/update a receiving account; at most one default (bank_accounts_one_default)
-- Tier format (same as packages/types UtilityTier and packages/shared billing.calcUtilityCost):
--   [{ "from": 0, "to": 50, "unit_price_amount": 1984 }, …, { "from": 400, "to": null, "unit_price_amount": 3460 }]
--   contiguous from 0, integer bounds, only the last tier is open-ended, 1–10 tiers, integer VND prices.

create or replace function private.valid_utility_tiers(p_tiers jsonb)
returns boolean
language plpgsql immutable
set search_path = ''
as $$
declare
  v_n integer;
  v_prev_to numeric := 0;
  v_tier jsonb;
  v_from numeric;
  v_to numeric;
  v_price numeric;
  i integer;
begin
  if p_tiers is null or jsonb_typeof(p_tiers) <> 'array' then return false; end if;
  v_n := jsonb_array_length(p_tiers);
  if v_n < 1 or v_n > 10 then return false; end if;
  for i in 0 .. v_n - 1 loop
    v_tier := p_tiers -> i;
    if jsonb_typeof(v_tier) <> 'object'
       or jsonb_typeof(v_tier -> 'from') <> 'number'
       or jsonb_typeof(v_tier -> 'unit_price_amount') <> 'number'
       or (v_tier -> 'to' is not null and jsonb_typeof(v_tier -> 'to') not in ('number', 'null')) then
      return false;
    end if;
    v_from := (v_tier ->> 'from')::numeric;
    v_to := (v_tier ->> 'to')::numeric;
    v_price := (v_tier ->> 'unit_price_amount')::numeric;
    if v_from <> v_prev_to or v_from <> trunc(v_from) or v_price < 0 or v_price <> trunc(v_price) then
      return false;
    end if;
    if i < v_n - 1 then
      if v_to is null or v_to <= v_from or v_to <> trunc(v_to) then return false; end if;
      v_prev_to := v_to;
    elsif v_to is not null then
      return false; -- the last tier is open-ended
    end if;
  end loop;
  return true;
end;
$$;

create or replace function public.set_utility_rate(
  p_owner_id uuid,
  p_property_id uuid,
  p_utility_type text,
  p_pricing_model text,
  p_unit_price_amount bigint,
  p_tiers jsonb,
  p_effective_from date default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_from date := coalesce(p_effective_from, date_trunc('month', private.today_vn())::date);
  v_same uuid;
  v_next date;
  v_id uuid;
begin
  if p_owner_id is null or not private.has_owner_access(p_owner_id, array['OWNER', 'MANAGER']) then
    perform private.forbid();
  end if;
  if p_property_id is not null
     and not exists (select 1 from public.properties p where p.id = p_property_id and p.owner_id = p_owner_id) then
    perform private.forbid();
  end if;
  if p_utility_type not in ('electricity', 'water') or p_pricing_model not in ('flat', 'tiered') then
    raise exception 'INVALID_INPUT' using errcode = 'P0001';
  end if;
  if p_pricing_model = 'flat' and (p_unit_price_amount is null or p_unit_price_amount < 0) then
    raise exception 'INVALID_AMOUNT' using errcode = 'P0001';
  end if;
  if p_pricing_model = 'tiered' and not private.valid_utility_tiers(p_tiers) then
    raise exception 'INVALID_TIERS' using errcode = 'P0001';
  end if;

  perform private.lock_owner(p_owner_id);

  -- same scope = same owner, same property (null = all properties), same utility
  select r.id into v_same from public.utility_rates r
   where r.owner_id = p_owner_id and r.property_id is not distinct from p_property_id
     and r.utility_type = p_utility_type and r.effective_from = v_from;

  if v_same is not null then
    update public.utility_rates
       set pricing_model = p_pricing_model,
           unit_price_amount = case when p_pricing_model = 'flat' then p_unit_price_amount end,
           tiers = case when p_pricing_model = 'tiered' then p_tiers end
     where id = v_same;
    v_id := v_same;
  else
    -- close the rate in force at v_from; a later (future) rate bounds the new one
    update public.utility_rates r
       set effective_to = v_from
     where r.owner_id = p_owner_id and r.property_id is not distinct from p_property_id
       and r.utility_type = p_utility_type and r.effective_from < v_from
       and (r.effective_to is null or r.effective_to > v_from);
    select min(r.effective_from) into v_next from public.utility_rates r
     where r.owner_id = p_owner_id and r.property_id is not distinct from p_property_id
       and r.utility_type = p_utility_type and r.effective_from > v_from;
    insert into public.utility_rates (
      owner_id, property_id, utility_type, pricing_model, unit_price_amount, tiers, effective_from, effective_to
    ) values (
      p_owner_id, p_property_id, p_utility_type, p_pricing_model,
      case when p_pricing_model = 'flat' then p_unit_price_amount end,
      case when p_pricing_model = 'tiered' then p_tiers end,
      v_from, v_next
    ) returning id into v_id;
  end if;

  insert into public.audit_logs (owner_id, actor_id, action, entity_type, entity_id, after)
  values (p_owner_id, (select auth.uid()), 'utility_rates.set', 'utility_rates', v_id::text,
    jsonb_build_object('property_id', p_property_id, 'utility_type', p_utility_type, 'pricing_model', p_pricing_model,
                       'unit_price_amount', p_unit_price_amount, 'tiers', p_tiers, 'effective_from', v_from));
  return v_id;
end;
$$;

-- p_services: [{ code, name, unit, pricing_type, unit_price_amount, is_active }]  (1–20 items)
-- Returns the number of services written. Inactive items that do not exist yet are skipped (nothing to switch off).
create or replace function public.save_services(p_owner_id uuid, p_services jsonb, p_apply_to_all_rooms boolean default false)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item jsonb;
  v_id uuid;
  v_count integer := 0;
  v_active boolean;
  v_type text;
  v_price bigint;
begin
  if p_owner_id is null or not private.has_owner_access(p_owner_id, array['OWNER', 'MANAGER']) then
    perform private.forbid();
  end if;
  if p_services is null or jsonb_typeof(p_services) <> 'array'
     or jsonb_array_length(p_services) < 1 or jsonb_array_length(p_services) > 20 then
    raise exception 'INVALID_INPUT' using errcode = 'P0001';
  end if;

  for v_item in select * from jsonb_array_elements(p_services) loop
    v_active := coalesce((v_item ->> 'is_active')::boolean, true);
    v_type := v_item ->> 'pricing_type';
    -- ::bigint rejects fractional money ("invalid input syntax")
    v_price := (v_item ->> 'unit_price_amount')::bigint;
    if v_type not in ('fixed', 'per_person') then
      raise exception 'INVALID_INPUT' using errcode = 'P0001'; -- metered = điện/nước → utility_rates
    end if;

    if not v_active and not exists (
      select 1 from public.services s where s.owner_id = p_owner_id and s.code = v_item ->> 'code'
    ) then
      continue;
    end if;

    insert into public.services (owner_id, name, code, unit, pricing_type, unit_price_amount, is_active)
    values (p_owner_id, trim(v_item ->> 'name'), v_item ->> 'code', trim(v_item ->> 'unit'), v_type, v_price, v_active)
    on conflict (owner_id, code) do update
      set name = excluded.name, unit = excluded.unit, pricing_type = excluded.pricing_type,
          unit_price_amount = excluded.unit_price_amount, is_active = excluded.is_active
    returning id into v_id;
    v_count := v_count + 1;

    if p_apply_to_all_rooms and v_active then
      insert into public.room_services (owner_id, room_id, service_id)
      select p_owner_id, r.id, v_id from public.rooms r where r.owner_id = p_owner_id
      on conflict (room_id, service_id) do nothing;
    end if;
  end loop;

  insert into public.audit_logs (owner_id, actor_id, action, entity_type, after)
  values (p_owner_id, (select auth.uid()), 'services.save', 'services',
          jsonb_build_object('count', v_count, 'apply_to_all_rooms', coalesce(p_apply_to_all_rooms, false)));
  return v_count;
end;
$$;

-- The receiving account must be unique platform-wide (the SePay webhook resolves the owner from it):
-- an account already registered by another owner → BANK_ACCOUNT_TAKEN (no detail about that owner).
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

  select * into v_existing from public.bank_accounts b
   where b.bank_bin = p_bank_bin and b.account_number = p_account_number;
  if found and v_existing.owner_id <> p_owner_id then
    raise exception 'BANK_ACCOUNT_TAKEN' using errcode = 'P0001';
  end if;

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

revoke all on function private.valid_utility_tiers(jsonb) from public, anon;
revoke all on function public.set_utility_rate(uuid, uuid, text, text, bigint, jsonb, date) from public, anon;
revoke all on function public.save_services(uuid, jsonb, boolean) from public, anon;
revoke all on function public.save_bank_account(uuid, text, text, text, text, text, boolean) from public, anon;
grant execute on function public.set_utility_rate(uuid, uuid, text, text, bigint, jsonb, date) to authenticated;
grant execute on function public.save_services(uuid, jsonb, boolean) to authenticated;
grant execute on function public.save_bank_account(uuid, text, text, text, text, text, boolean) to authenticated;
