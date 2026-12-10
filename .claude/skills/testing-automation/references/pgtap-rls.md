# pgTAP — RLS, Constraint, Idempotency

Chạy: `supabase test db` (local, cần `supabase start`). File đặt trong `backend/supabase/tests/database/*.test.sql`.
Mỗi file: `begin; select plan(n); ... select * from finish(); rollback;` → không để lại dữ liệu.

## Giả lập người dùng đăng nhập
```sql
-- Helper đặt trong file test (hoặc tách thành backend/supabase/tests/database/00_helpers.sql nếu chạy theo thứ tự tên file).
-- Mô phỏng JWT của Supabase: role authenticated + claim sub.
create or replace function tests_login_as(p_user uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;

create or replace function tests_logout() returns void language plpgsql as $$
begin
  execute 'reset role';
  perform set_config('request.jwt.claims', null, true);
end $$;
```
Có thư viện cộng đồng (`supabase_test_helpers` của basejump) cung cấp `tests.create_supabase_user`, `tests.authenticate_as`
— tùy chọn, xác minh phiên bản trước khi dùng.

Seed dữ liệu khi đang là `postgres` (bỏ qua RLS), **sau đó** mới `tests_login_as()` để kiểm.
Tạo user test: insert vào `auth.users (id, email)` với UUID cố định trong file (chỉ chạy được ở DB local).

## Mẫu: cách ly dữ liệu chủ nhà cho `invoices`
```sql
begin;
select plan(6);

-- Seed: chủ nhà A, chủ nhà B, user A (owner A), user B (owner B), 1 hóa đơn mỗi chủ nhà
\set uA '''00000000-0000-0000-0000-00000000000a'''
\set uB '''00000000-0000-0000-0000-00000000000b'''
-- ... insert auth.users (owner A, owner B, tenant), user_roles, employees, properties, buildings, rooms, tenants, rental_contracts, invoices ...

select tests_login_as(:uA);
select is((select count(*)::int from invoices), 1, 'owner A chỉ thấy hóa đơn của chủ nhà A');
select is_empty($$ select 1 from invoices where owner_id = '00000000-0000-0000-0000-00000000000b'::uuid /* owner B */ $$,
  'owner A không thấy hóa đơn chủ nhà B');
select throws_ok(
  $$ insert into invoices (owner_id, contract_id, room_id, period, invoice_no, payment_code, status, subtotal_amount, discount_amount, total_amount, paid_amount, due_date)
     values ('00000000-0000-0000-0000-00000000000b'::uuid /* owner B */, gen_random_uuid(), gen_random_uuid(), '2026-12-01', 'X', 'SHZZZZZZZZ', 'draft', 0, 0, 0, 0, '2026-12-10') $$,
  '42501', null, 'owner A không insert được vào chủ nhà B');

-- UPDATE/DELETE bị RLS chặn không ném lỗi — chỉ ảnh hưởng 0 dòng. Kiểm bằng số dòng:
select is(
  (with u as (update invoices set discount_amount = 1 where owner_id = '00000000-0000-0000-0000-00000000000b'::uuid /* owner B */ returning 1)
   select count(*)::int from u), 0, 'owner A không update được hóa đơn chủ nhà B');

select tests_logout();
select tests_login_as(:uB);
select is((select count(*)::int from invoices), 1, 'owner B chỉ thấy hóa đơn của chủ nhà B');
select tests_logout();

select ok((select relrowsecurity from pg_class where oid = 'public.invoices'::regclass), 'RLS bật trên invoices');

select * from finish();
rollback;
```
Ghi chú: `\set` là meta-command của psql — nếu runner không hỗ trợ, thay bằng literal UUID.

## Mẫu: phân quyền theo vai trò
Kiểm `STAFF` không void được hóa đơn (theo rbac-matrix): login staff → `update invoices set status='void' ...`
→ assert 0 dòng bị ảnh hưởng hoặc `throws_ok` nếu chặn bằng trigger/hàm.

## Mẫu: constraint & idempotency
```sql
select throws_ok(
  $$ insert into payment_webhook_events (provider, provider_event_id, account_number, amount, content, transaction_at, raw, match_status)
     values ('sepay', '12345', '0123', 100000, 'SH7K2Q9MXA', now(), '{}', 'unmatched') $$,
  '23505', null, 'webhook trùng provider_event_id bị chặn bởi unique');

-- apply_payment gọi 2 lần với cùng webhook_event_id → paid_amount chỉ tăng 1 lần
select lives_ok($$ select public.apply_payment(<invoice_id>, 500000, <bank_txn_id>, 'bank_transfer', now()) $$);
select lives_ok($$ select public.apply_payment(<invoice_id>, 500000, <bank_txn_id>, 'bank_transfer', now()) $$);  -- lần 2 trả payment cũ
select is((select paid_amount from invoices where id = <invoice_id>), 500000::bigint, 'không cộng trùng');
```
Chữ ký chuẩn: `apply_payment(p_invoice_id, p_amount, p_webhook_event_id, p_method, p_paid_at, p_idempotency_key default null)` —
định nghĩa ở `payment-integration/references/payment-edge-cases.md`; cập nhật test nếu migration thật khác.

## Danh sách kiểm tối thiểu cho bảng mới
1. `relrowsecurity = true`.
2. Member chủ nhà khác: SELECT rỗng, INSERT lỗi `42501`, UPDATE/DELETE 0 dòng.
3. Người chưa đăng nhập (`anon`): không đọc được.
4. Vai trò thấp nhất bị chặn đúng ma trận.
5. Mọi `check`/`unique`/FK kép `(owner_id, parent_id)` có ít nhất một test vi phạm.
