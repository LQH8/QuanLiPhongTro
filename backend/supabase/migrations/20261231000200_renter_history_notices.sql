-- Homi — 20261231000200: renter history, notices for everyone in the room, repair photos
-- docs/DATABASE_DESIGN.md · skill multi-tenant-security
--
-- §1 my_contract_rooms()          names of the rooms on my contracts, ended ones included (not the live room row)
-- §2 my_room_periods()            my own meter readings stay readable after the contract ended
-- §3 repair photos                a renter opens the photos of their own requests only (was: every photo of the room)
-- §4 notices to co-tenants        invoice, payment, document and annex notices also reach the other people in the room
-- §5 repair progress              the renter who reported a repair is told when it moves
-- §6 remind_due_invoices()        daily: due within 2 days / just overdue, once per invoice and person

-- ════════════════════════════════════════════════════════════════════════════
-- §1 rooms_select covers active contracts only, so an ended contract showed no room name. The live row also says who
--    is there now (status, price, note), hence a function with names only instead of a wider policy.
-- ════════════════════════════════════════════════════════════════════════════
create or replace function public.my_contract_rooms()
returns table (room_id uuid, room_code text, property_name text, building_name text, floor_name text)
language sql stable security definer
set search_path = ''
as $$
  select distinct r.id, r.code, p.name, b.name, f.name
  from public.rental_contracts c
  join public.rooms r on r.id = c.room_id
  join public.properties p on p.id = r.property_id
  join public.buildings b on b.id = r.building_id
  left join public.floors f on f.id = r.floor_id
  where c.id in (select private.my_contract_ids()) and c.status <> 'draft';
$$;
revoke all on function public.my_contract_rooms() from public, anon;
grant execute on function public.my_contract_rooms() to authenticated;

-- ════════════════════════════════════════════════════════════════════════════
-- §2 same windows as 20261230000100, without "a room I live in now"
-- ════════════════════════════════════════════════════════════════════════════
create or replace function private.my_room_periods()
returns table (room_id uuid, from_period date, to_date date)
language sql stable security definer
set search_path = ''
as $$
  select c.room_id,
         date_trunc('month', c.start_date::timestamp)::date,
         coalesce(ct.left_at, case when c.status = 'active' then 'infinity'::date else c.end_date end)
  from public.rental_contracts c
  join public.contract_tenants ct on ct.contract_id = c.id
  join public.tenants t on t.id = ct.tenant_id
  where t.user_id = (select auth.uid())
    and c.status <> 'draft';
$$;

-- ════════════════════════════════════════════════════════════════════════════
-- §3 maintenance-photos: {owner_id}/{room_id}/{file}
-- ════════════════════════════════════════════════════════════════════════════
create or replace function private.is_my_repair_photo(p_name text)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.maintenance_requests m
     where m.room_id = private.object_room(p_name)
       and p_name = any (m.photo_paths)
       and (m.reported_by = (select auth.uid()) or m.tenant_id in (select private.my_tenant_ids()))
  );
$$;
revoke all on function private.is_my_repair_photo(text) from public, anon;
grant execute on function private.is_my_repair_photo(text) to authenticated, service_role;

drop policy if exists maintenance_photos_select on storage.objects;
create policy maintenance_photos_select on storage.objects for select to authenticated
  using (
    bucket_id = 'maintenance-photos'
    and (
      private.has_owner_access(private.object_owner(name), array['OWNER', 'MANAGER'])
      or private.object_room(name) = any ((select private.staff_room_ids())::uuid[])
      or private.is_my_repair_photo(name)
    )
  );

