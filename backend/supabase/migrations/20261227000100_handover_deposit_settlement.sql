-- Homi — 20261227000100: biên bản bàn giao (ảnh + chữ ký) và quyết toán cọc (B-M7)
--
--   handover_reports     Biên bản nhận phòng / trả phòng của một hợp đồng (mỗi loại tối đa 1). Nháp sửa được; ký xong → khóa.
--   handover_items       Từng thiết bị trong biên bản: tình trạng, số hỏng/thiếu, tiền đền bù, ≤ 3 ảnh.
--   deposit_settlements  Quyết toán cọc khi hợp đồng đã chấm dứt: cọc trừ nợ hóa đơn (payments method 'deposit'),
--                        trừ đền bù, còn lại hoàn cho người thuê. Mỗi hợp đồng một lần, không sửa/xóa.
--   handover-files       Bucket private cho ảnh + chữ ký: {owner_id}/{report_id}/{uuid}.{ext}. Không update/delete.
--
-- WHY: hôm nay cọc chỉ được lưu; "Trả phòng" hiện số hoàn cọc tạm tính, không bằng chứng, không đóng sổ hóa đơn.
-- Money still moves only inside private.apply_payment_core(); public.apply_payment keeps refusing method 'deposit'
-- and now also the 'deposit:' idempotency keys, so only settle_deposit() can create those payments, and
-- reverse_payment() refuses to reverse them.
--
-- Rollback: drop function public.settle_deposit(uuid, text, text); drop function public.complete_handover_report(uuid, text, text, text);
--   drop function public.save_handover_report(uuid, text, jsonb, text); drop table public.deposit_settlements, public.handover_items,
--   public.handover_reports; drop the four handover_files_* storage policies and private.can_read_handover_object(text),
--   private.can_write_handover_object(text); restore public.reverse_payment from 20261218000100
--   and public.apply_payment from 20261216000100; restore the payments
--   method check to ('bank_transfer', 'cash', 'other') after confirming no 'deposit' rows exist.

-- ── payments.method gains 'deposit' ─────────────────────────────────────────────────────────────────────
alter table public.payments drop constraint if exists payments_method_check;
alter table public.payments add constraint payments_method_check
  check (method in ('bank_transfer', 'cash', 'other', 'deposit'));

-- ── tables ──────────────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.handover_reports (
  id                     uuid primary key default gen_random_uuid(),
  owner_id               uuid not null,
  contract_id            uuid not null,
  room_id                uuid not null,
  kind                   text not null check (kind in ('move_in', 'move_out')),
  status                 text not null default 'draft' check (status in ('draft', 'completed')),
  note                   text check (note is null or char_length(note) <= 2000),
  tenant_signed_name     text check (tenant_signed_name is null or char_length(tenant_signed_name) between 2 and 120),
  tenant_signature_path  text,
  owner_signature_path   text,
  created_by             uuid references public.profiles (id) on delete set null,
  completed_by           uuid references public.profiles (id) on delete set null,
  completed_at           timestamptz,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now(),
  unique (owner_id, id),
  unique (contract_id, kind),
  foreign key (owner_id, contract_id) references public.rental_contracts (owner_id, id) on delete restrict,
  foreign key (owner_id, room_id) references public.rooms (owner_id, id) on delete restrict,
  check (
    status = 'draft'
    or (tenant_signed_name is not null and tenant_signature_path is not null
        and owner_signature_path is not null and completed_at is not null)
  )
);
create index if not exists handover_reports_room_idx on public.handover_reports (owner_id, room_id);

create table if not exists public.handover_items (
  id                        uuid primary key default gen_random_uuid(),
  owner_id                  uuid not null,
  report_id                 uuid not null,
  asset_id                  uuid references public.room_assets (id) on delete set null,
  name                      text not null check (char_length(trim(name)) between 1 and 120),
  quantity                  integer not null check (quantity between 1 and 999),
  condition                 text not null check (condition in ('good', 'needs_maintenance', 'broken')),
  unit_compensation_amount  bigint not null default 0 check (unit_compensation_amount between 0 and 1000000000),
  damaged_quantity          integer not null default 0 check (damaged_quantity >= 0 and damaged_quantity <= quantity),
  charge_amount             bigint not null default 0 check (charge_amount between 0 and 10000000000),
  note                      text check (note is null or char_length(note) <= 500),
  photo_paths               text[] not null default '{}' check (cardinality(photo_paths) <= 3),
  sort_order                integer not null default 0,
  created_at                timestamptz not null default now(),
  unique (owner_id, id),
  foreign key (owner_id, report_id) references public.handover_reports (owner_id, id) on delete cascade
);
create index if not exists handover_items_report_idx on public.handover_items (report_id, sort_order);

