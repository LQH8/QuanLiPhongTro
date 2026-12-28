-- Homi — 20261226000100: move-out settlement readings, co-tenant changes, one bank transfer = one credit
-- docs/DATABASE_DESIGN.md §meter_handovers · audit 25/12 batch 2 · skills billing / payment-integration
--
-- §1 meter_handovers + terminate_rental_contract(…, p_final_readings)
--    WHY: a room handed over mid-month had ONE reading per (room, type, period). Both the leaving contract and the new
--    one were billed for the whole reading (and the full fixed services). The meter value read on the move-out day is
--    stored per contract, so the app bills the leaving renter "start → move-out value" and the next renter
--    "move-out value → month-end reading". Rows are written only by terminate_rental_contract (no client writes).
--    Rollback: drop table public.meter_handovers; restore terminate_rental_contract(uuid, date, text) from 20261207000800.
--
-- §2 add_contract_tenant / end_contract_tenant
--    WHY: co-tenants could only be set when the contract was created; nobody could record a roommate moving in or out,
--    so per-person services and the renter portal drifted from reality. Primary tenant changes stay a new contract.
--    Rollback: drop both functions.
--
-- §3 apply_payment_core locks the bank event and applies only its unapplied amount
--    WHY: idempotency was per (event, invoice). A SePay retry racing a manual match could credit ONE transfer to two
--    invoices. Lock order event → invoice matches match_webhook_event, so the two paths serialize without deadlock.
--    Rollback: restore private.apply_payment_core from 20261216000100.

-- ── §1 move-out meter readings ──────────────────────────────────────────────────────────────────────────
create table if not exists public.meter_handovers (
  id             uuid primary key default gen_random_uuid(),
  owner_id       uuid not null,
  contract_id    uuid not null,
  room_id        uuid not null,
  utility_type   text not null check (utility_type in ('electricity', 'water')),
  reading_value  numeric(12, 2) not null check (reading_value >= 0),
  read_on        date not null,
  recorded_by    uuid references public.profiles (id) on delete set null,
  created_at     timestamptz not null default now(),
  unique (owner_id, id),
  unique (contract_id, utility_type),
  foreign key (owner_id, contract_id) references public.rental_contracts (owner_id, id) on delete restrict,
  foreign key (owner_id, room_id) references public.rooms (owner_id, id) on delete restrict
);
create index if not exists meter_handovers_owner_read_idx on public.meter_handovers (owner_id, read_on);
create index if not exists meter_handovers_room_idx on public.meter_handovers (room_id, utility_type, read_on);

alter table public.meter_handovers enable row level security;
drop policy if exists meter_handovers_select on public.meter_handovers;
create policy meter_handovers_select on public.meter_handovers for select to authenticated
  using (private.can_access_room(owner_id, room_id));
revoke insert, update, delete, truncate on public.meter_handovers from public, anon, authenticated;
grant select on public.meter_handovers to authenticated;
grant all on public.meter_handovers to service_role;

drop trigger if exists audit on public.meter_handovers;
create trigger audit after insert or update or delete on public.meter_handovers
  for each row execute function private.audit_row();

