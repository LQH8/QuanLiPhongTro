-- Homi — 20270105000100: starting meter values on the move-in report + moving a renter to another room
-- docs/DATABASE_DESIGN.md §meter_handovers, §rental_contracts · skills database-architect, payment-integration, multi-tenant-security
--
-- §1 meter_handovers.kind        'move_out' (as before) or 'move_in': the value a renter STARTS from. One per contract, meter and kind.
-- §2 move-in report              holds the starting values while it is a draft; both signatures write them to meter_handovers.
-- §3 terminate_rental_contract   the final value cannot be below the starting one.
-- §4 transfer_rental_contract    in one transaction: end the old contract the day before the move, open the new one for the
--                                same people, carry the deposit over. settle_deposit refuses the old contract from then on.
--
-- Rollback: drop function transfer_rental_contract; restore terminate_rental_contract from 20270104000100 and
--   complete_handover_report, settle_deposit, save_handover_report (4 arguments) from 20261227000100; drop functions
--   private.record_move_in_meters, private.check_move_in_meters; alter table rental_contracts drop column transferred_from;
--   alter table handover_reports drop column meter_values; delete the 'move_in' rows of meter_handovers, drop its kind column
--   and restore unique (contract_id, utility_type).

-- ── §1 ──────────────────────────────────────────────────────────────────────────────────────────────────
alter table public.meter_handovers add column if not exists kind text not null default 'move_out';
alter table public.meter_handovers drop constraint if exists meter_handovers_kind_check;
alter table public.meter_handovers add constraint meter_handovers_kind_check check (kind in ('move_in', 'move_out'));
alter table public.meter_handovers drop constraint if exists meter_handovers_contract_id_utility_type_key;
create unique index if not exists meter_handovers_one_per_kind on public.meter_handovers (contract_id, utility_type, kind);

-- ── §2 ──────────────────────────────────────────────────────────────────────────────────────────────────
-- [{"utility_type": "electricity", "value": 120}, …]
alter table public.handover_reports add column if not exists meter_values jsonb not null default '[]'::jsonb;
alter table public.handover_reports drop constraint if exists handover_reports_meter_values_check;
alter table public.handover_reports add constraint handover_reports_meter_values_check check (jsonb_typeof(meter_values) = 'array');