create table if not exists public.deposit_settlements (
  id                     uuid primary key default gen_random_uuid(),
  owner_id               uuid not null,
  contract_id            uuid not null unique,
  room_id                uuid not null,
  move_out_report_id     uuid not null,
  deposit_amount         bigint not null check (deposit_amount >= 0),
  debt_offset_amount     bigint not null check (debt_offset_amount >= 0),
  damage_amount          bigint not null check (damage_amount >= 0),
  damage_covered_amount  bigint not null check (damage_covered_amount >= 0),
  refund_amount          bigint not null check (refund_amount >= 0),
  damage_unpaid_amount   bigint not null check (damage_unpaid_amount >= 0),
  refund_method          text check (refund_method is null or refund_method in ('cash', 'bank_transfer')),
  note                   text check (note is null or char_length(note) <= 1000),
  settled_by             uuid references public.profiles (id) on delete set null,
  settled_at             timestamptz not null default now(),
  unique (owner_id, id),
  foreign key (owner_id, contract_id) references public.rental_contracts (owner_id, id) on delete restrict,
  foreign key (owner_id, room_id) references public.rooms (owner_id, id) on delete restrict,
  foreign key (owner_id, move_out_report_id) references public.handover_reports (owner_id, id) on delete restrict,
  check (debt_offset_amount + damage_covered_amount + refund_amount = deposit_amount),
  check (damage_covered_amount + damage_unpaid_amount = damage_amount),
  check (refund_amount = 0 or refund_method is not null)
);
create index if not exists deposit_settlements_owner_idx on public.deposit_settlements (owner_id, settled_at);

drop trigger if exists set_updated_at on public.handover_reports;
create trigger set_updated_at before update on public.handover_reports
  for each row execute function private.set_updated_at();

-- ── RLS: owner side by room access, renter by their own contracts; every write through the functions below ──
alter table public.handover_reports enable row level security;
alter table public.handover_items enable row level security;
alter table public.deposit_settlements enable row level security;

drop policy if exists handover_reports_select on public.handover_reports;
create policy handover_reports_select on public.handover_reports for select to authenticated
  using (private.can_access_room(owner_id, room_id) or contract_id in (select private.my_contract_ids()));

drop policy if exists handover_items_select on public.handover_items;
create policy handover_items_select on public.handover_items for select to authenticated
  using (exists (select 1 from public.handover_reports r where r.id = report_id));

drop policy if exists deposit_settlements_select on public.deposit_settlements;
create policy deposit_settlements_select on public.deposit_settlements for select to authenticated
  using (private.can_access_room(owner_id, room_id) or contract_id in (select private.my_contract_ids()));

revoke insert, update, delete, truncate on public.handover_reports, public.handover_items, public.deposit_settlements
  from public, anon, authenticated;
grant select on public.handover_reports, public.handover_items, public.deposit_settlements to authenticated;
grant all on public.handover_reports, public.handover_items, public.deposit_settlements to service_role;

drop trigger if exists audit on public.handover_reports;
create trigger audit after insert or update or delete on public.handover_reports
  for each row execute function private.audit_row();
drop trigger if exists audit on public.handover_items;
create trigger audit after insert or update or delete on public.handover_items
  for each row execute function private.audit_row();
drop trigger if exists audit on public.deposit_settlements;
create trigger audit after insert or update or delete on public.deposit_settlements
  for each row execute function private.audit_row();

-- ── storage: handover-files ─────────────────────────────────────────────────────────────────────────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('handover-files', 'handover-files', false, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'image/heic'])
on conflict (id) do nothing;

-- readable by the owner side, or by a renter of the report's contract
create or replace function private.can_read_handover_object(p_name text)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select private.has_owner_access(private.object_owner(p_name))
      or exists (
        select 1 from public.handover_reports r
         where r.id = private.try_uuid((storage.foldername(p_name))[2])
           and r.owner_id = private.object_owner(p_name)
           and r.contract_id in (select private.my_contract_ids())
      );
