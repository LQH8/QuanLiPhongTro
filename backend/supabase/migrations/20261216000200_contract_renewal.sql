-- SmartHost AI — 20261216000200: contract renewal (gia hạn hợp đồng)
-- docs/DATABASE_DESIGN.md §Gia hạn hợp đồng
--
-- DECISION: renew IN PLACE (extend end_date, optionally new rent / deposit) instead of creating a successor contract.
--   * One active contract per room and per renter stays true — the room, the renter's portal, invoice generation
--     (idempotent per contract+period) and the "active contract" lookups keep working unchanged.
--   * History is kept twice: the generic audit trigger on rental_contracts stores the full before/after row, and this
--     function writes an explicit `rental_contracts.renew` audit row (old/new end date, rent, deposit, note, actor).
--   * Invoices already created keep their own lines (invoice_items are immutable once issued); a new rent applies to
--     invoices generated AFTER the renewal. The UI says so.
--   * The exclusion constraint rental_contracts_no_overlap still guards the room: extending into another active
--     contract of the same room fails with ROOM_NOT_AVAILABLE.
-- Writes to rental_contracts stay function-only (no client INSERT/UPDATE grant, see 1100).

create or replace function public.renew_rental_contract(
  p_contract_id uuid,
  p_new_end_date date,
  p_rent_amount bigint default null,
  p_deposit_amount bigint default null,
  p_note text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_c public.rental_contracts;
  v_uid uuid := (select auth.uid());
  v_note text := nullif(left(trim(coalesce(p_note, '')), 300), '');
  v_rent bigint;
  v_deposit bigint;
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
  if p_new_end_date > v_c.end_date + 3660 then -- at most ~10 years per renewal
    raise exception 'INVALID_INPUT' using errcode = 'P0001';
  end if;
  if (p_rent_amount is not null and p_rent_amount < 0) or (p_deposit_amount is not null and p_deposit_amount < 0) then
    raise exception 'INVALID_AMOUNT' using errcode = 'P0001';
  end if;

  v_rent := coalesce(p_rent_amount, v_c.rent_amount);
  v_deposit := coalesce(p_deposit_amount, v_c.deposit_amount);

  begin
    update public.rental_contracts
       set end_date = p_new_end_date, rent_amount = v_rent, deposit_amount = v_deposit
     where id = v_c.id;
  exception
    when exclusion_violation then
      raise exception 'ROOM_NOT_AVAILABLE' using errcode = 'P0001';
  end;

  insert into public.audit_logs (owner_id, actor_id, action, entity_type, entity_id, before, after)
  values (
    v_c.owner_id, v_uid, 'rental_contracts.renew', 'rental_contracts', v_c.id::text,
    jsonb_build_object('end_date', v_c.end_date, 'rent_amount', v_c.rent_amount, 'deposit_amount', v_c.deposit_amount),
    jsonb_build_object('end_date', p_new_end_date, 'rent_amount', v_rent, 'deposit_amount', v_deposit, 'note', v_note)
  );

  select t.user_id into v_user from public.tenants t where t.id = v_c.primary_tenant_id;
  perform private.notify(v_c.owner_id, v_user, 'contract_renewed', 'Hợp đồng đã được gia hạn',
    'Hợp đồng ' || v_c.contract_no || ' được gia hạn đến ' || to_char(p_new_end_date, 'DD/MM/YYYY') ||
      case when v_rent <> v_c.rent_amount
           then '. Giá thuê mới: ' || to_char(v_rent, 'FM999G999G999G999') || ' đ/tháng.' else '.' end,
    jsonb_build_object('contractId', v_c.id));

  return v_c.id;
end;
$$;

revoke all on function public.renew_rental_contract(uuid, date, bigint, bigint, text) from public, anon;
grant execute on function public.renew_rental_contract(uuid, date, bigint, bigint, text) to authenticated;
