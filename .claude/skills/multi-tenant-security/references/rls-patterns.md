# RLS Patterns — SmartHost AI

Mẫu SQL chuẩn cho mô hình cách ly theo `owner_id`. Copy vào `backend/supabase/migrations/<ts>_<name>.sql`.
Tên hàm/policy thật: xem migration hiện có — nếu khác mẫu này, migration thắng và cập nhật file này.
Hành vi phiên bản cụ thể: xác minh với tài liệu chính thức Supabase "Row Level Security".

## 1. Helper functions (schema `private`)
```sql
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

create or replace function private.is_super_admin()
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.user_roles ur
                 where ur.user_id = (select auth.uid()) and ur.role = 'SUPER_ADMIN');
$$;

-- OWNER (owner_id = chính mình) hoặc nhân viên active có vai trò thuộc p_roles
create or replace function private.has_owner_access(p_owner_id uuid, p_roles text[] default array['OWNER','MANAGER','STAFF'])
returns boolean language sql stable security definer set search_path = ''
as $$
  select ('OWNER' = any (p_roles) and p_owner_id = (select auth.uid()))
      or exists (select 1 from public.employees e
                 where e.owner_id = p_owner_id
                   and e.user_id = (select auth.uid())
                   and e.status = 'active'
                   and e.role = any (p_roles));
$$;

-- OWNER: mọi khu; MANAGER/STAFF: chỉ khu được gán trong employee_assignments
create or replace function private.can_access_property(p_owner_id uuid, p_property_id uuid,
                                                       p_roles text[] default array['OWNER','MANAGER','STAFF'])
returns boolean language sql stable security definer set search_path = ''
as $$
  select ('OWNER' = any (p_roles) and p_owner_id = (select auth.uid()))
      or exists (select 1 from public.employees e
                 join public.employee_assignments a on a.employee_id = e.id
                 where e.owner_id = p_owner_id
                   and e.user_id = (select auth.uid())
                   and e.status = 'active'
                   and e.role = any (p_roles)
                   and a.property_id = p_property_id);
$$;

-- tenants.id của người dùng hiện tại (TENANT)
create or replace function private.my_tenant_ids()
returns setof uuid language sql stable security definer set search_path = ''
as $$
  select t.id from public.tenants t where t.user_id = (select auth.uid());
$$;

-- hợp đồng mà người dùng hiện tại là người thuê
create or replace function private.my_contract_ids()
returns setof uuid language sql stable security definer set search_path = ''
as $$
  select ct.contract_id from public.contract_tenants ct
  where ct.tenant_id in (select private.my_tenant_ids());
$$;

revoke execute on all functions in schema private from public, anon;
grant execute on all functions in schema private to authenticated;
```
Hàm `security definer` đọc `employees`/`tenants` mà không bị RLS của chính các bảng đó chặn → tránh đệ quy policy.
Không đặt các hàm này trong `public` (sẽ bị gọi qua RPC).

## 2. Composite FK chống lệch chủ
```sql
alter table public.properties add constraint properties_owner_id_id_key unique (owner_id, id);
alter table public.buildings
  add constraint buildings_property_fk
  foreign key (owner_id, property_id) references public.properties (owner_id, id);
```
Tòa nhà không thể trỏ sang khu trọ của chủ khác, kể cả khi code dùng admin client.

## 3. Policy mẫu theo lệnh — bảng `rooms`
```sql
alter table public.rooms enable row level security;

create policy "rooms: staff side select" on public.rooms
  for select to authenticated
  using (private.can_access_property(owner_id, property_id));

create policy "rooms: tenant select own" on public.rooms
  for select to authenticated
  using (id in (select c.room_id from public.rental_contracts c
                where c.id in (select private.my_contract_ids())));

create policy "rooms: manage insert" on public.rooms
  for insert to authenticated
  with check (private.can_access_property(owner_id, property_id, array['OWNER','MANAGER']));

create policy "rooms: manage update" on public.rooms
  for update to authenticated
  using (private.can_access_property(owner_id, property_id, array['OWNER','MANAGER']))
  with check (private.can_access_property(owner_id, property_id, array['OWNER','MANAGER']));

create policy "rooms: owner delete" on public.rooms
  for delete to authenticated
  using (owner_id = (select auth.uid()));
```
Nhiều policy permissive cùng lệnh được OR với nhau — cẩn thận khi thêm policy "rộng".
`rooms.status = 'occupied'` chỉ do hàm tạo hợp đồng đặt — không mở cho client.

## 4. Bảng tài chính — `invoices`, `payments`
```sql
alter table public.invoices enable row level security;

create policy "invoices: staff side select" on public.invoices
  for select to authenticated
  using (exists (select 1 from public.rooms r
                 where r.id = invoices.room_id
                   and private.can_access_property(r.owner_id, r.property_id)));

create policy "invoices: tenant select own" on public.invoices
  for select to authenticated
  using (contract_id in (select private.my_contract_ids()) and status <> 'draft');

create policy "invoices: finance insert draft" on public.invoices
  for insert to authenticated
  with check (private.has_owner_access(owner_id, array['OWNER','MANAGER']) and status = 'draft');

create policy "invoices: finance update draft" on public.invoices
  for update to authenticated
  using (private.has_owner_access(owner_id, array['OWNER','MANAGER']) and status = 'draft')
  with check (private.has_owner_access(owner_id, array['OWNER','MANAGER']));
-- KHÔNG có policy delete. issue/void/apply_payment đi qua hàm DB có kiểm tra quyền bên trong.

alter table public.payments enable row level security;
create policy "payments: finance select" on public.payments
  for select to authenticated
  using (private.has_owner_access(owner_id, array['OWNER','MANAGER']));
create policy "payments: tenant select own" on public.payments
  for select to authenticated
  using (invoice_id in (select i.id from public.invoices i
                        where i.contract_id in (select private.my_contract_ids())));
-- Không có insert/update/delete policy: ghi qua public.apply_payment()/reverse_payment()
-- (tự kiểm tra has_owner_access bên trong, hoặc chỉ gọi từ admin client trong webhook).

alter table public.payment_webhook_events enable row level security;
create policy "webhook events: owner select" on public.payment_webhook_events
  for select to authenticated
  using (owner_id is not null and private.has_owner_access(owner_id, array['OWNER','MANAGER']));
-- Ghi chỉ bằng admin client trong route webhook.
```
Hàm `apply_payment` gọi được qua RPC → phải kiểm tra `private.has_owner_access(v_inv.owner_id, array['OWNER','MANAGER'])`
khi `auth.uid()` không null và `raise exception 'FORBIDDEN' using errcode = '42501'` nếu sai.