$$;

-- written only by OWNER/MANAGER, only into a report that is still a draft
create or replace function private.can_write_handover_object(p_name text)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select private.has_owner_access(private.object_owner(p_name), array['OWNER', 'MANAGER'])
     and exists (
       select 1 from public.handover_reports r
        where r.id = private.try_uuid((storage.foldername(p_name))[2])
          and r.owner_id = private.object_owner(p_name)
          and r.status = 'draft'
     );
$$;
revoke all on function private.can_read_handover_object(text) from public, anon;
revoke all on function private.can_write_handover_object(text) from public, anon;
grant execute on function private.can_read_handover_object(text) to authenticated;
grant execute on function private.can_write_handover_object(text) to authenticated;

drop policy if exists handover_files_select on storage.objects;
create policy handover_files_select on storage.objects for select to authenticated
  using (bucket_id = 'handover-files' and private.can_read_handover_object(name));
drop policy if exists handover_files_insert on storage.objects;
create policy handover_files_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'handover-files' and private.can_write_handover_object(name));

-- a file path a report may reference: <owner>/<report>/<uuid>.<image ext>
create or replace function private.valid_handover_path(p_owner uuid, p_report uuid, p_path text, p_png_only boolean default false)
returns boolean
language sql immutable
set search_path = ''
as $$
  select p_path is not null
     and p_path ~ ('^' || p_owner::text || '/' || p_report::text || '/[0-9a-f-]{36}\.'
                   || case when p_png_only then 'png' else '(jpg|jpeg|png|webp|heic)' end || '$');
$$;
revoke all on function private.valid_handover_path(uuid, uuid, text, boolean) from public, anon, authenticated;

-- ── save_handover_report: create or overwrite a DRAFT ───────────────────────────────────────────────────
create or replace function public.save_handover_report(
  p_contract_id uuid, p_kind text, p_items jsonb, p_note text default null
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

  select * into v_report from public.handover_reports
   where contract_id = p_contract_id and kind = p_kind for update;
  if found then
    if v_report.status = 'completed' then
      raise exception 'HANDOVER_LOCKED' using errcode = 'P0001';
    end if;
    update public.handover_reports set note = nullif(trim(coalesce(p_note, '')), '') where id = v_report.id;
    delete from public.handover_items where report_id = v_report.id;
  else
    insert into public.handover_reports (owner_id, contract_id, room_id, kind, note, created_by)
    values (v_c.owner_id, v_c.id, v_c.room_id, p_kind, nullif(trim(coalesce(p_note, '')), ''), (select auth.uid()))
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

-- ── complete_handover_report: both signatures → locked ──────────────────────────────────────────────────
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

-- ── settle_deposit: deposit pays open invoices, then damages; the rest is the refund ────────────────────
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

revoke all on function public.save_handover_report(uuid, text, jsonb, text) from public, anon;
revoke all on function public.complete_handover_report(uuid, text, text, text) from public, anon;
revoke all on function public.settle_deposit(uuid, text, text) from public, anon;
grant execute on function public.save_handover_report(uuid, text, jsonb, text) to authenticated, service_role;
grant execute on function public.complete_handover_report(uuid, text, text, text) to authenticated, service_role;
grant execute on function public.settle_deposit(uuid, text, text) to authenticated, service_role;


-- ── apply_payment: same as 20261216000100, plus the reserved 'deposit:' idempotency keys ────────────────
-- (create or replace keeps the existing grants)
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

  return private.apply_payment_core(
    p_invoice_id, p_amount, p_method, p_paid_at, p_webhook_event_id, p_idempotency_key, p_notes, p_reference
  );
end;
$$;

-- ── reverse_payment: a deposit offset belongs to its settlement and cannot be reversed ──────────────────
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
  if v_pay.method = 'deposit' then
    raise exception 'DEPOSIT_OFFSET_LOCKED' using errcode = 'P0001';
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

  if v_pay.webhook_event_id is not null then
    update public.payment_webhook_events
       set match_status = 'manual', matched_invoice_id = null, error = 'PAYMENT_REVERSED', processed_at = now()
     where id = v_pay.webhook_event_id;
  end if;
  return p_payment_id;
end;
$$;