-- ════════════════════════════════════════════════════════════════════════════
-- §4 The existing functions notify the primary renter. Triggers add the other current occupants, also when the primary
--    renter has no account.
-- ════════════════════════════════════════════════════════════════════════════
create or replace function private.notify_cotenants(p_contract_id uuid, p_type text, p_title text, p_body text, p_data jsonb)
returns void
language sql volatile security definer
set search_path = ''
as $$
  insert into public.notifications (owner_id, recipient_user_id, type, title, body, data, channel, status)
  select distinct c.owner_id, t.user_id, p_type, p_title, p_body, p_data, 'in_app', 'sent'
  from public.rental_contracts c
  join public.contract_tenants ct on ct.contract_id = c.id and ct.left_at is null and ct.tenant_id <> c.primary_tenant_id
  join public.tenants t on t.id = ct.tenant_id
  where c.id = p_contract_id
    and t.user_id is not null
    and t.user_id is distinct from (select p.user_id from public.tenants p where p.id = c.primary_tenant_id);
$$;

create or replace function private.notify_cotenants_row()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_inv public.invoices;
  v_no text;
begin
  if tg_table_name = 'invoices' then
    perform private.notify_cotenants(new.contract_id, 'invoice_issued', 'Có hóa đơn mới',
      'Hóa đơn ' || new.invoice_no || ' đã được phát hành. Hạn thanh toán ' || to_char(new.due_date, 'DD/MM/YYYY') || '.',
      jsonb_build_object('invoiceId', new.id));
  elsif tg_table_name = 'payments' then
    select * into v_inv from public.invoices where id = new.invoice_id;
    perform private.notify_cotenants(v_inv.contract_id, 'payment_received', 'Đã nhận thanh toán',
      'Đã ghi nhận ' || to_char(new.amount, 'FM999G999G999G999') || ' đ cho hóa đơn ' || v_inv.invoice_no || '.',
      jsonb_build_object('invoiceId', v_inv.id, 'paymentId', new.id));
  elsif tg_table_name = 'contract_documents' then
    select contract_no into v_no from public.rental_contracts where id = new.contract_id;
    perform private.notify_cotenants(new.contract_id, 'contract_document_issued', 'Có văn bản hợp đồng mới',
      'Hợp đồng ' || v_no || ': mở mục Hợp đồng để đọc.',
      jsonb_build_object('contractId', new.contract_id, 'documentId', new.id));
  elsif tg_table_name = 'contract_amendments' then
    select contract_no into v_no from public.rental_contracts where id = new.contract_id;
    perform private.notify_cotenants(new.contract_id, 'contract_amendment_proposed', 'Phụ lục gia hạn hợp đồng',
      'Chủ nhà đề nghị gia hạn hợp đồng ' || v_no || ' đến ' || to_char(new.new_end_date, 'DD/MM/YYYY') || '. Người đứng tên hợp đồng sẽ trả lời.',
      jsonb_build_object('contractId', new.contract_id, 'amendmentId', new.id));
  end if;
  return null;
end;
$$;
drop trigger if exists notify_cotenants on public.invoices;
create trigger notify_cotenants after update of status on public.invoices
  for each row when (old.status = 'draft' and new.status in ('issued', 'paid')) execute function private.notify_cotenants_row();
drop trigger if exists notify_cotenants on public.payments;
create trigger notify_cotenants after insert on public.payments
  for each row when (new.status = 'confirmed') execute function private.notify_cotenants_row();
drop trigger if exists notify_cotenants on public.contract_documents;
create trigger notify_cotenants after insert on public.contract_documents
  for each row execute function private.notify_cotenants_row();
drop trigger if exists notify_cotenants on public.contract_amendments;
create trigger notify_cotenants after insert on public.contract_amendments
  for each row execute function private.notify_cotenants_row();