-- refuses malformed values and a value below what the meter already showed before this contract
create or replace function private.check_move_in_meters(p_c public.rental_contracts, p_meters jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item jsonb;
  v_type text;
  v_value numeric;
  v_last_period date;
  v_last numeric;
  v_reset boolean;
  v_out numeric;
  v_seen text[] := '{}';
begin
  if jsonb_typeof(p_meters) <> 'array' then
    raise exception 'INVALID_INPUT' using errcode = 'P0001';
  end if;
  for v_item in select * from jsonb_array_elements(p_meters) loop
    v_type := v_item ->> 'utility_type';
    begin
      v_value := (v_item ->> 'value')::numeric;
    exception when others then
      raise exception 'INVALID_INPUT' using errcode = 'P0001';
    end;
    if v_type is null or v_type not in ('electricity', 'water') or v_value is null or v_value < 0 or v_value > 9999999999
       or v_type = any (v_seen) then
      raise exception 'INVALID_INPUT' using errcode = 'P0001';
    end if;
    v_seen := v_seen || v_type;
    -- the last month's reading, or the move-out value taken after it (one from before a meter swap means nothing)
    select r.period, r.current_value, r.meter_reset into v_last_period, v_last, v_reset
      from public.utility_readings r
     where r.room_id = p_c.room_id and r.utility_type = v_type and r.period < date_trunc('month', p_c.start_date)::date
     order by r.period desc limit 1;
    select h.reading_value into v_out
      from public.meter_handovers h
     where h.room_id = p_c.room_id and h.utility_type = v_type and h.kind = 'move_out' and h.contract_id <> p_c.id
       and h.read_on <= p_c.start_date
       and (v_last_period is null or (h.read_on >= v_last_period and not v_reset))
     order by h.read_on desc, h.created_at desc limit 1;
    if v_value < greatest(v_last, v_out) then
      raise exception 'MOVE_IN_READING_LOW' using errcode = 'P0001';
    end if;
  end loop;
end;
$$;

create or replace function private.record_move_in_meters(p_c public.rental_contracts, p_meters jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.check_move_in_meters(p_c, coalesce(p_meters, '[]'::jsonb));
  insert into public.meter_handovers (owner_id, contract_id, room_id, utility_type, kind, reading_value, read_on, recorded_by)
  select p_c.owner_id, p_c.id, p_c.room_id, x ->> 'utility_type', 'move_in', round((x ->> 'value')::numeric, 2), p_c.start_date, (select auth.uid())
    from jsonb_array_elements(coalesce(p_meters, '[]'::jsonb)) x
  on conflict (contract_id, utility_type, kind) do update
     set reading_value = excluded.reading_value, recorded_by = excluded.recorded_by;
end;
$$;
revoke all on function private.check_move_in_meters(public.rental_contracts, jsonb) from public, anon, authenticated;
revoke all on function private.record_move_in_meters(public.rental_contracts, jsonb) from public, anon, authenticated;

-- copied from 20261227000100; the changes are marked "§2". Calls with the old four named arguments keep working.
drop function if exists public.save_handover_report(uuid, text, jsonb, text);
create or replace function public.save_handover_report(
  p_contract_id uuid, p_kind text, p_items jsonb, p_note text default null, p_meters jsonb default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_c public.rental_contracts;
  v_report public.handover_reports;
  v_item jsonb;
  v_sort integer := 0;
  v_qty integer;
  v_damaged integer;
  v_unit bigint;
  v_charge bigint;
  v_asset uuid;
  v_paths text[];
  v_path text;
begin
  select * into v_c from public.rental_contracts where id = p_contract_id for update;
  if not found or not private.has_owner_access(v_c.owner_id, array['OWNER', 'MANAGER']) then
    perform private.forbid();
  end if;
  if p_kind not in ('move_in', 'move_out')
     or jsonb_typeof(coalesce(p_items, 'null'::jsonb)) <> 'array' or jsonb_array_length(p_items) > 200
     or char_length(coalesce(p_note, '')) > 2000 then
    raise exception 'INVALID_INPUT' using errcode = 'P0001';
  end if;
  if p_kind = 'move_in' and v_c.status <> 'active' then
    raise exception 'CONTRACT_NOT_ACTIVE' using errcode = 'P0001';
  end if;
  if p_kind = 'move_out' and v_c.status <> 'terminated' then
    raise exception 'CONTRACT_NOT_TERMINATED' using errcode = 'P0001';
  end if;

  -- §2: starting meter values belong to the move-in report only; null = keep what the draft has
  if p_meters is not null then
    if p_kind <> 'move_in' then
      raise exception 'INVALID_INPUT' using errcode = 'P0001';
    end if;
    perform private.check_move_in_meters(v_c, p_meters);
  end if;

  select * into v_report from public.handover_reports
   where contract_id = p_contract_id and kind = p_kind for update;
  if found then
    if v_report.status = 'completed' then
      raise exception 'HANDOVER_LOCKED' using errcode = 'P0001';
    end if;
    update public.handover_reports set note = nullif(trim(coalesce(p_note, '')), ''), meter_values = coalesce(p_meters, meter_values) where id = v_report.id;
    delete from public.handover_items where report_id = v_report.id;
  else
    insert into public.handover_reports (owner_id, contract_id, room_id, kind, note, meter_values, created_by)
    values (v_c.owner_id, v_c.id, v_c.room_id, p_kind, nullif(trim(coalesce(p_note, '')), ''), coalesce(p_meters, '[]'::jsonb), (select auth.uid()))
    returning * into v_report;
  end if;

  for v_item in select * from jsonb_array_elements(p_items) loop
    begin
      v_qty := coalesce((v_item ->> 'quantity')::integer, 1);
      v_damaged := coalesce((v_item ->> 'damaged_quantity')::integer, 0);
      v_unit := coalesce((v_item ->> 'unit_compensation_amount')::bigint, 0);
      v_charge := coalesce((v_item ->> 'charge_amount')::bigint, 0);
      v_asset := nullif(v_item ->> 'asset_id', '')::uuid;
      v_paths := coalesce(array(select jsonb_array_elements_text(coalesce(v_item -> 'photo_paths', '[]'::jsonb))), '{}');
    exception when others then
      raise exception 'INVALID_INPUT' using errcode = 'P0001';
    end;
    if v_asset is not null and not exists (
      select 1 from public.room_assets a where a.id = v_asset and a.owner_id = v_c.owner_id and a.room_id = v_c.room_id
    ) then
      raise exception 'INVALID_INPUT' using errcode = 'P0001';
    end if;
    if cardinality(v_paths) > 3 then
      raise exception 'INVALID_INPUT' using errcode = 'P0001';
    end if;
    foreach v_path in array v_paths loop
      if not private.valid_handover_path(v_c.owner_id, v_report.id, v_path) then
        raise exception 'INVALID_INPUT' using errcode = 'P0001';
      end if;
    end loop;
    -- column checks reject the rest (name length, quantity range, damaged ≤ quantity, amounts, condition)
    insert into public.handover_items (
      owner_id, report_id, asset_id, name, quantity, condition, unit_compensation_amount,
      damaged_quantity, charge_amount, note, photo_paths, sort_order
    ) values (
      v_c.owner_id, v_report.id, v_asset, trim(coalesce(v_item ->> 'name', '')), v_qty,
      coalesce(v_item ->> 'condition', 'good'), v_unit, v_damaged,
      case when p_kind = 'move_in' then 0 else v_charge end,
      nullif(trim(coalesce(v_item ->> 'note', '')), ''), v_paths, v_sort
    );
    v_sort := v_sort + 1;
  end loop;

  return v_report.id;
end;
$$;

revoke all on function public.save_handover_report(uuid, text, jsonb, text, jsonb) from public, anon;
grant execute on function public.save_handover_report(uuid, text, jsonb, text, jsonb) to authenticated, service_role;

create or replace function public.complete_handover_report(
  p_report_id uuid, p_tenant_signed_name text, p_tenant_signature_path text, p_owner_signature_path text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_r public.handover_reports;
  v_user uuid;
  v_room text;
  v_c public.rental_contracts;
begin
  select * into v_r from public.handover_reports where id = p_report_id for update;
  if not found or not private.has_owner_access(v_r.owner_id, array['OWNER', 'MANAGER']) then
    perform private.forbid();
  end if;
  if v_r.status = 'completed' then
    raise exception 'HANDOVER_LOCKED' using errcode = 'P0001';
  end if;
  if char_length(trim(coalesce(p_tenant_signed_name, ''))) not between 2 and 120
     or not private.valid_handover_path(v_r.owner_id, v_r.id, p_tenant_signature_path, true)
     or not private.valid_handover_path(v_r.owner_id, v_r.id, p_owner_signature_path, true)
     or p_tenant_signature_path = p_owner_signature_path then
    raise exception 'INVALID_INPUT' using errcode = 'P0001';
  end if;

  update public.handover_reports
     set status = 'completed',
         tenant_signed_name = trim(p_tenant_signed_name),
         tenant_signature_path = p_tenant_signature_path,
         owner_signature_path = p_owner_signature_path,
         completed_by = (select auth.uid()),
         completed_at = now()
   where id = v_r.id;

  -- §2: signed by both sides → the renter's meters start here
  if v_r.kind = 'move_in' then
    select * into v_c from public.rental_contracts where id = v_r.contract_id;
    perform private.record_move_in_meters(v_c, v_r.meter_values);
  end if;

  -- the room's equipment list follows what was found on move-out
  if v_r.kind = 'move_out' then
    update public.room_assets a
       set condition = i.condition
      from public.handover_items i
     where i.report_id = v_r.id and i.asset_id = a.id and a.room_id = v_r.room_id and a.condition <> i.condition;
  end if;

  select t.user_id into v_user
    from public.rental_contracts c join public.tenants t on t.id = c.primary_tenant_id
   where c.id = v_r.contract_id;
  select code into v_room from public.rooms where id = v_r.room_id;
  perform private.notify(v_r.owner_id, v_user, 'handover_completed',
    case when v_r.kind = 'move_in' then 'Biên bản nhận phòng' else 'Biên bản trả phòng' end,
    'Biên bản bàn giao phòng ' || coalesce(v_room, '') || ' đã được ký. Bạn xem lại trong mục Hợp đồng.',
    jsonb_build_object('reportId', v_r.id, 'contractId', v_r.contract_id));
  return v_r.id;
end;
$$;

-- ── §3 copied from 20270104000100; the change is marked "§3" ─────────────────────────────────────────────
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

    -- §3: nor below the value this renter started from
    if exists (select 1 from public.meter_handovers h
                where h.contract_id = v_c.id and h.utility_type = v_utype and h.kind = 'move_in' and h.reading_value > v_value) then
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

-- ── §4 ──────────────────────────────────────────────────────────────────────────────────────────────────
alter table public.rental_contracts add column if not exists transferred_from uuid;
alter table public.rental_contracts drop constraint if exists rental_contracts_transferred_from_fkey;
alter table public.rental_contracts add constraint rental_contracts_transferred_from_fkey
  foreign key (owner_id, transferred_from) references public.rental_contracts (owner_id, id) on delete restrict;
create unique index if not exists rental_contracts_transferred_from_key on public.rental_contracts (transferred_from)
  where transferred_from is not null;

-- p_moved_on = first day in the new room; the old contract ends the day before, so no day is charged in both rooms.
create or replace function public.transfer_rental_contract(
  p_contract_id uuid,
  p_new_room_id uuid,
  p_moved_on date,
  p_end_date date,
  p_rent_amount bigint,
  p_deposit_amount bigint,
  p_final_readings jsonb default '[]'::jsonb,
  p_start_readings jsonb default '[]'::jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_c public.rental_contracts;
  v_n public.rental_contracts;
  v_room public.rooms;
  v_others uuid[];
  v_new uuid;
  v_user uuid;
begin
  select * into v_c from public.rental_contracts where id = p_contract_id for update;
  if not found or not private.has_owner_access(v_c.owner_id, array['OWNER', 'MANAGER']) then
    perform private.forbid();
  end if;
  -- a manager may work for two landlords: the room must belong to the landlord of this contract
  select * into v_room from public.rooms where id = p_new_room_id and owner_id = v_c.owner_id for update;
  if not found then
    perform private.forbid();
  end if;
  if v_c.status <> 'active' then
    raise exception 'CONTRACT_NOT_ACTIVE' using errcode = 'P0001';
  end if;
  if v_room.id = v_c.room_id or p_rent_amount is null or p_deposit_amount is null then
    raise exception 'INVALID_INPUT' using errcode = 'P0001';
  end if;
  -- the old contract keeps at least two days (end_date > start_date); a lapsed one is renewed first
  if p_moved_on is null or p_moved_on > private.today_vn() or p_moved_on < v_c.start_date + 2 or p_moved_on > v_c.end_date
     or p_end_date is null or p_end_date <= p_moved_on then
    raise exception 'TRANSFER_DATE_INVALID' using errcode = 'P0001';
  end if;
  if p_deposit_amount < v_c.deposit_amount then
    raise exception 'DEPOSIT_BELOW_CARRIED' using errcode = 'P0001';
  end if;

  select coalesce(array_agg(ct.tenant_id), '{}') into v_others
    from public.contract_tenants ct where ct.contract_id = v_c.id and ct.left_at is null and not ct.is_primary;

  perform public.terminate_rental_contract(v_c.id, p_moved_on - 1, 'Chuyển sang phòng ' || v_room.code, p_final_readings, 'mutual');
  v_new := public.create_rental_contract(
    v_room.id, v_c.primary_tenant_id, v_others, p_moved_on, p_end_date, p_rent_amount, p_deposit_amount,
    v_c.billing_day, v_c.payment_due_days, v_c.terms, v_c.deposit_refund_days, v_c.notice_days, v_c.payment_method
  );
  update public.rental_contracts set transferred_from = v_c.id where id = v_new returning * into v_n;
  perform private.record_move_in_meters(v_n, p_start_readings);

  select t.user_id into v_user from public.tenants t where t.id = v_c.primary_tenant_id;
  perform private.notify(v_c.owner_id, v_user, 'contract_transferred', 'Bạn được chuyển sang phòng ' || v_room.code,
    'Từ ngày ' || to_char(p_moved_on, 'DD/MM/YYYY') || ' theo hợp đồng ' || v_n.contract_no || '. Tiền cọc được chuyển theo.',
    jsonb_build_object('contractId', v_new));
  return v_new;
end;
$$;
revoke all on function public.transfer_rental_contract(uuid, uuid, date, date, bigint, bigint, jsonb, jsonb) from public, anon;
grant execute on function public.transfer_rental_contract(uuid, uuid, date, date, bigint, bigint, jsonb, jsonb) to authenticated, service_role;

-- copied from 20261227000100; the change is marked "§4"
create or replace function public.settle_deposit(p_contract_id uuid, p_refund_method text default null, p_note text default null)
returns public.deposit_settlements
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_c public.rental_contracts;
  v_s public.deposit_settlements;
  v_report uuid;
  v_inv record;
  v_pay public.payments;
  v_avail bigint;
  v_take bigint;
  v_offset bigint := 0;
  v_damage bigint;
  v_covered bigint;
  v_user uuid;
begin
  select * into v_c from public.rental_contracts where id = p_contract_id for update;
  if not found or not private.has_owner_access(v_c.owner_id, array['OWNER', 'MANAGER']) then
    perform private.forbid();
  end if;

  -- idempotent: a second call (double click, retry) returns the first settlement and moves no money
  select * into v_s from public.deposit_settlements where contract_id = p_contract_id;
  if found then return v_s; end if;

  -- §4: the deposit went with the renter to the new room; it is settled when that contract ends
  if exists (select 1 from public.rental_contracts n where n.transferred_from = p_contract_id) then
    raise exception 'DEPOSIT_TRANSFERRED' using errcode = 'P0001';
  end if;
  if v_c.status <> 'terminated' then
    raise exception 'CONTRACT_NOT_TERMINATED' using errcode = 'P0001';
  end if;
  if (p_refund_method is not null and p_refund_method not in ('cash', 'bank_transfer'))
     or char_length(coalesce(p_note, '')) > 1000 then
    raise exception 'INVALID_INPUT' using errcode = 'P0001';
  end if;
  select id into v_report from public.handover_reports
   where contract_id = p_contract_id and kind = 'move_out' and status = 'completed';
  if v_report is null then
    raise exception 'HANDOVER_REQUIRED' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.invoices where contract_id = p_contract_id and status = 'draft') then
    raise exception 'DRAFT_INVOICE_PENDING' using errcode = 'P0001';
  end if;

  v_avail := v_c.deposit_amount;
  for v_inv in
    select id, total_amount - paid_amount as remaining
      from public.invoices
     where contract_id = p_contract_id and status in ('issued', 'partially_paid', 'overdue')
       and total_amount > paid_amount
     order by due_date nulls last, period, created_at
     for update
  loop
    exit when v_avail <= 0;
    v_take := least(v_avail, v_inv.remaining);
    v_pay := private.apply_payment_core(
      v_inv.id, v_take, 'deposit', now(), null,
      'deposit:' || p_contract_id::text || ':' || v_inv.id::text,
      'Trừ tiền cọc khi trả phòng', v_c.contract_no
    );
    -- count what was actually applied: a payment found under this key that is not this deposit offset
    -- (or nothing applied) means the books changed underneath us — stop rather than settle on a guess
    if v_pay is null or v_pay.invoice_id <> v_inv.id or v_pay.method <> 'deposit' or v_pay.amount > v_avail then
      raise exception 'INVALID_STATE' using errcode = 'P0001';
    end if;
    v_offset := v_offset + v_pay.amount;
    v_avail := v_avail - v_pay.amount;
  end loop;

  select coalesce(sum(charge_amount), 0) into v_damage from public.handover_items where report_id = v_report;
  v_covered := least(v_avail, v_damage);

  if v_avail - v_covered > 0 and p_refund_method is null then
    raise exception 'INVALID_INPUT' using errcode = 'P0001';
  end if;

  insert into public.deposit_settlements (
    owner_id, contract_id, room_id, move_out_report_id, deposit_amount, debt_offset_amount, damage_amount,
    damage_covered_amount, refund_amount, damage_unpaid_amount, refund_method, note, settled_by
  ) values (
    v_c.owner_id, v_c.id, v_c.room_id, v_report, v_c.deposit_amount, v_offset, v_damage,
    v_covered, v_avail - v_covered, v_damage - v_covered,
    case when v_avail - v_covered > 0 then p_refund_method end,
    nullif(trim(coalesce(p_note, '')), ''), (select auth.uid())
  ) returning * into v_s;

  select t.user_id into v_user from public.tenants t where t.id = v_c.primary_tenant_id;
  perform private.notify(v_c.owner_id, v_user, 'deposit_settled', 'Đã quyết toán tiền cọc',
    'Hợp đồng ' || v_c.contract_no || ': hoàn lại ' || to_char(v_s.refund_amount, 'FM999G999G999G999') || ' đ'
      || case when v_s.damage_unpaid_amount > 0
           then ', còn nợ đền bù ' || to_char(v_s.damage_unpaid_amount, 'FM999G999G999G999') || ' đ' else '' end || '.',
    jsonb_build_object('contractId', v_c.id, 'settlementId', v_s.id));
  return v_s;
end;
$$;