## 5. `audit_logs` (append-only)
```sql
alter table public.audit_logs enable row level security;
create policy "audit: owner select" on public.audit_logs
  for select to authenticated
  using ((owner_id is not null and owner_id = (select auth.uid())) or private.is_super_admin());
-- Không insert/update/delete policy; ghi qua trigger/hàm security definer.
revoke update, delete, truncate on public.audit_logs from authenticated, anon;
```

## 6. Views
```sql
create view public.invoice_summaries
with (security_invoker = true) as
select i.owner_id, i.id, i.invoice_no, i.period, i.total_amount, i.paid_amount, i.status, r.code as room_code
from public.invoices i join public.rooms r on r.id = i.room_id;
```

## 7. Storage policies (`storage.objects`)
Path: `{owner_id}/{entity}/{uuid}.{ext}`. Bucket private. Tên bucket thật: theo migration.
```sql
create policy "meter photos: staff side read" on storage.objects
  for select to authenticated
  using (bucket_id = 'meter-photos'
         and private.has_owner_access(((storage.foldername(name))[1])::uuid));

create policy "meter photos: fieldwork upload" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'meter-photos'
              and private.has_owner_access(((storage.foldername(name))[1])::uuid,
                                           array['OWNER','MANAGER','STAFF']));

create policy "tenant documents: managers read" on storage.objects
  for select to authenticated
  using (bucket_id = 'tenant-documents'
         and private.has_owner_access(((storage.foldername(name))[1])::uuid, array['OWNER','MANAGER']));
```
Cast `::uuid` lỗi nếu segment không phải uuid → request bị từ chối (an toàn), nhưng validate path ở server trước
để báo lỗi rõ. TENANT đọc file của mình bằng signed URL do server tạo sau khi kiểm tra quyền.

## 8. Admin client (secret key) — quy tắc
1. Chỉ import admin client từ: `frontend/web/src/app/api/webhooks/**`, `frontend/web/src/app/api/cron/**`, và
   `@smarthost/api-client/server` (chỉ dùng phía server).
2. Mọi query: `.eq('owner_id', ownerId)` tường minh; `ownerId` lấy từ dữ liệu đáng tin (tài khoản nhận tiền → chủ), không từ request.
3. Ghi `audit_logs` với `actor_id = null` và `action` mô tả hệ thống (`system.sepay.payment_applied`).
4. Không trả trực tiếp kết quả query admin cho người dùng.
5. ESLint `no-restricted-imports` chặn admin client trong component/page.

## 9. Kiểm tra tự động (kỳ vọng 0 dòng)
```sql
-- bảng public chưa bật RLS
select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity;

-- view public không security_invoker
select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind = 'v'
  and not coalesce(c.reloptions @> array['security_invoker=true'], false);

-- hàm security definer nằm ngoài private (trừ hàm có chủ đích như apply_payment, cần review thủ công)
select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where p.prosecdef and n.nspname = 'public';
```
Repo có `npm run db:validate` (PGlite) chạy migration + kiểm tra cơ bản không cần Docker.

## 10. Cross-owner test (pgTAP)
```sql
-- backend/supabase/tests/rls_rooms.test.sql   (chạy: npx supabase test db — cần Docker)
begin;
select plan(4);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'a@test.local'),
  ('00000000-0000-0000-0000-0000000000b1', 'b@test.local');
-- profiles/user_roles có thể được trigger tạo — kiểm tra migration
insert into public.properties (id, owner_id, name, address, province) values
  ('00000000-0000-0000-0000-0000000000f2', '00000000-0000-0000-0000-0000000000b1', 'Nhà B', 'HN', 'Hà Nội');
-- (thêm building/floor theo migration) …

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);

select is_empty($$ select * from public.properties where owner_id = '00000000-0000-0000-0000-0000000000b1' $$,
  'Chủ A không thấy khu trọ của chủ B');

select throws_ok($$ insert into public.properties (owner_id, name, address, province)
  values ('00000000-0000-0000-0000-0000000000b1', 'X', 'Y', 'Z') $$,
  '42501', null, 'Chủ A không insert được với owner_id của chủ B');

select is_empty($$ update public.properties set name = 'HACK'
  where owner_id = '00000000-0000-0000-0000-0000000000b1' returning id $$,
  'Chủ A không update được khu trọ chủ B');

reset role;
set local role anon;
select is_empty($$ select * from public.properties $$, 'anon không đọc được properties');

select * from finish();
rollback;
```
Bổ sung test: TENANT A không thấy hóa đơn TENANT B; STAFF không có `employee_assignments` → danh sách rỗng;
nhân viên `disabled` mất quyền.