drop function if exists public.terminate_rental_contract(uuid, date, text);
create or replace function public.terminate_rental_contract(
  p_contract_id uuid, p_terminated_on date, p_reason text, p_final_readings jsonb default '[]'::jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_c public.rental_contracts;
  v_end date;
  v_item jsonb;
  v_type text;
  v_value numeric;
  v_base numeric;
  v_seen text[] := '{}';
begin
  select * into v_c from public.rental_contracts where id = p_contract_id for update;
  if not found or not private.has_owner_access(v_c.owner_id, array['OWNER', 'MANAGER']) then
    perform private.forbid();
  end if;
  if v_c.status <> 'active' then
    raise exception 'CONTRACT_NOT_ACTIVE' using errcode = 'P0001';
  end if;
  if coalesce(trim(p_reason), '') = '' or p_terminated_on is null
     or jsonb_typeof(coalesce(p_final_readings, '[]'::jsonb)) <> 'array' then
    raise exception 'INVALID_INPUT' using errcode = 'P0001';
  end if;

  v_end := greatest(v_c.start_date + 1, least(v_c.end_date, p_terminated_on));

  update public.rental_contracts
     set status = 'terminated',
         terminated_at = now(),
         termination_reason = trim(p_reason),
         end_date = v_end
   where id = p_contract_id;

  update public.contract_tenants set left_at = v_end
   where contract_id = p_contract_id and left_at is null;

  -- meter values read on the move-out day (optional; at most one per utility)
  for v_item in select * from jsonb_array_elements(coalesce(p_final_readings, '[]'::jsonb)) loop
    v_type := v_item ->> 'utility_type';
    begin
      v_value := (v_item ->> 'value')::numeric;
    exception when others then
      raise exception 'INVALID_INPUT' using errcode = 'P0001';
    end;
    if v_type is null or v_type not in ('electricity', 'water') or v_value is null or v_value < 0
       or v_type = any (v_seen) then
      raise exception 'INVALID_INPUT' using errcode = 'P0001';
    end if;
    v_seen := v_seen || v_type;

    -- never below the last value already billed for an earlier month
    select r.current_value into v_base from public.utility_readings r
     where r.room_id = v_c.room_id and r.utility_type = v_type
       and r.period < date_trunc('month', v_end)::date
     order by r.period desc limit 1;
    if v_base is not null and v_value < v_base then
      raise exception 'READING_BELOW_PREVIOUS' using errcode = 'P0001';
    end if;

    insert into public.meter_handovers (owner_id, contract_id, room_id, utility_type, reading_value, read_on, recorded_by)
    values (v_c.owner_id, v_c.id, v_c.room_id, v_type, round(v_value, 2), v_end, (select auth.uid()));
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

revoke all on function public.terminate_rental_contract(uuid, date, text, jsonb) from public, anon;
grant execute on function public.terminate_rental_contract(uuid, date, text, jsonb) to authenticated, service_role;

-- ── §2 co-tenants moving in / out ───────────────────────────────────────────────────────────────────────
create or replace function public.add_contract_tenant(p_contract_id uuid, p_tenant_id uuid, p_joined_on date)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_c public.rental_contracts;
  v_rows integer;
begin
  select * into v_c from public.rental_contracts where id = p_contract_id for update;
  if not found or not private.has_owner_access(v_c.owner_id, array['OWNER', 'MANAGER']) then
    perform private.forbid();
  end if;
  if v_c.status <> 'active' then
    raise exception 'CONTRACT_NOT_ACTIVE' using errcode = 'P0001';
  end if;
  if p_joined_on is null or p_joined_on < v_c.start_date or p_joined_on > v_c.end_date then
    raise exception 'INVALID_INPUT' using errcode = 'P0001';
  end if;
  -- another owner's tenant looks exactly like a missing one
  perform 1 from public.tenants t where t.id = p_tenant_id and t.owner_id = v_c.owner_id;
  if not found then
    perform private.forbid();
  end if;
  -- one home at a time: still listed on another active contract
  if exists (
    select 1 from public.contract_tenants ct
      join public.rental_contracts c on c.id = ct.contract_id
     where ct.tenant_id = p_tenant_id and ct.left_at is null and c.status = 'active' and c.id <> v_c.id
  ) then
    raise exception 'TENANT_HAS_ACTIVE_CONTRACT' using errcode = 'P0001';
  end if;

  insert into public.contract_tenants (owner_id, contract_id, tenant_id, is_primary, joined_at)
  values (v_c.owner_id, v_c.id, p_tenant_id, false, p_joined_on)
  on conflict (contract_id, tenant_id) do update
     set joined_at = excluded.joined_at, left_at = null
   where public.contract_tenants.left_at is not null;
  get diagnostics v_rows = row_count;
  if v_rows = 0 then
    raise exception 'TENANT_ALREADY_ON_CONTRACT' using errcode = 'P0001';
  end if;

  insert into public.audit_logs (owner_id, actor_id, action, entity_type, entity_id, before, after)
  values (v_c.owner_id, (select auth.uid()), 'contract_tenants.add', 'rental_contracts', v_c.id::text, null,
          jsonb_build_object('tenant_id', p_tenant_id, 'joined_at', p_joined_on));
  return v_c.id;
end;
$$;

create or replace function public.end_contract_tenant(p_contract_id uuid, p_tenant_id uuid, p_left_on date)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_c public.rental_contracts;
  v_link public.contract_tenants;
begin
  select * into v_c from public.rental_contracts where id = p_contract_id for update;
  if not found or not private.has_owner_access(v_c.owner_id, array['OWNER', 'MANAGER']) then
    perform private.forbid();
  end if;
  if v_c.status <> 'active' then
    raise exception 'CONTRACT_NOT_ACTIVE' using errcode = 'P0001';
  end if;
  select * into v_link from public.contract_tenants
   where contract_id = v_c.id and tenant_id = p_tenant_id and left_at is null
   for update;
  if not found then
    raise exception 'TENANT_NOT_ON_CONTRACT' using errcode = 'P0001';
  end if;
  if v_link.is_primary then
    -- the contract holder leaving = terminating the contract (settlement, deposit, room status)
    raise exception 'PRIMARY_TENANT_LOCKED' using errcode = 'P0001';
  end if;
  if p_left_on is null or p_left_on < v_link.joined_at or p_left_on > private.today_vn() then
    raise exception 'INVALID_INPUT' using errcode = 'P0001';
  end if;

  update public.contract_tenants set left_at = p_left_on
   where contract_id = v_c.id and tenant_id = p_tenant_id;

  insert into public.audit_logs (owner_id, actor_id, action, entity_type, entity_id, before, after)
  values (v_c.owner_id, (select auth.uid()), 'contract_tenants.end', 'rental_contracts', v_c.id::text,
          jsonb_build_object('tenant_id', p_tenant_id, 'joined_at', v_link.joined_at),
          jsonb_build_object('tenant_id', p_tenant_id, 'left_at', p_left_on));
  return v_c.id;
end;
$$;

revoke all on function public.add_contract_tenant(uuid, uuid, date) from public, anon;
revoke all on function public.end_contract_tenant(uuid, uuid, date) from public, anon;
grant execute on function public.add_contract_tenant(uuid, uuid, date) to authenticated, service_role;
grant execute on function public.end_contract_tenant(uuid, uuid, date) to authenticated, service_role;

-- ── §3 one bank transfer is credited at most once in total ──────────────────────────────────────────────
-- Copied from 20261216000100; changes are marked "§3".
create or replace function private.apply_payment_core(
  p_invoice_id uuid,
  p_amount bigint,
  p_method text,
  p_paid_at timestamptz,
  p_webhook_event_id uuid,
  p_idempotency_key text,
  p_notes text,
  p_reference text
)
returns public.payments
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_inv public.invoices;
  v_payment public.payments;
  v_remaining bigint;
  v_apply bigint;
  v_new_paid bigint;
  v_user uuid;
  v_ev public.payment_webhook_events;
  v_amount bigint := p_amount;
  v_unapplied bigint;
begin
  if p_amount is null or p_amount <= 0 then
    raise exception 'INVALID_AMOUNT' using errcode = 'P0001';
  end if;

  -- §3: the bank event first (same order as match_webhook_event), so a webhook retry and a manual match serialize
  if p_webhook_event_id is not null then
    select * into v_ev from public.payment_webhook_events where id = p_webhook_event_id for update;
    if not found then
      raise exception 'INVALID_INPUT' using errcode = 'P0001';
    end if;
  end if;

  select * into v_inv from public.invoices where id = p_invoice_id for update;
  if not found then
    raise exception 'INVOICE_NOT_FOUND' using errcode = 'P0001';
  end if;

  -- idempotency: same client request key
  if p_idempotency_key is not null then
    select * into v_payment from public.payments
     where owner_id = v_inv.owner_id and idempotency_key = p_idempotency_key;
    if found then return v_payment; end if;
  end if;
  -- idempotency: same bank event already applied to this invoice
  if p_webhook_event_id is not null then
    select * into v_payment from public.payments
     where webhook_event_id = p_webhook_event_id and invoice_id = v_inv.id and status = 'confirmed';
    if found then return v_payment; end if;

    -- §3: a dismissed transfer, or one already fully credited elsewhere, moves no more money
    if v_ev.match_status = 'ignored' then
      return null;
    end if;
    v_unapplied := private.webhook_event_unapplied(v_ev.id, v_ev.amount);
    if v_unapplied <= 0 then
      select * into v_payment from public.payments
       where webhook_event_id = p_webhook_event_id and status = 'confirmed'
       order by created_at limit 1;
      return v_payment;
    end if;
    v_amount := least(p_amount, v_unapplied);
  end if;

  v_remaining := v_inv.total_amount - v_inv.paid_amount;

  if v_inv.status in ('void', 'draft') or v_remaining <= 0 then
    if p_webhook_event_id is not null then
      -- do NOT raise: keep the flag on the event for manual handling
      update public.payment_webhook_events
         set match_status = case when v_inv.status in ('void', 'draft') then 'manual' else 'overpaid' end,
             matched_invoice_id = v_inv.id,
             processed_at = now()
       where id = p_webhook_event_id;
      return null;
    end if;
    raise exception 'INVOICE_NOT_PAYABLE' using errcode = 'P0001';
  end if;

  v_apply := least(v_amount, v_remaining);
  v_new_paid := v_inv.paid_amount + v_apply;

  insert into public.payments (
    owner_id, invoice_id, amount, method, status, paid_at, webhook_event_id,
    reference, idempotency_key, recorded_by, notes
  ) values (
    v_inv.owner_id, v_inv.id, v_apply, p_method, 'confirmed', coalesce(p_paid_at, now()), p_webhook_event_id,
    p_reference, p_idempotency_key, (select auth.uid()), p_notes
  ) returning * into v_payment;

  update public.invoices
     set paid_amount = v_new_paid,
         status = case
           when v_new_paid >= total_amount then 'paid'
           when status = 'overdue' then 'overdue'   -- partial payment on an overdue invoice stays overdue
           else 'partially_paid'
         end
   where id = v_inv.id;

  if p_webhook_event_id is not null then
    update public.payment_webhook_events
       set match_status = case
             when v_amount > v_remaining then 'overpaid'
             when v_amount < v_remaining then 'partial'
             else 'matched' end,
           matched_invoice_id = v_inv.id,
           processed_at = now()
     where id = p_webhook_event_id;
  end if;

  select t.user_id into v_user from public.tenants t where t.id = v_inv.tenant_id;
  perform private.notify(v_inv.owner_id, v_user, 'payment_received', 'Đã nhận thanh toán',
    'Đã ghi nhận ' || to_char(v_apply, 'FM999G999G999G999') || ' đ cho hóa đơn ' || v_inv.invoice_no || '.',
    jsonb_build_object('invoiceId', v_inv.id, 'paymentId', v_payment.id));

  return v_payment;
end;
$$;

revoke all on function private.apply_payment_core(uuid, bigint, text, timestamptz, uuid, text, text, text)
  from public, anon, authenticated, service_role;
