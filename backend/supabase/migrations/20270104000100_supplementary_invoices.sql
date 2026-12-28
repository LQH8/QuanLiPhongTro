-- Supplementary invoices ("hóa đơn bổ sung") — owner workflow batch 2, part 1
-- docs/DATABASE_DESIGN.md §invoices · skills payment-integration / database-architect
--
-- §1 invoices.kind: 'monthly' (one live invoice per contract per month, as before) or 'supplementary' (money that came
--    up after the month's invoice was sent: electricity / water used until the move-out day, a broken lock…).
--    The issued monthly invoice is never touched. At most ONE supplementary draft per contract per month, which also
--    makes a double click harmless.
-- §2 create_invoice_with_items: "already invoiced" looks at the monthly invoice only.
-- §3 create_supplementary_invoice(contract, period, items): OWNER/MANAGER, needs an issued monthly invoice.
-- §4 void_invoice: a monthly invoice cannot be voided while a supplementary one still charges electricity / water of the
--    same month — the new monthly invoice would run to the move-out value and charge those units twice.
-- §5 terminate_rental_contract: "3 months unpaid" (Đ.172 k2 b) counts monthly invoices only.
--
-- Rollback: void every live supplementary invoice, then restore create_invoice_with_items (20261218000100), void_invoice
--   (20261207000800), terminate_rental_contract (20261228000200); drop function create_supplementary_invoice;
--   drop index invoices_one_supplementary_draft, invoices_one_per_contract_period; recreate the latter without kind;
--   alter table public.invoices drop column kind.

-- ── §1 ──────────────────────────────────────────────────────────────────────────────────────────────────
alter table public.invoices add column if not exists kind text not null default 'monthly';
alter table public.invoices drop constraint if exists invoices_kind_check;
alter table public.invoices add constraint invoices_kind_check check (kind in ('monthly', 'supplementary'));

drop index if exists public.invoices_one_per_contract_period;
create unique index invoices_one_per_contract_period on public.invoices (contract_id, period)
  where status <> 'void' and kind = 'monthly';
create unique index if not exists invoices_one_supplementary_draft on public.invoices (contract_id, period)
  where status = 'draft' and kind = 'supplementary';

-- ── §2 ──────────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.create_invoice_with_items(
  p_contract_id uuid, p_period date, p_items jsonb, p_notes text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_c public.rental_contracts;
  v_existing uuid;
  v_invoice uuid;
  v_sub bigint := 0;
  v_disc bigint := 0;
  v_item jsonb;
  v_amount bigint;
  v_type text;
  v_sort integer := 0;
begin
  select * into v_c from public.rental_contracts where id = p_contract_id;
  if not found or not private.has_owner_access(v_c.owner_id, array['OWNER', 'MANAGER']) then
    perform private.forbid();
  end if;
  if p_period is null or extract(day from p_period) <> 1
     or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'INVALID_INPUT' using errcode = 'P0001';
  end if;
  -- active, or terminated but the period is inside the (shortened) term: the final month is billable
  if not (
    v_c.status = 'active'
    or (v_c.status = 'terminated' and v_c.end_date >= p_period and v_c.start_date < (p_period + interval '1 month')::date)
  ) then
    raise exception 'CONTRACT_NOT_ACTIVE' using errcode = 'P0001';
  end if;

  select id into v_existing from public.invoices
   where contract_id = p_contract_id and period = p_period and status <> 'void' and kind = 'monthly';
  if v_existing is not null then
    return jsonb_build_object('invoice_id', v_existing, 'created', false);
  end if;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_type := v_item ->> 'item_type';
    v_amount := (v_item ->> 'amount')::bigint; -- non-integer amounts fail the cast
    if v_type = 'discount' then v_disc := v_disc + abs(v_amount); else v_sub := v_sub + v_amount; end if;
  end loop;

  begin
    insert into public.invoices (
      owner_id, contract_id, room_id, tenant_id, invoice_no, period, status,
      subtotal_amount, discount_amount, total_amount, paid_amount, payment_code, notes
    ) values (
      v_c.owner_id, v_c.id, v_c.room_id, v_c.primary_tenant_id, private.next_invoice_no(v_c.owner_id, p_period),
      p_period, 'draft', v_sub, v_disc, greatest(v_sub - v_disc, 0), 0, private.new_payment_code(), p_notes
    ) returning id into v_invoice;
  exception when unique_violation then
    select id into v_existing from public.invoices
     where contract_id = p_contract_id and period = p_period and status <> 'void' and kind = 'monthly';
    if v_existing is null then raise; end if;
    return jsonb_build_object('invoice_id', v_existing, 'created', false);
  end;

  for v_item in select * from jsonb_array_elements(p_items) loop
    insert into public.invoice_items (
      owner_id, invoice_id, item_type, description, quantity, unit_price_amount, amount,
      service_id, utility_reading_id, sort_order
    ) values (
      v_c.owner_id, v_invoice, v_item ->> 'item_type', v_item ->> 'description',
      coalesce((v_item ->> 'quantity')::numeric, 1), (v_item ->> 'unit_price_amount')::bigint,
      (v_item ->> 'amount')::bigint, nullif(v_item ->> 'service_id', '')::uuid,
      nullif(v_item ->> 'utility_reading_id', '')::uuid, v_sort
    );
    v_sort := v_sort + 1;
  end loop;

  return jsonb_build_object('invoice_id', v_invoice, 'created', true);
end;
$$;

-- ── §3 ──────────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.create_supplementary_invoice(p_contract_id uuid, p_period date, p_items jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_c public.rental_contracts;
  v_monthly text;
  v_invoice uuid;
  v_total bigint;
begin
  -- the row lock serialises two clicks, and a click against a void of the monthly invoice's contract
  select * into v_c from public.rental_contracts where id = p_contract_id for update;
  if not found or not private.has_owner_access(v_c.owner_id, array['OWNER', 'MANAGER']) then
    perform private.forbid();
  end if;
  if p_period is null or extract(day from p_period) <> 1 or p_items is null
     or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) not between 1 and 12 then
    raise exception 'INVALID_INPUT' using errcode = 'P0001';
  end if;
  if exists (
    select 1 from jsonb_to_recordset(p_items) as x(item_type text, description text, quantity numeric, unit_price_amount bigint, amount bigint)
     where x.item_type is null or x.item_type not in ('electricity', 'water', 'other')
        or coalesce(trim(x.description), '') = '' or char_length(trim(x.description)) > 255
        or x.amount is null or x.amount <= 0 or x.amount > 1000000000
        or coalesce(x.quantity, 1) <= 0 or coalesce(x.unit_price_amount, 0) < 0
  ) then
    raise exception 'INVALID_INPUT' using errcode = 'P0001';
  end if;

  select i.status into v_monthly from public.invoices i
   where i.contract_id = v_c.id and i.period = p_period and i.kind = 'monthly' and i.status <> 'void'
   for update;
  if v_monthly is null then
    raise exception 'MONTHLY_INVOICE_MISSING' using errcode = 'P0001';
  end if;
  if v_monthly = 'draft' then
    raise exception 'MONTHLY_INVOICE_DRAFT' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.invoices i where i.contract_id = v_c.id and i.period = p_period
              and i.kind = 'supplementary' and i.status = 'draft') then
    raise exception 'SUPPLEMENTARY_DRAFT_EXISTS' using errcode = 'P0001';
  end if;
  -- the same meter is charged at most once more per month: there is only one move-out value
  if exists (
    select 1 from public.invoices i join public.invoice_items ii on ii.invoice_id = i.id
     where i.contract_id = v_c.id and i.period = p_period and i.kind = 'supplementary' and i.status <> 'void'
       and ii.item_type in ('electricity', 'water')
       and ii.item_type in (select x.item_type from jsonb_to_recordset(p_items) as x(item_type text))
  ) then
    raise exception 'SUPPLEMENTARY_METER_BILLED' using errcode = 'P0001';
  end if;

  select sum(x.amount) into v_total from jsonb_to_recordset(p_items) as x(amount bigint);
  insert into public.invoices (
    owner_id, contract_id, room_id, tenant_id, invoice_no, period, kind, status,
    subtotal_amount, discount_amount, total_amount, paid_amount, payment_code
  ) values (
    v_c.owner_id, v_c.id, v_c.room_id, v_c.primary_tenant_id, private.next_invoice_no(v_c.owner_id, p_period),
    p_period, 'supplementary', 'draft', v_total, 0, v_total, 0, private.new_payment_code()
  ) returning id into v_invoice;

  insert into public.invoice_items (owner_id, invoice_id, item_type, description, quantity, unit_price_amount, amount, sort_order)
  select v_c.owner_id, v_invoice, e.value ->> 'item_type', trim(e.value ->> 'description'),
         coalesce((e.value ->> 'quantity')::numeric, 1),
         coalesce((e.value ->> 'unit_price_amount')::bigint, (e.value ->> 'amount')::bigint),
         (e.value ->> 'amount')::bigint, e.ordinality::integer - 1
    from jsonb_array_elements(p_items) with ordinality as e(value, ordinality);
  return v_invoice;
end;
$$;
revoke all on function public.create_supplementary_invoice(uuid, date, jsonb) from public, anon;
grant execute on function public.create_supplementary_invoice(uuid, date, jsonb) to authenticated, service_role;

-- ── §4 ──────────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.void_invoice(p_invoice_id uuid, p_reason text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_inv public.invoices;
begin
  select * into v_inv from public.invoices where id = p_invoice_id for update;
  if not found or not private.has_owner_access(v_inv.owner_id, array['OWNER', 'MANAGER']) then
    perform private.forbid();
  end if;
  if v_inv.status = 'void' then
    return p_invoice_id;
  end if;
  if v_inv.paid_amount > 0 then
    raise exception 'INVOICE_HAS_PAYMENTS' using errcode = 'P0001';
  end if;
  if v_inv.kind = 'monthly' and exists (
    select 1 from public.invoices i join public.invoice_items ii on ii.invoice_id = i.id
     where i.contract_id = v_inv.contract_id and i.period = v_inv.period and i.kind = 'supplementary' and i.status <> 'void'
       and ii.item_type in ('electricity', 'water')
  ) then
    raise exception 'SUPPLEMENTARY_EXISTS' using errcode = 'P0001';
  end if;
  if coalesce(trim(p_reason), '') = '' then
    raise exception 'INVALID_INPUT' using errcode = 'P0001';
  end if;
  update public.invoices
     set status = 'void', voided_at = now(), void_reason = trim(p_reason)
   where id = p_invoice_id;
  return p_invoice_id;
end;
$$;

-- ── §5 ──────────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.terminate_rental_contract(
  p_contract_id uuid,
  p_terminated_on date,
  p_reason text,
  p_final_readings jsonb default '[]'::jsonb,
  p_type text default null,
  p_ground text default null,
  p_notice_on date default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_c public.rental_contracts;
  v_type text := coalesce(p_type, 'mutual');
  v_ground text := nullif(trim(coalesce(p_ground, '')), '');
  v_end date;
  v_item jsonb;
  v_utype text;
  v_value numeric;
  v_base numeric;
  v_seen text[] := '{}';
  v_unpaid int;
begin
  select * into v_c from public.rental_contracts where id = p_contract_id for update;
  if not found or not private.has_owner_access(v_c.owner_id, array['OWNER', 'MANAGER']) then
    perform private.forbid();
  end if;
  if v_c.status <> 'active' then
    raise exception 'CONTRACT_NOT_ACTIVE' using errcode = 'P0001';
  end if;
  if coalesce(trim(p_reason), '') = '' or p_terminated_on is null
     or jsonb_typeof(coalesce(p_final_readings, '[]'::jsonb)) <> 'array'
     or v_type not in ('expired', 'mutual', 'tenant_unilateral', 'owner_unilateral') then
    raise exception 'INVALID_INPUT' using errcode = 'P0001';
  end if;

  -- ending frees the room and closes the contract at once, so it is recorded on the move-out day, not ahead of it
  if p_terminated_on > private.today_vn() then
    raise exception 'TERMINATION_IN_FUTURE' using errcode = 'P0001';
  end if;
  if v_type = 'expired' and p_terminated_on < v_c.end_date then
    raise exception 'CONTRACT_NOT_ENDED' using errcode = 'P0001';
  end if;
  if v_type in ('expired', 'mutual') and v_ground is not null then
    raise exception 'INVALID_GROUND' using errcode = 'P0001';
  end if;
  if v_type in ('tenant_unilateral', 'owner_unilateral') then
    if p_notice_on is null then
      raise exception 'NOTICE_REQUIRED' using errcode = 'P0001';
    end if;
    if p_notice_on > private.today_vn() or p_notice_on < v_c.start_date then
      raise exception 'INVALID_INPUT' using errcode = 'P0001';
    end if;
    -- Đ.172 k2 (landlord) / k3 (renter)
    if (v_type = 'owner_unilateral' and (v_ground is null or v_ground not in ('rent_arrears', 'wrong_use', 'alteration', 'sublet', 'disorder')))
       or (v_type = 'tenant_unilateral' and (v_ground is null or v_ground not in ('no_repair', 'rent_increase', 'third_party'))) then
      raise exception 'INVALID_GROUND' using errcode = 'P0001';
    end if;
    -- Đ.172 k4: notice at least notice_days before the end
    if p_terminated_on < p_notice_on + v_c.notice_days then
      raise exception 'NOTICE_TOO_SHORT' using errcode = 'P0001';
    end if;
    -- Đ.172 k2 b: rent unpaid for 3 months or more at the notice day (only invoices already past due)
    if v_ground = 'rent_arrears' then
      select count(distinct i.period) into v_unpaid from public.invoices i
       where i.contract_id = v_c.id and i.kind = 'monthly'
         and i.status in ('issued', 'partially_paid', 'overdue') and i.due_date < p_notice_on;
      if v_unpaid < 3 then
        raise exception 'ARREARS_NOT_MET' using errcode = 'P0001';
      end if;
    end if;
  end if;

  v_end := greatest(v_c.start_date + 1, least(v_c.end_date, p_terminated_on));

  update public.rental_contracts
     set status = 'terminated',
         terminated_at = now(),
         termination_reason = trim(p_reason),
         termination_type = v_type,
         termination_ground = v_ground,
         termination_notice_on = case when v_type in ('tenant_unilateral', 'owner_unilateral') then p_notice_on end,
         end_date = v_end
   where id = p_contract_id;

  update public.contract_tenants set left_at = v_end
   where contract_id = p_contract_id and left_at is null;

  -- an annex still waiting for the renter has nothing left to extend
  update public.contract_amendments set status = 'cancelled', responded_at = now(), responded_by = (select auth.uid())
   where contract_id = p_contract_id and status = 'proposed';

  -- meter values read on the move-out day (optional; at most one per utility)
  for v_item in select * from jsonb_array_elements(coalesce(p_final_readings, '[]'::jsonb)) loop
    v_utype := v_item ->> 'utility_type';
    begin
      v_value := (v_item ->> 'value')::numeric;
    exception when others then
      raise exception 'INVALID_INPUT' using errcode = 'P0001';
    end;
    if v_utype is null or v_utype not in ('electricity', 'water') or v_value is null or v_value < 0
       or v_utype = any (v_seen) then
      raise exception 'INVALID_INPUT' using errcode = 'P0001';
    end if;
    v_seen := v_seen || v_utype;

    select r.current_value into v_base from public.utility_readings r
     where r.room_id = v_c.room_id and r.utility_type = v_utype
       and r.period < date_trunc('month', v_end)::date
     order by r.period desc limit 1;
    if v_base is not null and v_value < v_base then
      raise exception 'READING_BELOW_PREVIOUS' using errcode = 'P0001';
    end if;

    insert into public.meter_handovers (owner_id, contract_id, room_id, utility_type, reading_value, read_on, recorded_by)
    values (v_c.owner_id, v_c.id, v_c.room_id, v_utype, round(v_value, 2), v_end, (select auth.uid()));
  end loop;

  if not exists (
    select 1 from public.rental_contracts
    where room_id = v_c.room_id and status = 'active' and id <> p_contract_id
  ) then
    perform set_config('smarthost.contract_op', 'on', true);
    update public.rooms set status = 'vacant' where id = v_c.room_id and status in ('occupied', 'reserved');
    perform set_config('smarthost.contract_op', 'off', true);
  end if;

  return p_contract_id;
end;
$$;
