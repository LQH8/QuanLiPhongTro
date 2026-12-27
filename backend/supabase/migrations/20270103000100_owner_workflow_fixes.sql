-- Homi — 20270103000100: owner workflow fixes found by the end-to-end tester pass
-- skills database-architect, payment-integration, multi-tenant-security
--
-- §1 apply_payment()             an amount typed by a person above what is still owed is refused (it was cut down silently)
-- §2 update_draft_invoice()      extra lines + a discount on a draft
-- §3 the landlord is told        money recorded by the bank or a manager; a transfer waiting for a manual match
-- §4 update_building()           name, code, number of floors
-- §5 request_plan_change()       "Yêu cầu đổi gói" → platform admins
-- §6 sepay_connections           each landlord's own webhook key (only its SHA-256 is stored)
-- §7 owner_auto_match()          may the renter be told that a transfer confirms itself?

-- ════════════════════════════════════════════════════════════════════════════
-- §1 copied from 20261227000100; the change is marked "§1"
-- ════════════════════════════════════════════════════════════════════════════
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
  v_owner uuid;
  v_inv public.invoices;
  v_is_backend boolean := private.is_service_role() and (select auth.uid()) is null;
begin
  if p_amount is null or p_amount <= 0 then
    raise exception 'INVALID_AMOUNT' using errcode = 'P0001';
  end if;
  -- 'deposit:' keys belong to settle_deposit; a manual payment may not take one (it would be counted as an offset)
  if p_method not in ('bank_transfer', 'cash', 'other') or p_idempotency_key like 'deposit:%' then
    raise exception 'INVALID_INPUT' using errcode = 'P0001';
  end if;

  -- owner_id of an invoice never changes; the core takes the row lock
  select i.owner_id into v_owner from public.invoices i where i.id = p_invoice_id;
  if not found then
    if v_is_backend then raise exception 'INVOICE_NOT_FOUND' using errcode = 'P0001'; end if;
    perform private.forbid();
  end if;

  if v_is_backend then
    null; -- trusted backend path (webhook / jobs)
  elsif p_webhook_event_id is not null
     or not private.has_owner_access(v_owner, array['OWNER', 'MANAGER']) then
    perform private.forbid();
  end if;

  -- §1 no bank event behind it = typed by a person: never record less than what was typed without saying so.
  -- A retry of a request already recorded (same key) still returns that payment.
  if p_webhook_event_id is null then
    select * into v_inv from public.invoices where id = p_invoice_id for update;
    if v_inv.status not in ('draft', 'void')
       and v_inv.total_amount > v_inv.paid_amount
       and p_amount > v_inv.total_amount - v_inv.paid_amount
       and not exists (
         select 1 from public.payments p where p.owner_id = v_owner and p.idempotency_key = p_idempotency_key
       ) then
      raise exception 'AMOUNT_EXCEEDS_REMAINING' using errcode = 'P0001';
    end if;
  end if;

  return private.apply_payment_core(
    p_invoice_id, p_amount, p_method, p_paid_at, p_webhook_event_id, p_idempotency_key, p_notes, p_reference
  );
end;
$$;

