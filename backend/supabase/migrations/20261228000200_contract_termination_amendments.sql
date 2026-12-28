-- ════════════════════════════════════════════════════════════════════════════
-- C2 of the contract-legal batch (docs/superpowers/specs/2026-12-25-contract-legal-compliance-design.md, D5–D6)
--
--  • Termination is typed (Luật Nhà ở 2023 Đ.171–172, BLDS Đ.428): expired / mutual / tenant_unilateral /
--    owner_unilateral. A unilateral end needs a ground from Đ.172 k2 (landlord) or k3 (renter) and the notice period
--    of the contract (notice_days, default 30 — Đ.172 k4). rent_arrears needs 3 unpaid months at the notice day.
--  • Renewal / rent change = an annex (contract_amendments) the primary renter accepts in the portal, or the owner
--    confirms a signed paper annex (Đ.170, BLDS Đ.421). Nothing changes on the contract before that. A new rent applies
--    from rent_from (rental_contracts.next_rent_amount / next_rent_from); invoices split the month around that day
--    (calcRentSegments in packages/shared/src/billing.ts).
--    prev_rents keeps every earlier rent and the day it stopped, so a second change never re-prices past days.
-- renew_rental_contract (one-sided renewal, 20261216000200) is dropped: it would bypass the renter's agreement.
-- ════════════════════════════════════════════════════════════════════════════

alter table public.rental_contracts
  add column termination_type text
    check (termination_type is null or termination_type in ('expired', 'mutual', 'tenant_unilateral', 'owner_unilateral')),
  add column termination_ground text check (termination_ground is null or char_length(termination_ground) <= 40),
  add column termination_notice_on date,
  add column next_rent_amount bigint check (next_rent_amount is null or next_rent_amount >= 0),
  add column next_rent_from date,
  -- [{"amount": 3000000, "until": "2027-01-11"}]: earlier rents, oldest first; until = first day of the next rent
  add column prev_rents jsonb not null default '[]'::jsonb check (jsonb_typeof(prev_rents) = 'array'),
  add constraint rental_contracts_next_rent_pair check ((next_rent_amount is null) = (next_rent_from is null));

drop function if exists public.renew_rental_contract(uuid, date, bigint, bigint, text);

-- ── annexes ─────────────────────────────────────────────────────────────────
create table public.contract_amendments (
  id               uuid primary key default gen_random_uuid(),
  owner_id         uuid not null references public.profiles (id) on delete restrict,
  contract_id      uuid not null,
  kind             text not null default 'renewal' check (kind in ('renewal')),
  old_end_date     date not null,
  new_end_date     date not null,
  old_rent_amount  bigint not null check (old_rent_amount >= 0),
  -- null = rent unchanged
  new_rent_amount  bigint check (new_rent_amount is null or new_rent_amount >= 0),
  rent_from        date,
  note             text check (note is null or char_length(note) <= 500),
  status           text not null default 'proposed' check (status in ('proposed', 'accepted', 'declined', 'cancelled')),
  accepted_method  text check (accepted_method is null or accepted_method in ('portal', 'paper')),
  proposed_by      uuid references public.profiles (id) on delete set null,
  responded_by     uuid references public.profiles (id) on delete set null,
  responded_at     timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (owner_id, id),
  foreign key (owner_id, contract_id) references public.rental_contracts (owner_id, id) on delete restrict,
  check (new_end_date > old_end_date),
  check ((new_rent_amount is null) = (rent_from is null)),
  check ((status = 'proposed') = (responded_at is null)),
  check ((status = 'accepted') = (accepted_method is not null))
);
create unique index contract_amendments_one_open on public.contract_amendments (contract_id) where status = 'proposed';
create index contract_amendments_contract_idx on public.contract_amendments (contract_id, created_at desc);

create trigger set_updated_at before update on public.contract_amendments
  for each row execute function private.set_updated_at();
