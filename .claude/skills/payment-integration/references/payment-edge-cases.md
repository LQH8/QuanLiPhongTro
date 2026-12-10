# Payment Edge Cases, `apply_payment` & Reconciliation

## Bảng quyết định khi nhận tiền vào
| Tình huống | `payments` | `invoices` | `payment_webhook_events.match_status` | Hành động người dùng |
|---|---|---|---|---|
| Đúng số tiền còn lại | 1 dòng = amount | `paid` | `matched` | — |
| Thiếu (amount < còn lại) | 1 dòng = amount | `partially_paid` | `partial` | Nhắc tenant trả nốt (QR hiển thị số còn lại) |
| Thừa (amount > còn lại) | 1 dòng = còn lại | `paid` | `overpaid` | OWNER/MANAGER: hoàn tiền hoặc ghi chú trừ kỳ sau |
| Hóa đơn đã `paid` (chuyển 2 lần) | không | không đổi | `overpaid` | Như trên |
| Hóa đơn `void` | không | không đổi | `manual` | Ghép sang hóa đơn thay thế |
| Không có mã / mã không tồn tại | không | — | `unmatched` | Ghép tay từ màn hình "Giao dịch chưa khớp" |
| Nhiều mã trong nội dung | không | — | `manual` | Ghép tay, có thể chia cho nhiều hóa đơn |
| Mã thuộc chủ nhà khác tài khoản nhận | không | — | `manual` + audit cảnh báo | Điều tra; không bao giờ tự áp dụng |
| Tài khoản nhận không thuộc chủ nhà nào | không | — | `unmatched` (`owner_id` null) | Platform admin kiểm tra cấu hình |
| Webhook trùng (`provider_event_id` đã có) | không | không đổi | không đổi | — |
| Tiền ra (`transferType = out`) | không | — | `ignored` | — |

Ghép tay (`matchBankTransactionManually`, vai trò finance): chọn 1..n hóa đơn cùng chủ nhà, tổng phân bổ ≤ `amount`, mỗi phần
gọi `apply_payment`; đặt `match_status = 'manual'` và audit `payment_webhook_event.matched_manually`.

## Hàm `apply_payment` (logic nghiệp vụ; cơ chế khóa/transaction → postgresql-expert)
```sql
create or replace function public.apply_payment(
  p_invoice_id uuid,
  p_amount bigint,
  p_webhook_event_id uuid,
  p_method text,
  p_paid_at timestamptz,
  p_idempotency_key text default null
) returns public.payments
language plpgsql security definer
set search_path = ''
as $$
declare
  v_inv public.invoices;
  v_remaining bigint;
  v_apply bigint;
  v_payment public.payments;
begin
  if p_amount is null or p_amount <= 0 then
    raise exception 'INVALID_AMOUNT' using errcode = 'P0001';
  end if;

  select * into v_inv from public.invoices where id = p_invoice_id for update;
  if not found then raise exception 'INVOICE_NOT_FOUND' using errcode = 'P0001'; end if;

  -- Gọi bởi người dùng (tiền mặt): kiểm tra quyền. Gọi bởi admin client (webhook): auth.uid() null.
  if (select auth.uid()) is not null
     and not private.has_owner_access(v_inv.owner_id, array['OWNER','MANAGER']) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  -- Idempotent: giao dịch ngân hàng này đã được áp vào hóa đơn này → trả lại payment cũ, không cộng lần hai
  if p_webhook_event_id is not null then
    select * into v_payment from public.payments
     where webhook_event_id = p_webhook_event_id and invoice_id = v_inv.id and status = 'confirmed';
    if found then return v_payment; end if;
  end if;

  v_remaining := v_inv.total_amount - v_inv.paid_amount;

  -- Không thanh toán được: KHÔNG raise (raise sẽ rollback cả update match_status) — đánh dấu và trả null.
  if v_inv.status in ('void', 'draft') or v_remaining <= 0 then
    if p_webhook_event_id is not null then
      update public.payment_webhook_events
         set match_status = case when v_remaining <= 0 and v_inv.status <> 'void' then 'overpaid' else 'manual' end
       where id = p_webhook_event_id;
    end if;
    if p_webhook_event_id is null then          -- gọi thủ công: báo lỗi rõ cho người dùng
      raise exception 'INVOICE_NOT_PAYABLE' using errcode = 'P0001';
    end if;
    return null;
  end if;

  v_apply := least(p_amount, v_remaining);

  insert into public.payments (owner_id, invoice_id, webhook_event_id, method, amount, paid_at, recorded_by, status, idempotency_key)
  values (v_inv.owner_id, v_inv.id, p_webhook_event_id, p_method, v_apply, p_paid_at, (select auth.uid()), 'confirmed', p_idempotency_key)
  returning * into v_payment;

  update public.invoices
     set paid_amount = paid_amount + v_apply,
         status = case when paid_amount + v_apply >= total_amount then 'paid'
                       when status = 'overdue' then 'overdue'   -- trả một phần khi quá hạn: vẫn quá hạn
                       else 'partially_paid' end,
         updated_at = now()
   where id = v_inv.id;

  if p_webhook_event_id is not null then
    update public.payment_webhook_events
       set match_status = case when p_amount > v_remaining then 'overpaid'
                               when p_amount < v_remaining then 'partial'
                               else 'matched' end
     where id = p_webhook_event_id;
  end if;

  return v_payment;
end;
$$;
revoke execute on function public.apply_payment from public, anon;
grant execute on function public.apply_payment to authenticated, service_role;
```
Ghi chú:
- `raise exception` rollback toàn bộ transaction — vì vậy nhánh webhook "không thanh toán được" trả `null` thay vì raise
  để giữ lại `match_status`. Service hiểu `null` = không tạo payment. Có test pgTAP cho cả hai nhánh.