-- ════════════════════════════════════════════════════════════════════════════
-- §2 lines typed by a person are 'other' / 'discount'; rent, meters and services stay as generated
-- p_extras: [{"description": "Sửa ổ khóa", "amount": 150000}]
-- ════════════════════════════════════════════════════════════════════════════
create or replace function public.update_draft_invoice(
  p_invoice_id uuid, p_extras jsonb, p_discount_amount bigint default 0, p_discount_reason text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_inv public.invoices;
  v_sub bigint;
  v_sort integer;
begin
  select * into v_inv from public.invoices where id = p_invoice_id for update;
  if not found or not private.has_owner_access(v_inv.owner_id, array['OWNER', 'MANAGER']) then
    perform private.forbid();
  end if;
  if v_inv.status <> 'draft' then
    raise exception 'INVOICE_LOCKED' using errcode = 'P0001';
  end if;
  if p_extras is null or jsonb_typeof(p_extras) <> 'array' or jsonb_array_length(p_extras) > 10
     or p_discount_amount is null or p_discount_amount < 0 then
    raise exception 'INVALID_INPUT' using errcode = 'P0001';
  end if;
  if exists (
    select 1 from jsonb_to_recordset(p_extras) as x(description text, amount bigint)
     where coalesce(trim(x.description), '') = '' or char_length(trim(x.description)) > 255
        or x.amount is null or x.amount <= 0 or x.amount > 1000000000
  ) then
    raise exception 'INVALID_INPUT' using errcode = 'P0001';
  end if;

  delete from public.invoice_items where invoice_id = v_inv.id and item_type in ('other', 'discount');
  select coalesce(max(sort_order), -1) + 1 into v_sort from public.invoice_items where invoice_id = v_inv.id;

  insert into public.invoice_items (owner_id, invoice_id, item_type, description, quantity, unit_price_amount, amount, sort_order)
  select v_inv.owner_id, v_inv.id, 'other', trim(e.value ->> 'description'), 1,
         (e.value ->> 'amount')::bigint, (e.value ->> 'amount')::bigint, v_sort + e.ordinality::integer
    from jsonb_array_elements(p_extras) with ordinality as e(value, ordinality);

  select coalesce(sum(amount), 0) into v_sub from public.invoice_items where invoice_id = v_inv.id;
  if p_discount_amount > v_sub then
    raise exception 'DISCOUNT_TOO_LARGE' using errcode = 'P0001';
  end if;
  if p_discount_amount > 0 then
    insert into public.invoice_items (owner_id, invoice_id, item_type, description, quantity, unit_price_amount, amount, sort_order)
    values (v_inv.owner_id, v_inv.id, 'discount', coalesce(nullif(left(trim(p_discount_reason), 255), ''), 'Giảm trừ'),
            1, -p_discount_amount, -p_discount_amount, v_sort + 100);
  end if;

  update public.invoices
     set subtotal_amount = v_sub, discount_amount = p_discount_amount, total_amount = v_sub - p_discount_amount
   where id = v_inv.id;
  return v_inv.id;
end;
$$;

-- ════════════════════════════════════════════════════════════════════════════
-- §3
-- ════════════════════════════════════════════════════════════════════════════
create or replace function private.format_vnd(p_amount bigint)
returns text language sql immutable set search_path = '' as $$
  select replace(to_char(p_amount, 'FM999G999G999G999G990'), ',', '.') || ' ₫';
$$;

create or replace function private.notify_owner_payment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_no text;
  v_room text;
  v_who text;
begin
  select i.invoice_no, r.code into v_no, v_room
    from public.invoices i join public.rooms r on r.id = i.room_id
   where i.id = new.invoice_id;
  select p.full_name into v_who from public.profiles p where p.id = new.recorded_by;
  perform private.notify(new.owner_id, new.owner_id, 'owner_payment_received',
    'Phòng ' || v_room || ' đã trả ' || private.format_vnd(new.amount),
    case when new.webhook_event_id is not null and v_who is null then 'Ngân hàng báo có, đã khớp hóa đơn ' || v_no || '.'
         else coalesce(v_who, 'Hệ thống') || ' ghi nhận cho hóa đơn ' || v_no || '.' end,
    jsonb_build_object('invoiceId', new.invoice_id, 'paymentId', new.id));
  return null;
end;
$$;
-- the landlord's own entries are not news to them; an offset from the deposit moves no money in
create trigger notify_owner_payment after insert on public.payments
  for each row when (new.status = 'confirmed' and new.method <> 'deposit' and new.recorded_by is distinct from new.owner_id)
  execute function private.notify_owner_payment();

create or replace function private.notify_owner_unmatched()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.notify(new.owner_id, new.owner_id, 'transfer_needs_match',
    case when new.match_status = 'overpaid' then 'Khách chuyển dư tiền' else 'Có tiền vào chưa khớp hóa đơn' end,
    'Giao dịch ' || private.format_vnd(new.amount) || '. Mở mục Thu tiền để ghép hoặc bỏ qua.',
    jsonb_build_object('eventId', new.id));
  return null;
end;
$$;
create trigger notify_owner_unmatched after update on public.payment_webhook_events
  for each row when (
    old.processed_at is null and new.processed_at is not null and new.owner_id is not null
    and new.transfer_type = 'in' and new.match_status in ('unmatched', 'manual', 'overpaid')
  ) execute function private.notify_owner_unmatched();

-- ════════════════════════════════════════════════════════════════════════════
-- §4 floors are added on top; only empty floors at the top can go
-- ════════════════════════════════════════════════════════════════════════════
create or replace function public.update_building(p_building_id uuid, p_name text, p_code text, p_floors_count integer)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_b public.buildings;
begin
  select * into v_b from public.buildings where id = p_building_id for update;
  if not found or not private.has_owner_access(v_b.owner_id, array['OWNER', 'MANAGER']) then
    perform private.forbid();
  end if;
  if p_floors_count is null or p_floors_count < 1 or p_floors_count > 100 or coalesce(trim(p_name), '') = '' then
    raise exception 'INVALID_INPUT' using errcode = 'P0001';
  end if;
  if exists (
    select 1 from public.rooms r join public.floors f on f.id = r.floor_id
     where f.building_id = v_b.id and f.level > p_floors_count
  ) then
    raise exception 'FLOOR_HAS_ROOMS' using errcode = 'P0001';
  end if;

  delete from public.floors where building_id = v_b.id and level > p_floors_count;
  insert into public.floors (owner_id, building_id, name, level)
  select v_b.owner_id, v_b.id, 'Tầng ' || g, g from generate_series(1, p_floors_count) g
  on conflict (building_id, level) do nothing;
  update public.buildings
     set name = trim(p_name), code = upper(trim(p_code)), floors_count = p_floors_count
   where id = v_b.id;
  return v_b.id;
end;
$$;

-- ════════════════════════════════════════════════════════════════════════════
-- §5 one request per plan per day reaches the admins; pressing again is harmless
-- ════════════════════════════════════════════════════════════════════════════
create or replace function public.request_plan_change(p_plan_code text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_plan public.subscription_plans;
  v_p public.profiles;
begin
  -- has_owner_access(own id) is true for any account, so the role itself is checked
  if v_uid is null or not exists (select 1 from public.user_roles where user_id = v_uid and role = 'OWNER') then
    perform private.forbid();
  end if;
  select * into v_plan from public.subscription_plans where code = p_plan_code and is_active;
  if not found then
    raise exception 'INVALID_INPUT' using errcode = 'P0001';
  end if;
  select * into v_p from public.profiles where id = v_uid for update; -- serializes a double press
  if exists (
    select 1 from public.notifications n
     where n.owner_id = v_uid and n.type = 'plan_change_requested' and n.data ->> 'planCode' = p_plan_code
       and n.created_at > now() - interval '1 day'
  ) then
    return;
  end if;
  insert into public.notifications (owner_id, recipient_user_id, type, title, body, data, channel, status)
  select v_uid, ur.user_id, 'plan_change_requested', v_p.full_name || ' muốn đổi sang gói ' || v_plan.name,
         'Liên hệ ' || coalesce(v_p.phone, v_p.email, 'chủ nhà') || ' rồi đổi gói ở mục Chủ nhà.',
         jsonb_build_object('planCode', p_plan_code, 'ownerId', v_uid), 'in_app', 'sent'
    from public.user_roles ur where ur.role = 'SUPER_ADMIN';
end;
$$;

-- ════════════════════════════════════════════════════════════════════════════
-- §6 the platform key stays as it is; a landlord's key only ever credits that landlord's accounts and invoices
-- ════════════════════════════════════════════════════════════════════════════
create table public.sepay_connections (
  owner_id     uuid primary key references public.profiles (id) on delete cascade,
  key_hash     text not null unique check (key_hash ~ '^[0-9a-f]{64}$'),
  key_last4    text not null check (key_last4 ~ '^[A-Za-z0-9_-]{4}$'),
  created_at   timestamptz not null default now(),
  last_used_at timestamptz
);
alter table public.sepay_connections enable row level security;
revoke all on public.sepay_connections from public, anon, authenticated;
grant select (owner_id, key_last4, created_at, last_used_at) on public.sepay_connections to authenticated;
create policy sepay_connections_select on public.sepay_connections for select to authenticated
  using (owner_id = (select auth.uid()));

create or replace function public.save_sepay_key(p_key_hash text, p_last4 text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  -- has_owner_access(own id) is true for any account, so the role itself is checked
  if v_uid is null or not exists (select 1 from public.user_roles where user_id = v_uid and role = 'OWNER') then
    perform private.forbid();
  end if;
  insert into public.sepay_connections (owner_id, key_hash, key_last4) values (v_uid, p_key_hash, p_last4)
  on conflict (owner_id) do update
    set key_hash = excluded.key_hash, key_last4 = excluded.key_last4, created_at = now(), last_used_at = null;
end;
$$;

create or replace function public.delete_sepay_key()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.sepay_connections where owner_id = (select auth.uid());
end;
$$;

-- webhook only: whose key is this?
create or replace function public.use_sepay_key(p_key_hash text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner uuid;
begin
  if not private.is_service_role() then
    perform private.forbid();
  end if;
  update public.sepay_connections set last_used_at = now() where key_hash = p_key_hash returning owner_id into v_owner;
  return v_owner;
end;
$$;

-- ════════════════════════════════════════════════════════════════════════════
-- §7 true once bank notices really arrive for this landlord (a transfer seen in the last 60 days)
-- ════════════════════════════════════════════════════════════════════════════
create or replace function public.owner_auto_match(p_owner_id uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select (
      private.has_owner_access(p_owner_id, array['OWNER', 'MANAGER'])
      or exists (select 1 from public.tenants t where t.owner_id = p_owner_id and t.user_id = (select auth.uid()))
    ) and exists (
      select 1 from public.payment_webhook_events e
       where e.owner_id = p_owner_id and e.received_at > now() - interval '60 days'
    );
$$;

revoke all on function private.format_vnd(bigint), private.notify_owner_payment(), private.notify_owner_unmatched()
  from public, anon, authenticated;
revoke all on function
  public.update_draft_invoice(uuid, jsonb, bigint, text), public.update_building(uuid, text, text, integer),
  public.request_plan_change(text), public.save_sepay_key(text, text), public.delete_sepay_key(),
  public.use_sepay_key(text), public.owner_auto_match(uuid)
  from public, anon, authenticated;
grant execute on function
  public.update_draft_invoice(uuid, jsonb, bigint, text), public.update_building(uuid, text, text, integer),
  public.request_plan_change(text), public.save_sepay_key(text, text), public.delete_sepay_key(),
  public.owner_auto_match(uuid)
  to authenticated;
grant execute on function public.use_sepay_key(text) to service_role;

-- Rollback: drop the triggers notify_owner_payment / notify_owner_unmatched, the functions of §2–§7 and
--   table public.sepay_connections; restore public.apply_payment() from 20261227000100.