create trigger audit after insert or update or delete on public.contract_amendments
  for each row execute function private.audit_row();

alter table public.contract_amendments enable row level security;
create policy contract_amendments_select on public.contract_amendments for select to authenticated
  using (
    owner_id = any ((select private.accessible_owner_ids(array['OWNER', 'MANAGER']))::uuid[])
    or contract_id in (select private.my_current_contract_ids())
  );
-- no write policies: only the functions below

revoke all on public.contract_amendments from anon, authenticated;
grant select on public.contract_amendments to authenticated;
grant all on public.contract_amendments to service_role;

-- ── termination (replaces the 4-argument version; old 3/4-argument calls still resolve) ─────────────────────
drop function if exists public.terminate_rental_contract(uuid, date, text, jsonb);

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
       where i.contract_id = v_c.id and i.status in ('issued', 'partially_paid', 'overdue') and i.due_date < p_notice_on;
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

revoke all on function public.terminate_rental_contract(uuid, date, text, jsonb, text, text, date) from public, anon;
grant execute on function public.terminate_rental_contract(uuid, date, text, jsonb, text, text, date) to authenticated, service_role;

-- ── annex: owner / manager proposes ─────────────────────────────────────────
create or replace function public.propose_contract_amendment(
  p_contract_id uuid,
  p_new_end_date date,
  p_new_rent_amount bigint default null,
  p_rent_from date default null,
  p_note text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_c public.rental_contracts;
  v_current bigint;
  v_rent bigint;
  v_from date;
  v_id uuid;
  v_user uuid;
begin
  select * into v_c from public.rental_contracts where id = p_contract_id for update;
  if not found or not private.has_owner_access(v_c.owner_id, array['OWNER', 'MANAGER']) then
    perform private.forbid();
  end if;
  if v_c.status <> 'active' then
    raise exception 'CONTRACT_NOT_ACTIVE' using errcode = 'P0001';
  end if;
  if p_new_end_date is null or p_new_end_date <= v_c.end_date then
    raise exception 'RENEWAL_END_DATE_INVALID' using errcode = 'P0001';
  end if;
  if p_new_end_date > v_c.end_date + 3660 then
    raise exception 'INVALID_INPUT' using errcode = 'P0001';
  end if;
  if p_new_rent_amount is not null and p_new_rent_amount < 0 then
    raise exception 'INVALID_AMOUNT' using errcode = 'P0001';
  end if;
  -- the rent in force today: an earlier annex may already have replaced rent_amount
  v_current := case when v_c.next_rent_from <= private.today_vn() then v_c.next_rent_amount else v_c.rent_amount end;
  -- an unchanged amount is not a rent change
  v_rent := case when p_new_rent_amount is distinct from v_current then p_new_rent_amount end;
  if v_rent is not null then
    if v_c.next_rent_from > private.today_vn() then
      raise exception 'RENT_CHANGE_SCHEDULED' using errcode = 'P0001';
    end if;
    v_from := coalesce(p_rent_from, v_c.end_date + 1);
    -- never backdated; inside the (new) term
    if v_from < private.today_vn() or v_from > p_new_end_date or v_from <= v_c.start_date then
      raise exception 'RENT_FROM_INVALID' using errcode = 'P0001';
    end if;
  end if;
  if exists (select 1 from public.contract_amendments where contract_id = v_c.id and status = 'proposed') then
    raise exception 'AMENDMENT_PENDING' using errcode = 'P0001';
  end if;

  insert into public.contract_amendments (
    owner_id, contract_id, old_end_date, new_end_date, old_rent_amount, new_rent_amount, rent_from, note, proposed_by
  ) values (
    v_c.owner_id, v_c.id, v_c.end_date, p_new_end_date, v_current, v_rent, v_from,
    nullif(left(trim(coalesce(p_note, '')), 500), ''), (select auth.uid())
  ) returning id into v_id;

  select t.user_id into v_user from public.tenants t where t.id = v_c.primary_tenant_id;
  perform private.notify(v_c.owner_id, v_user, 'contract_amendment_proposed', 'Phụ lục gia hạn hợp đồng',
    'Chủ nhà đề nghị gia hạn hợp đồng ' || v_c.contract_no || ' đến ' || to_char(p_new_end_date, 'DD/MM/YYYY') ||
      case when v_rent is not null
           then ', giá thuê ' || to_char(v_rent, 'FM999G999G999G999') || ' đ/tháng từ ' || to_char(v_from, 'DD/MM/YYYY') || '.'
           else '.' end || ' Mở mục Hợp đồng để đồng ý hoặc từ chối.',
    jsonb_build_object('contractId', v_c.id, 'amendmentId', v_id));
  return v_id;
end;
$$;

-- ── apply an accepted annex (internal) ──────────────────────────────────────
create or replace function private.apply_contract_amendment(p_amendment_id uuid, p_method text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_a public.contract_amendments;
  v_c public.rental_contracts;
  v_rent bigint;
  v_prev jsonb;
begin
  select * into v_a from public.contract_amendments where id = p_amendment_id for update;
  select * into v_c from public.rental_contracts where id = v_a.contract_id for update;
  if v_c.status <> 'active' then
    raise exception 'CONTRACT_NOT_ACTIVE' using errcode = 'P0001';
  end if;
  if v_c.end_date <> v_a.old_end_date then
    raise exception 'AMENDMENT_STALE' using errcode = 'P0001';
  end if;
  -- the renter never agrees to a rent for days already lived; a paper annex may be recorded late
  if p_method = 'portal' and v_a.rent_from < private.today_vn() then
    raise exception 'AMENDMENT_RENT_DATE_PASSED' using errcode = 'P0001';
  end if;
  v_rent := v_c.rent_amount;
  v_prev := v_c.prev_rents;
  if v_a.new_rent_amount is not null and v_c.next_rent_from is not null then
    -- an earlier agreed change: once its day has come it becomes the rent, and the rent before it goes to prev_rents
    if v_c.next_rent_from > private.today_vn() then
      raise exception 'RENT_CHANGE_SCHEDULED' using errcode = 'P0001';
    end if;
    v_prev := v_prev || jsonb_build_object('amount', v_c.rent_amount, 'until', v_c.next_rent_from);
    v_rent := v_c.next_rent_amount;
  end if;

  begin
    update public.rental_contracts
       set end_date = v_a.new_end_date,
           rent_amount = v_rent,
           prev_rents = v_prev,
           next_rent_amount = case when v_a.new_rent_amount is not null then v_a.new_rent_amount else next_rent_amount end,
           next_rent_from = case when v_a.new_rent_amount is not null then v_a.rent_from else next_rent_from end
     where id = v_c.id;
  exception
    when exclusion_violation then
      raise exception 'ROOM_NOT_AVAILABLE' using errcode = 'P0001';
  end;

  update public.contract_amendments
     set status = 'accepted', accepted_method = p_method, responded_by = (select auth.uid()), responded_at = now()
   where id = v_a.id;

  insert into public.audit_logs (owner_id, actor_id, action, entity_type, entity_id, before, after)
  values (
    v_c.owner_id, (select auth.uid()), 'rental_contracts.amend', 'rental_contracts', v_c.id::text,
    jsonb_build_object('end_date', v_c.end_date, 'rent_amount', v_c.rent_amount),
    jsonb_build_object('end_date', v_a.new_end_date, 'next_rent_amount', v_a.new_rent_amount, 'rent_from', v_a.rent_from,
                       'amendment_id', v_a.id, 'method', p_method)
  );
end;
$$;
revoke all on function private.apply_contract_amendment(uuid, text) from public, anon, authenticated;

-- ── annex: the primary renter answers in the portal ─────────────────────────
create or replace function public.respond_contract_amendment(p_amendment_id uuid, p_accept boolean)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_a public.contract_amendments;
  v_c public.rental_contracts;
begin
  select * into v_a from public.contract_amendments where id = p_amendment_id for update;
  if not found then perform private.forbid(); end if;
  select * into v_c from public.rental_contracts where id = v_a.contract_id;
  -- only the primary renter (the contracting party) of this contract, with their own login
  if (select auth.uid()) is null or not exists (
    select 1 from public.tenants t where t.id = v_c.primary_tenant_id and t.user_id = (select auth.uid())
  ) then
    perform private.forbid();
  end if;
  if v_a.status <> 'proposed' or p_accept is null then
    raise exception 'INVALID_STATE' using errcode = 'P0001';
  end if;

  if p_accept then
    perform private.apply_contract_amendment(v_a.id, 'portal');
  else
    update public.contract_amendments set status = 'declined', responded_by = (select auth.uid()), responded_at = now()
     where id = v_a.id;
  end if;

  perform private.notify(v_a.owner_id, v_a.owner_id, 'contract_amendment_answered',
    case when p_accept then 'Người thuê đồng ý phụ lục' else 'Người thuê từ chối phụ lục' end,
    'Hợp đồng ' || v_c.contract_no || ': ' || case when p_accept then 'đã gia hạn đến ' || to_char(v_a.new_end_date, 'DD/MM/YYYY') || '.'
                                                   else 'người thuê chưa đồng ý gia hạn.' end,
    jsonb_build_object('contractId', v_c.id, 'amendmentId', v_a.id, 'accepted', p_accept));
  return v_a.id;
end;
$$;

-- ── annex: owner records a signed paper annex / withdraws the proposal ─────
create or replace function public.confirm_paper_amendment(p_amendment_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_a public.contract_amendments;
begin
  select * into v_a from public.contract_amendments where id = p_amendment_id for update;
  if not found or not private.has_owner_access(v_a.owner_id, array['OWNER', 'MANAGER']) then
    perform private.forbid();
  end if;
  if v_a.status <> 'proposed' then
    raise exception 'INVALID_STATE' using errcode = 'P0001';
  end if;
  perform private.apply_contract_amendment(v_a.id, 'paper');
  return v_a.id;
end;
$$;

create or replace function public.cancel_contract_amendment(p_amendment_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_a public.contract_amendments;
begin
  select * into v_a from public.contract_amendments where id = p_amendment_id for update;
  if not found or not private.has_owner_access(v_a.owner_id, array['OWNER', 'MANAGER']) then
    perform private.forbid();
  end if;
  if v_a.status <> 'proposed' then
    raise exception 'INVALID_STATE' using errcode = 'P0001';
  end if;
  update public.contract_amendments set status = 'cancelled', responded_by = (select auth.uid()), responded_at = now()
   where id = v_a.id;
  return v_a.id;
end;
$$;

revoke execute on function public.propose_contract_amendment(uuid, date, bigint, date, text),
  public.respond_contract_amendment(uuid, boolean), public.confirm_paper_amendment(uuid),
  public.cancel_contract_amendment(uuid) from public, anon;
grant execute on function public.propose_contract_amendment(uuid, date, bigint, date, text),
  public.respond_contract_amendment(uuid, boolean), public.confirm_paper_amendment(uuid),
  public.cancel_contract_amendment(uuid) to authenticated, service_role;

-- ────────────────────────────────────────────────────────────────────────────
-- ROLLBACK (manual, reviewed): drop the four public annex functions + private.apply_contract_amendment;
--   drop table public.contract_amendments; recreate terminate_rental_contract(uuid, date, text, jsonb) from
--   20261226000100; alter table public.rental_contracts drop column termination_type, termination_ground,
--   termination_notice_on, next_rent_amount, next_rent_from.
-- ────────────────────────────────────────────────────────────────────────────