- `p_idempotency_key` cho thanh toán thủ công: cột `payments.idempotency_key` + unique `(owner_id, idempotency_key)`
  (đã có trong domain-model). Gửi lại cùng key → `23505` → service trả `CONFLICT`, không ghi trùng.
- Trạng thái `overdue`: job `mark_overdue_invoices()` hằng ngày đặt cho `issued/partially_paid` quá `due_date`;
  trả đủ → `paid`; trả một phần khi đang `overdue` → giữ `overdue`.
- Mã lỗi ổn định (`P0001` + `INVALID_AMOUNT`/`INVOICE_NOT_FOUND`/`INVOICE_NOT_PAYABLE`, `42501` + `FORBIDDEN`) —
  backend-engineering map sang `AppError`.

## Đảo thanh toán (`reverse_payment`)
- Đầu vào: `payment_id`, `reason`. Quyền: `OWNER|MANAGER`.
- `select ... for update` cả payment và invoice; `payments.status = 'reversed'`; `invoices.paid_amount -= amount`;
  tính lại status (`issued`/`partially_paid`/`overdue`); nếu có `webhook_event_id` → `match_status = 'manual'`.
- Audit `payment.reversed` với `before/after`.

## Chống ghi trùng thủ công
- Form tạo `idempotencyKey = crypto.randomUUID()` khi mở dialog; gửi kèm; DB unique chặn lần 2.
- Nút submit disabled khi pending (`useActionState`/`useFormStatus` — frontend-engineering).

## Webhook đến lệch thứ tự / trễ
- Mỗi giao dịch độc lập; thứ tự không ảnh hưởng tổng vì `apply_payment` dùng số còn lại tại thời điểm khóa.
- Giao dịch đến sau khi hóa đơn bị void → `manual`. Giao dịch đến trước khi hóa đơn `issued` (mã chưa tồn tại) → `unmatched`;
  job đối soát thử khớp lại các giao dịch `unmatched` trong 7 ngày gần nhất.

## Đối soát (cron hằng ngày, giờ VN)
```sql
-- Tổng tiền vào theo ngày vs tổng đã phân bổ
select bt.owner_id,
       (bt.transaction_at at time zone 'Asia/Ho_Chi_Minh')::date as day,
       sum(bt.amount) as received_amount,
       coalesce(sum(p.allocated), 0) as allocated_amount,
       sum(bt.amount) - coalesce(sum(p.allocated), 0) as unallocated_amount
from public.payment_webhook_events bt
left join lateral (
  select sum(amount) as allocated from public.payments
  where webhook_event_id = bt.id and status = 'confirmed'
) p on true
where bt.provider = 'sepay'
  and bt.match_status <> 'ignored'
  and bt.transaction_at >= now() - interval '2 days'
group by 1, 2;

-- Hóa đơn: paid_amount phải bằng tổng payments confirmed (phát hiện sai lệch)
select i.id, i.invoice_no, i.paid_amount, coalesce(sum(p.amount), 0) as payments_sum
from public.invoices i
left join public.payments p on p.invoice_id = i.id and p.status = 'confirmed'
group by i.id
having i.paid_amount <> coalesce(sum(p.amount), 0);
```
- Truy vấn thứ hai phải luôn rỗng — có dòng = bug nghiêm trọng, cảnh báo ngay.
- Phát hiện webhook bị mất: so sánh với danh sách giao dịch lấy từ API SePay (nếu dùng — xác minh endpoint và quyền API
  với tài liệu chính thức) hoặc số dư `accumulated` liên tiếp.
- Kết quả gửi OWNER/MANAGER; lưu bản tóm tắt (có thể bảng `notifications`).