-- ════════════════════════════════════════════════════════════════════════════
-- §5 repair progress → the renter who reported it
-- ════════════════════════════════════════════════════════════════════════════
create or replace function private.notify_repair_progress()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid;
begin
  select t.user_id into v_user from public.tenants t where t.id = new.tenant_id;
  if v_user is not null and v_user is distinct from (select auth.uid()) then
    perform private.notify(new.owner_id, v_user, 'maintenance_update',
      case when new.status = old.status then 'Có ghi chú mới về sửa chữa'
           else case new.status
             when 'assigned' then 'Yêu cầu sửa chữa đã được phân công'
             when 'in_progress' then 'Đang sửa'
             when 'resolved' then 'Đã sửa xong'
             when 'closed' then 'Yêu cầu sửa chữa đã đóng'
             when 'cancelled' then 'Yêu cầu sửa chữa đã hủy'
             else 'Yêu cầu sửa chữa được mở lại' end
      end,
      new.title || case when new.status = 'resolved' then '. Bạn có thể đánh giá trong mục Sửa chữa.' else '' end,
      jsonb_build_object('requestId', new.id));
  end if;
  return null;
end;
$$;
drop trigger if exists notify_repair_progress on public.maintenance_requests;
create trigger notify_repair_progress after update of status, resolution_note on public.maintenance_requests
  for each row when (
    new.tenant_id is not null
    and (new.status <> old.status or (new.resolution_note is distinct from old.resolution_note and new.resolution_note is not null))
  ) execute function private.notify_repair_progress();

-- ════════════════════════════════════════════════════════════════════════════
-- §6 reminders (daily cron, after mark_overdue_invoices). One "due soon" and one "overdue" per invoice and person; only
--    invoices that became overdue in the last 7 days, so the first run does not send old debts to everyone.
-- ════════════════════════════════════════════════════════════════════════════
create or replace function public.remind_due_invoices()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := private.today_vn();
  v_count integer;
begin
  if not private.is_service_role() then
    perform private.forbid();
  end if;
  insert into public.notifications (owner_id, recipient_user_id, type, title, body, data, channel, status)
  select distinct x.owner_id, x.user_id, x.kind,
         case x.kind when 'invoice_overdue' then 'Hóa đơn đã quá hạn' else 'Sắp đến hạn đóng tiền' end,
         'Hóa đơn ' || x.invoice_no || ' còn ' || to_char(x.remaining, 'FM999G999G999G999') || ' đ, hạn ' || to_char(x.due_date, 'DD/MM/YYYY') || '.',
         jsonb_build_object('invoiceId', x.id), 'in_app', 'sent'
  from (
    select i.id, i.owner_id, i.invoice_no, i.due_date, i.total_amount - i.paid_amount as remaining, t.user_id,
           case when i.due_date < v_today then 'invoice_overdue' else 'invoice_due_soon' end as kind
    from public.invoices i
    join public.profiles o on o.id = i.owner_id and o.locked_at is null
    join public.contract_tenants ct on ct.contract_id = i.contract_id and (ct.left_at is null or ct.tenant_id = i.tenant_id)
    join public.tenants t on t.id = ct.tenant_id and t.user_id is not null
    where i.status in ('issued', 'partially_paid', 'overdue')
      and i.total_amount > i.paid_amount
      and i.due_date between v_today - 7 and v_today + 2
  ) x
  where not exists (
    select 1 from public.notifications n
     where n.recipient_user_id = x.user_id and n.type = x.kind and n.data ->> 'invoiceId' = x.id::text
  );
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke all on function private.notify_cotenants(uuid, text, text, text, jsonb), private.notify_cotenants_row(), private.notify_repair_progress()
  from public, anon, authenticated;
revoke all on function public.remind_due_invoices() from public, anon, authenticated;
grant execute on function public.remind_due_invoices() to service_role;

-- Rollback: drop triggers notify_cotenants (invoices, payments, contract_documents, contract_amendments) and
--   notify_repair_progress; drop functions private.notify_cotenants_row(), private.notify_cotenants, private.notify_repair_progress(),
--   public.remind_due_invoices(), public.my_contract_rooms(); restore maintenance_photos_select (20261208000300), then drop
--   private.is_my_repair_photo; restore private.my_room_periods (20261230000100).
