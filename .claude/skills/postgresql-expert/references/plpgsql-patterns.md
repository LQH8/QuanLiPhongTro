# PL/pgSQL Patterns cho SmartHost AI

Skeleton tham chiếu — điều chỉnh theo schema thật. Quy tắc tiền (overpay, partial) do payment-integration quyết định;
công thức tính các khoản hóa đơn chỉ nằm ở `packages/shared/src/billing.ts` (một nguồn duy nhất), DB chỉ lưu nguyên tử.

## 1. Helper quyền — nguồn chuẩn ở multi-tenant-security
`private.has_owner_access`, `private.has_owner_access`, `private.can_access_property`, `private.my_contract_ids` được định nghĩa
**một lần** trong [rls-patterns.md](../../multi-tenant-security/references/rls-patterns.md) §1. Không chép lại ở đây.
Quy tắc cơ chế áp dụng cho mọi hàm như vậy: `language sql stable security definer set search_path = ''`, đặt trong schema
`private` (không exposed qua API), `revoke execute ... from public, anon`, tham chiếu bảng bằng tên đầy đủ `public.<table>`.

## 2. Mẫu khóa dòng cho hàm ghi tiền (cơ chế — postgresql-expert sở hữu)
Định nghĩa đầy đủ của `apply_payment` (quy tắc thừa/thiếu, `match_status`, hóa đơn void) nằm **duy nhất** ở
[payment-edge-cases.md](../../payment-integration/references/payment-edge-cases.md). Mọi hàm thay đổi `paid_amount`
(`apply_payment`, `reverse_payment`, `void_invoice`) theo khung sau:
```sql
create or replace function public.some_money_mutation(p_invoice_id uuid, p_amount bigint)
returns void
language plpgsql
security invoker            -- RLS áp dụng cho user; webhook gọi bằng admin client
set search_path = ''
as $$
declare
  v_inv public.invoices;
begin
  if p_amount is null or p_amount <= 0 then
    raise exception 'INVALID_AMOUNT' using errcode = 'P0001';
  end if;

  -- 1. Khóa đúng MỘT dòng cha trước mọi ghi: các giao dịch đồng thời trên cùng hóa đơn xếp hàng tại đây
  select * into v_inv from public.invoices where id = p_invoice_id for update;
  if not found then
    raise exception 'INVOICE_NOT_FOUND' using errcode = 'P0001';
  end if;

  -- 2. Kiểm tra trạng thái SAU khi khóa (đọc trước khi khóa = race condition)
  -- 3. Tính toán bằng bigint, ghi dòng con (payments), rồi cập nhật dòng cha một lần
  -- 4. Lỗi nghiệp vụ: raise với errcode 'P0001' + mã ổn định để service map sang AppError
end;
$$;
```
Quy tắc khóa:
- Thứ tự khóa cố định khi chạm nhiều hóa đơn (ví dụ một giao dịch trả nhiều hóa đơn): `order by id` trước `for update`
  → tránh deadlock.
- Đừng `raise exception` sau khi đã ghi thứ cần giữ lại (ví dụ `payment_webhook_events.match_status`): exception rollback toàn bộ
  hàm. Trả về giá trị báo hiệu thay vì raise trong nhánh đó.
- Chống xử lý trùng webhook nằm ở unique `(provider, provider_event_id)` trên `payment_webhook_events`, không ở khóa này.

