-- SmartHost AI — 0800: business functions (RPC)
-- Conventions:
--  * SECURITY DEFINER functions re-check permissions explicitly and use set search_path = ''.
--  * Business errors: errcode P0001, message = stable CODE (mapped in backend/api/src/errors.ts).
--    Permission failures: errcode 42501, message 'FORBIDDEN' (also used for "not found" to avoid leaking existence).
--  * Billing FORMULAS live in packages/shared/src/billing.ts; the DB validates and stores atomically.

-- ── internal helpers ──────────────────────────────────────────────────────
create or replace function private.forbid()
returns void language plpgsql set search_path = '' as $$
begin
  raise exception 'FORBIDDEN' using errcode = '42501';
end;
$$;

create or replace function private.new_payment_code()
returns text
language plpgsql volatile
set search_path = ''
as $$
declare
  v_alphabet constant text := '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  v_bytes bytea;
  v_code text;
begin
  loop
    v_bytes := extensions.gen_random_bytes(8);
    v_code := 'SH';
    for i in 0..7 loop
      v_code := v_code || substr(v_alphabet, (get_byte(v_bytes, i) % 32) + 1, 1);
    end loop;
    exit when not exists (select 1 from public.invoices where payment_code = v_code);
  end loop;
  return v_code;
end;
$$;

-- Serialize numbering per owner inside the current transaction
create or replace function private.lock_owner(p_owner_id uuid)
returns void language sql volatile set search_path = '' as $$
  select pg_advisory_xact_lock(hashtextextended(p_owner_id::text, 42));
$$;

create or replace function private.next_invoice_no(p_owner_id uuid, p_period date)
returns text
language plpgsql volatile
set search_path = ''
as $$
declare
  v_prefix text := 'HD' || to_char(p_period, 'YYMM') || '-';
  v_n integer;
  v_no text;
begin
  perform private.lock_owner(p_owner_id);
  select count(*) + 1 into v_n from public.invoices where owner_id = p_owner_id and period = p_period;
  loop
    v_no := v_prefix || lpad(v_n::text, 4, '0');
    exit when not exists (select 1 from public.invoices where owner_id = p_owner_id and invoice_no = v_no);
    v_n := v_n + 1;
  end loop;
  return v_no;
end;
$$;

create or replace function private.next_contract_no(p_owner_id uuid, p_start date)
returns text
language plpgsql volatile
set search_path = ''
as $$
declare
  v_prefix text := 'HD-' || to_char(p_start, 'YYYY') || '-';
  v_n integer;
  v_no text;
begin
  perform private.lock_owner(p_owner_id);
  select count(*) + 1 into v_n from public.rental_contracts where owner_id = p_owner_id;
  loop
    v_no := v_prefix || lpad(v_n::text, 4, '0');
    exit when not exists (select 1 from public.rental_contracts where owner_id = p_owner_id and contract_no = v_no);
    v_n := v_n + 1;
  end loop;
  return v_no;
end;
$$;

-- Effective plan for an owner: live subscription, otherwise the free plan
create or replace function private.owner_plan(p_owner_id uuid)
returns public.subscription_plans
language sql stable security definer
set search_path = ''
as $$
  select p.* from public.subscription_plans p
  where p.id = coalesce(
    (select s.plan_id from public.subscriptions s
     where s.owner_id = p_owner_id and s.status in ('trialing', 'active', 'past_due')
     limit 1),
    (select fp.id from public.subscription_plans fp where fp.code = 'free')
  );
$$;

create or replace function private.notify(
  p_owner_id uuid, p_recipient uuid, p_type text, p_title text, p_body text, p_data jsonb default '{}'
)
returns void language sql volatile security definer set search_path = '' as $$
  insert into public.notifications (owner_id, recipient_user_id, type, title, body, data, channel, status)
  select p_owner_id, p_recipient, p_type, p_title, p_body, coalesce(p_data, '{}'), 'in_app', 'sent'
  where p_recipient is not null;
$$;

-- ── session context (used by web + mobile to resolve roles and owner scope) ─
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
       order by e.joined_at nulls last limit 1)
    )
  )
  where (select auth.uid()) is not null;
$$;