## 3. Tạo hóa đơn nguyên tử + idempotent
```sql
create or replace function public.create_invoice_with_items(
  p_owner_id uuid, p_contract_id uuid, p_period date, p_due_date date,
  p_items jsonb             -- [{ "service_id": uuid|null, "description": text, "quantity": numeric, "unit_price_amount": int, "amount": int }]
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_contract public.rental_contracts;
  v_invoice_id uuid;
  v_subtotal bigint;
begin
  -- Serialize theo (chủ nhà, period) để sinh invoice_no tuần tự không trùng
  perform pg_advisory_xact_lock(hashtextextended('invoice_no:' || p_owner_id::text || ':' || p_period::text, 0));

  select * into v_contract from public.rental_contracts
   where id = p_contract_id and owner_id = p_owner_id and status = 'active';
  if not found then
    raise exception 'CONTRACT_NOT_ACTIVE' using errcode = 'P0001';
  end if;

  select coalesce(sum((i->>'amount')::bigint), 0) into v_subtotal from jsonb_array_elements(p_items) i;

  insert into public.invoices (owner_id, contract_id, room_id, period, invoice_no, payment_code, status,
                               subtotal_amount, discount_amount, total_amount, paid_amount, due_date)
  values (p_owner_id, p_contract_id, v_contract.room_id, p_period,
          public.next_invoice_no(p_owner_id, p_period),   -- helper tự viết
          public.new_payment_code(),                    -- SH + 8 ký tự Crockford Base32, retry khi trùng
          'draft', v_subtotal, 0, v_subtotal, 0, p_due_date)
  on conflict (contract_id, period) where status <> 'void' do nothing
  returning id into v_invoice_id;

  if v_invoice_id is null then
    return null;            -- đã tồn tại → idempotent, caller coi là "bỏ qua"
  end if;

  insert into public.invoice_items (owner_id, invoice_id, service_id, description, quantity, unit_price_amount, amount)
  select p_owner_id, v_invoice_id, nullif(i->>'service_id', '')::uuid, i->>'description',
         (i->>'quantity')::numeric, (i->>'unit_price_amount')::bigint, (i->>'amount')::bigint
  from jsonb_array_elements(p_items) i;

  return v_invoice_id;
end;
$$;
```
Batch tháng (cron): service TS lặp các hợp đồng active của chủ nhà, tính items bằng `calc.ts`, gọi function này cho từng hợp đồng.

## 4. Audit trigger
```sql
create or replace function private.audit_row_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org uuid; v_id uuid; v_before jsonb; v_after jsonb;
begin
  if tg_op = 'DELETE' then
    v_org := old.owner_id; v_id := old.id; v_before := to_jsonb(old);
  elsif tg_op = 'UPDATE' then
    v_org := new.owner_id; v_id := new.id; v_before := to_jsonb(old); v_after := to_jsonb(new);
  else
    v_org := new.owner_id; v_id := new.id; v_after := to_jsonb(new);
  end if;

  insert into public.audit_logs (owner_id, actor_id, action, entity_type, entity_id, before, after)
  values (v_org, (select auth.uid()), lower(tg_op), tg_table_name, v_id, v_before, v_after);

  return coalesce(new, old);
end;
$$;

create trigger trg_invoices_audit after insert or update or delete on public.invoices
  for each row execute function private.audit_row_change();
```
Loại bỏ cột PII nhạy cảm khỏi `to_jsonb(...)` trên bảng `tenants` (`- 'id_number_hash'`).

## 5. Job theo lô an toàn đồng thời
```sql
-- Đánh dấu quá hạn (gọi từ pg_cron hoặc /api/cron/mark-overdue)
update public.invoices
   set status = 'overdue'
 where status in ('issued', 'partially_paid')
   and due_date < (now() at time zone 'Asia/Ho_Chi_Minh')::date;

-- Worker xử lý giao dịch chưa khớp, nhiều worker không giẫm nhau
select id from public.payment_webhook_events
 where match_status = 'unmatched'
 order by received_at
 limit 50
 for update skip locked;
```

## 6. Kiểm thử RLS/plan với ngữ cảnh người dùng (psql local)
```sql
begin;
set local role authenticated;
set local request.jwt.claims = '{"sub":"<user-uuid>","role":"authenticated"}';
explain (analyze, buffers) select * from public.invoices where owner_id = '<chủ nhà-uuid>' order by created_at desc limit 20;
rollback;
```