-- ── buildings ─────────────────────────────────────────────────────────────
-- SECURITY INVOKER: RLS insert policies on buildings/floors do the authorization.
create or replace function public.create_building_with_floors(
  p_property_id uuid, p_name text, p_code text, p_floors_count integer
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_owner uuid;
  v_building uuid;
begin
  select owner_id into v_owner from public.properties where id = p_property_id and status = 'active';
  if v_owner is null or not private.has_owner_access(v_owner, array['OWNER', 'MANAGER']) then
    perform private.forbid();
  end if;
  if p_floors_count is null or p_floors_count < 1 or p_floors_count > 100 then
    raise exception 'INVALID_INPUT' using errcode = 'P0001';
  end if;

  insert into public.buildings (owner_id, property_id, name, code, floors_count)
  values (v_owner, p_property_id, trim(p_name), upper(trim(p_code)), p_floors_count)
  returning id into v_building;

  insert into public.floors (owner_id, building_id, name, level)
  select v_owner, v_building, 'Tầng ' || g, g from generate_series(1, p_floors_count) g;

  return v_building;
end;
$$;

-- ── contracts ─────────────────────────────────────────────────────────────
create or replace function public.create_rental_contract(
  p_room_id uuid,
  p_primary_tenant_id uuid,
  p_co_tenant_ids uuid[],
  p_start_date date,
  p_end_date date,
  p_rent_amount bigint,
  p_deposit_amount bigint,
  p_billing_day integer,
  p_payment_due_days integer default 5,
  p_terms text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_room public.rooms;
  v_contract uuid;
  v_tenant uuid;
begin
  select * into v_room from public.rooms where id = p_room_id for update;
  if not found or not private.has_owner_access(v_room.owner_id, array['OWNER', 'MANAGER']) then
    perform private.forbid();
  end if;
  if v_room.status = 'maintenance' then
    raise exception 'ROOM_NOT_AVAILABLE' using errcode = 'P0001';
  end if;
  if p_rent_amount < 0 or p_deposit_amount < 0 or p_end_date <= p_start_date then
    raise exception 'INVALID_INPUT' using errcode = 'P0001';
  end if;

  begin
    insert into public.rental_contracts (
      owner_id, room_id, primary_tenant_id, contract_no, start_date, end_date, rent_amount, deposit_amount,
      billing_day, payment_due_days, status, terms, signed_at
    ) values (
      v_room.owner_id, p_room_id, p_primary_tenant_id, private.next_contract_no(v_room.owner_id, p_start_date),
      p_start_date, p_end_date, p_rent_amount, p_deposit_amount, p_billing_day, coalesce(p_payment_due_days, 5),
      'active', p_terms, now()
    ) returning id into v_contract;
  exception
    when exclusion_violation then
      raise exception 'ROOM_NOT_AVAILABLE' using errcode = 'P0001';
    when foreign_key_violation then
      perform private.forbid(); -- tenant belongs to another owner
  end;

  insert into public.contract_tenants (owner_id, contract_id, tenant_id, is_primary, joined_at)
  values (v_room.owner_id, v_contract, p_primary_tenant_id, true, p_start_date);

  foreach v_tenant in array coalesce(p_co_tenant_ids, '{}') loop
    if v_tenant <> p_primary_tenant_id then
      insert into public.contract_tenants (owner_id, contract_id, tenant_id, is_primary, joined_at)
      values (v_room.owner_id, v_contract, v_tenant, false, p_start_date)
      on conflict do nothing;
    end if;
  end loop;

  perform set_config('smarthost.contract_op', 'on', true);
  update public.rooms
     set status = case when p_start_date <= private.today_vn() then 'occupied' else 'reserved' end
   where id = p_room_id;
  perform set_config('smarthost.contract_op', 'off', true);

  return v_contract;
end;
$$;

create or replace function public.terminate_rental_contract(
  p_contract_id uuid, p_terminated_on date, p_reason text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_c public.rental_contracts;
begin
  select * into v_c from public.rental_contracts where id = p_contract_id for update;
  if not found or not private.has_owner_access(v_c.owner_id, array['OWNER', 'MANAGER']) then
    perform private.forbid();
  end if;
  if v_c.status <> 'active' then
    raise exception 'CONTRACT_NOT_ACTIVE' using errcode = 'P0001';
  end if;
  if coalesce(trim(p_reason), '') = '' then
    raise exception 'INVALID_INPUT' using errcode = 'P0001';
  end if;

  update public.rental_contracts
     set status = 'terminated',
         terminated_at = now(),
         termination_reason = trim(p_reason),
         end_date = greatest(start_date + 1, least(end_date, p_terminated_on))
   where id = p_contract_id;

  update public.contract_tenants set left_at = p_terminated_on
   where contract_id = p_contract_id and left_at is null;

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

-- ── invoices ──────────────────────────────────────────────────────────────
-- p_items: [{ item_type, description, quantity, unit_price_amount, amount, service_id?, utility_reading_id? }]
-- Idempotent per (contract, period): returns { invoice_id, created }.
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
  if v_c.status <> 'active' then
    raise exception 'CONTRACT_NOT_ACTIVE' using errcode = 'P0001';
  end if;
  if p_period is null or extract(day from p_period) <> 1
     or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'INVALID_INPUT' using errcode = 'P0001';
  end if;

  select id into v_existing from public.invoices
   where contract_id = p_contract_id and period = p_period and status <> 'void';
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
    -- concurrent generation for the same (contract, period)
    select id into v_existing from public.invoices
     where contract_id = p_contract_id and period = p_period and status <> 'void';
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

create or replace function public.issue_invoice(p_invoice_id uuid, p_due_date date)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_inv public.invoices;
  v_today date := private.today_vn();
  v_user uuid;
begin
  select * into v_inv from public.invoices where id = p_invoice_id for update;
  if not found or not private.has_owner_access(v_inv.owner_id, array['OWNER', 'MANAGER']) then
    perform private.forbid();
  end if;
  if v_inv.status <> 'draft' then
    raise exception 'INVOICE_NOT_DRAFT' using errcode = 'P0001';
  end if;
  if p_due_date is null or p_due_date < v_today then
    raise exception 'INVALID_INPUT' using errcode = 'P0001';
  end if;

  update public.invoices
     set status = 'issued', issue_date = v_today, due_date = p_due_date, issued_at = now()
   where id = p_invoice_id;

  select t.user_id into v_user from public.tenants t where t.id = v_inv.tenant_id;
  perform private.notify(v_inv.owner_id, v_user, 'invoice_issued', 'Có hóa đơn mới',
    'Hóa đơn ' || v_inv.invoice_no || ' đã được phát hành. Hạn thanh toán ' || to_char(p_due_date, 'DD/MM/YYYY') || '.',
    jsonb_build_object('invoiceId', p_invoice_id));
  return p_invoice_id;
end;
$$;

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
  if coalesce(trim(p_reason), '') = '' then
    raise exception 'INVALID_INPUT' using errcode = 'P0001';
  end if;
  update public.invoices
     set status = 'void', voided_at = now(), void_reason = trim(p_reason)
   where id = p_invoice_id;
  return p_invoice_id;
end;
$$;

-- ── payments ──────────────────────────────────────────────────────────────
-- The ONLY way paid_amount changes. Callable by:
--   * OWNER/MANAGER (cash / manual transfer)  → p_webhook_event_id must be null
--   * the backend (service_role) for SePay webhook events
-- Idempotent on (owner, idempotency_key) and on (webhook_event, invoice).
-- Returns the payment row, or NULL for a webhook event that cannot be applied (event is flagged instead).
create or replace function public.apply_payment(
  p_invoice_id uuid,
  p_amount bigint,
  p_method text,
  p_paid_at timestamptz default now(),
  p_webhook_event_id uuid default null,
  p_idempotency_key text default null,
  p_notes text default null,
  p_reference text default null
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
  v_is_backend boolean := private.is_service_role() and (select auth.uid()) is null;
  v_user uuid;
begin
  if p_amount is null or p_amount <= 0 then
    raise exception 'INVALID_AMOUNT' using errcode = 'P0001';
  end if;
  if p_method not in ('bank_transfer', 'cash', 'other') then
    raise exception 'INVALID_INPUT' using errcode = 'P0001';
  end if;

  select * into v_inv from public.invoices where id = p_invoice_id for update;
  if not found then
    if v_is_backend then raise exception 'INVOICE_NOT_FOUND' using errcode = 'P0001'; end if;
    perform private.forbid();
  end if;

  if v_is_backend then
    null; -- trusted backend path (webhook / jobs)
  elsif p_webhook_event_id is not null
     or not private.has_owner_access(v_inv.owner_id, array['OWNER', 'MANAGER']) then
    perform private.forbid();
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

  v_apply := least(p_amount, v_remaining);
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
             when p_amount > v_remaining then 'overpaid'
             when p_amount < v_remaining then 'partial'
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

create or replace function public.reverse_payment(p_payment_id uuid, p_reason text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pay public.payments;
  v_inv public.invoices;
  v_new_paid bigint;
begin
  select * into v_pay from public.payments where id = p_payment_id;
  if not found or not private.has_owner_access(v_pay.owner_id, array['OWNER', 'MANAGER']) then
    perform private.forbid();
  end if;
  if coalesce(trim(p_reason), '') = '' then
    raise exception 'INVALID_INPUT' using errcode = 'P0001';
  end if;

  select * into v_inv from public.invoices where id = v_pay.invoice_id for update;
  -- re-read under the invoice lock
  select * into v_pay from public.payments where id = p_payment_id for update;
  if v_pay.status <> 'confirmed' then
    return p_payment_id;
  end if;

  update public.payments
     set status = 'reversed', reversed_at = now(), reverse_reason = trim(p_reason)
   where id = p_payment_id;

  v_new_paid := greatest(v_inv.paid_amount - v_pay.amount, 0);
  update public.invoices
     set paid_amount = v_new_paid,
         status = case
           when v_new_paid >= total_amount then 'paid'
           when due_date < private.today_vn() then 'overdue'
           when v_new_paid > 0 then 'partially_paid'
           else 'issued'
         end
   where id = v_inv.id;
  return p_payment_id;
end;
$$;

-- Daily job (cron / service role). Returns number of invoices marked overdue.
create or replace function public.mark_overdue_invoices()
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
  update public.invoices
     set status = 'overdue'
   where status in ('issued', 'partially_paid') and due_date < private.today_vn();
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- ── maintenance ───────────────────────────────────────────────────────────
create or replace function public.create_maintenance_request(
  p_room_id uuid,
  p_title text,
  p_description text,
  p_category text,
  p_priority text default 'normal',
  p_photo_paths text[] default '{}'
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_room public.rooms;
  v_tenant uuid;
  v_id uuid;
  v_path text;
begin
  select * into v_room from public.rooms where id = p_room_id;
  if not found then perform private.forbid(); end if;

  if private.can_access_room(v_room.owner_id, v_room.id) then
    v_tenant := null; -- reported by owner-side staff
  elsif p_room_id in (select private.my_room_ids()) then
    select t.id into v_tenant
      from public.tenants t
      join public.contract_tenants ct on ct.tenant_id = t.id and ct.left_at is null
      join public.rental_contracts c on c.id = ct.contract_id and c.status = 'active' and c.room_id = p_room_id
     where t.user_id = (select auth.uid())
     limit 1;
  else
    perform private.forbid();
  end if;

  -- photos must live under this owner's folder
  foreach v_path in array coalesce(p_photo_paths, '{}') loop
    if split_part(v_path, '/', 1) <> v_room.owner_id::text then
      raise exception 'INVALID_INPUT' using errcode = 'P0001';
    end if;
  end loop;

  insert into public.maintenance_requests (
    owner_id, room_id, tenant_id, reported_by, title, description, category, priority, photo_paths
  ) values (
    v_room.owner_id, v_room.id, v_tenant, (select auth.uid()), trim(p_title), trim(p_description),
    p_category, coalesce(p_priority, 'normal'), coalesce(p_photo_paths, '{}')
  ) returning id into v_id;

  perform private.notify(v_room.owner_id, v_room.owner_id, 'maintenance_reported', 'Yêu cầu sửa chữa mới',
    'Phòng ' || v_room.code || ': ' || trim(p_title), jsonb_build_object('requestId', v_id));
  return v_id;
end;
$$;

-- ── employees ─────────────────────────────────────────────────────────────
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
  insert into public.employees (owner_id, full_name, email, phone, role, status)
  values (v_owner, trim(p_full_name), lower(trim(p_email)), p_phone, p_role, 'invited')
  returning id into v_id;
  foreach v_prop in array coalesce(p_property_ids, '{}') loop
    insert into public.employee_assignments (owner_id, employee_id, property_id) values (v_owner, v_id, v_prop);
  end loop;
  return v_id;
end;
$$;

-- Called by the invited person after signing in with a CONFIRMED email.
create or replace function public.accept_employee_invites()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_email text;
  v_count integer;
begin
  select lower(u.email) into v_email from auth.users u where u.id = v_uid and u.email_confirmed_at is not null;
  if v_email is null then
    return 0;
  end if;
  update public.employees
     set user_id = v_uid, status = 'active', joined_at = now()
   where lower(email) = v_email and status = 'invited' and user_id is null and owner_id <> v_uid;
  get diagnostics v_count = row_count;
  insert into public.user_roles (user_id, role)
  select distinct v_uid, e.role from public.employees e where e.user_id = v_uid and e.status = 'active'
  on conflict do nothing;
  return v_count;
end;
$$;

-- ── tenant portal account linking (owner vouches for the renter's confirmed account) ─
create or replace function public.link_tenant_account(p_tenant_id uuid, p_email text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_t public.tenants;
  v_user uuid;
begin
  select * into v_t from public.tenants where id = p_tenant_id for update;
  if not found or not private.has_owner_access(v_t.owner_id, array['OWNER', 'MANAGER']) then
    perform private.forbid();
  end if;
  select u.id into v_user from auth.users u
   where lower(u.email) = lower(trim(p_email)) and u.email_confirmed_at is not null;
  if v_user is null then
    raise exception 'ACCOUNT_NOT_FOUND' using errcode = 'P0001';
  end if;
  update public.tenants set user_id = v_user where id = p_tenant_id;
  insert into public.user_roles (user_id, role) values (v_user, 'TENANT') on conflict do nothing;
  return v_user;
end;
$$;

-- ── platform admin ────────────────────────────────────────────────────────
create or replace function public.review_owner_verification(
  p_verification_id uuid, p_decision text, p_rejection_reason text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.is_super_admin() then perform private.forbid(); end if;
  if p_decision not in ('approved', 'rejected')
     or (p_decision = 'rejected' and coalesce(trim(p_rejection_reason), '') = '') then
    raise exception 'INVALID_INPUT' using errcode = 'P0001';
  end if;
  update public.owner_verifications
     set status = p_decision,
         reviewed_by = (select auth.uid()),
         reviewed_at = now(),
         rejection_reason = case when p_decision = 'rejected' then trim(p_rejection_reason) end
   where id = p_verification_id and status = 'pending';
  if not found then
    raise exception 'INVALID_STATE' using errcode = 'P0001';
  end if;
  return p_verification_id;
end;
$$;

create or replace function public.admin_platform_overview()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_month date := date_trunc('month', private.today_vn())::date;
begin
  if not private.is_super_admin() then perform private.forbid(); end if;
  return jsonb_build_object(
    'totalOwners', (select count(*) from public.user_roles where role = 'OWNER'),
    'activeOwners', (select count(distinct owner_id) from public.properties where status = 'active'),
    'pendingVerifications', (select count(*) from public.owner_verifications where status = 'pending'),
    'totalProperties', (select count(*) from public.properties),
    'totalRooms', (select count(*) from public.rooms),
    'totalTenants', (select count(*) from public.tenants where status = 'active'),
    'monthGmvAmount', (select coalesce(sum(amount), 0) from public.payments
                       where status = 'confirmed' and (paid_at at time zone 'Asia/Ho_Chi_Minh')::date >= v_month),
    'activeSubscriptions', coalesce((
      select jsonb_object_agg(code, n) from (
        select p.code, count(*) as n from public.subscriptions s
        join public.subscription_plans p on p.id = s.plan_id
        where s.status in ('trialing', 'active', 'past_due') group by p.code
      ) x), '{}'::jsonb),
    'ownerGrowth', coalesce((
      select jsonb_agg(jsonb_build_object('period', m::date, 'owners', (
        select count(*) from public.user_roles ur
        where ur.role = 'OWNER' and ur.created_at < (m + interval '1 month')
      )) order by m)
      from generate_series(v_month - interval '5 months', v_month, interval '1 month') m
    ), '[]'::jsonb)
  );
end;
$$;

create or replace function public.admin_list_owners()
returns table (
  owner_id uuid, full_name text, email text, phone text, plan_code text, verification_status text,
  property_count bigint, room_count bigint, created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.is_super_admin() then perform private.forbid(); end if;
  return query
  select p.id, p.full_name, p.email, p.phone,
         (select sp.code from public.subscriptions s join public.subscription_plans sp on sp.id = s.plan_id
           where s.owner_id = p.id and s.status in ('trialing', 'active', 'past_due') limit 1),
         coalesce((select v.status from public.owner_verifications v where v.owner_id = p.id
                   order by v.submitted_at desc limit 1), 'none'),
         (select count(*) from public.properties pr where pr.owner_id = p.id),
         (select count(*) from public.rooms r where r.owner_id = p.id),
         ur.created_at
    from public.user_roles ur
    join public.profiles p on p.id = ur.user_id
   where ur.role = 'OWNER'
   order by ur.created_at desc;
end;
$$;
