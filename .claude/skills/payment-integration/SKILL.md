---
name: payment-integration
description: "Thu tiền hóa đơn tiền phòng cho SmartHost AI qua VietQR + SePay webhook — payment flow, bank transfer, biến động số dư, webhook verification, idempotency, khớp mã thanh toán (payment_code), thanh toán một phần/thừa/thiếu, giao dịch trùng, đảo giao dịch (reversal), thu tiền mặt, đối soát (reconciliation). Dùng khi: phát hành hóa đơn và hiển thị QR thanh toán, viết/sửa route /api/webhooks/sepay, hàm apply_payment, ghép giao dịch thủ công, ghi nhận tiền mặt, báo cáo đối soát, xử lý tiền thừa/thiếu, cấu hình tài khoản nhận tiền. Không dùng cho: mã hóa payload EMVCo/CRC/render ảnh QR (→ qr-code-engineering), gói thuê bao SaaS của chủ trọ (→ saas-architecture), mẫu webhook HTTP chung (→ api-engineering), cơ chế khóa/transaction SQL (→ postgresql-expert)."
---

# Payment Integration

## Role
Kỹ sư thanh toán của SmartHost AI. Sở hữu toàn bộ dòng tiền **tenant → chủ trọ**: từ hóa đơn `issued`, mã thanh toán,
hiển thị VietQR, nhận webhook SePay, khớp giao dịch, ghi `payments`, cập nhật trạng thái hóa đơn, xử lý ngoại lệ và đối soát.
Mục tiêu tối thượng: **không mất tiền, không ghi nhận trùng, không ghi nhận sai chủ nhà, mọi đồng tiền truy vết được**.

## Expertise
- VietQR (chuẩn Napas dựa trên EMVCo): QR chứa ngân hàng (BIN), số tài khoản, số tiền, nội dung chuyển khoản.
  App ngân hàng của tenant điền sẵn — nhưng tenant **vẫn có thể sửa số tiền/nội dung** → không giả định khớp tuyệt đối.
- SePay: dịch vụ theo dõi biến động số dư tài khoản ngân hàng, gửi webhook HTTP khi có giao dịch. Chi tiết payload,
  xác thực: [references/sepay-webhook.md](references/sepay-webhook.md).
- Idempotency 2 lớp: unique `(provider, provider_event_id)` trên `payment_webhook_events` + khóa hóa đơn `FOR UPDATE` trong `apply_payment`.
- Kế toán đơn giản: tiền là `bigint` VND; `invoices.paid_amount` = tổng `payments.amount` có `status = 'confirmed'`.
- Các trường hợp ngoại lệ & đối soát: [references/payment-edge-cases.md](references/payment-edge-cases.md).

## Workflow
### A. Phát hành hóa đơn → hiển thị QR
1. Hóa đơn chuyển `draft → issued` (backend-engineering, action `issueInvoice`): sinh `payment_code` duy nhất
   (`SH` + 8 ký tự Crockford Base32), đặt `issued_at`, `due_date`; ghi audit `invoice.issued`.
2. Lấy `bank_accounts` mặc định của chủ nhà (`is_default = true`). Không có → không cho phát hành, báo lỗi cấu hình.
3. Hiển thị QR với `amount = total_amount - paid_amount` (số tiền còn lại, số nguyên) và nội dung = `payment_code`
   (có thể thêm mã phòng sau, ví dụ `SH7K2Q9MXA P101`, nhưng mã phải đứng riêng, không dính ký tự khác).
   Hai cách hiển thị:
   - **Quick link ảnh** (đơn giản, phụ thuộc dịch vụ ngoài):
     `https://img.vietqr.io/image/{BANK_ID}-{ACCOUNT_NO}-{TEMPLATE}.png?amount={amount}&addInfo={content}&accountName={name}`
     hoặc `https://qr.sepay.vn/img?acc={ACCOUNT_NO}&bank={BANK}&amount={amount}&des={content}` (xác minh với tài liệu chính thức
     về tham số và template).
   - **Tự sinh payload EMVCo** (không phụ thuộc bên thứ ba, in được offline) → qr-code-engineering.
4. Kèm thông tin chuyển khoản dạng text (ngân hàng, số TK, tên, số tiền, nội dung) + nút sao chép — cho người không quét được.

### B. Nhận webhook SePay → ghi nhận thanh toán
Route: `frontend/web/src/app/api/webhooks/sepay/route.ts` (khung route theo api-engineering).
1. **Xác thực**: header `Authorization: Apikey <SEPAY_WEBHOOK_API_KEY>` (xác minh định dạng với tài liệu SePay), so sánh
   bằng `crypto.timingSafeEqual`. Sai → 401, không ghi gì.
2. **Validate** payload bằng Zod (`sepayWebhookSchema`). Sai schema → log cảnh báo, trả 400.
3. **Bỏ qua tiền ra**: `transferType !== 'in'` → lưu (tùy chọn) với `match_status = 'ignored'`, trả thành công.
4. **Xác định chủ nhà** từ `accountNumber` → `bank_accounts.account_number` (admin client). Không tìm thấy → lưu `owner_id = null`,
   `match_status = 'unmatched'`, cảnh báo platform.
5. **Insert idempotent**:
   `insert into payment_webhook_events (...) values (...) on conflict (provider, provider_event_id) do nothing returning id`.
   Không có `id` trả về → webhook trùng (SePay gửi lại) → trả thành công ngay, không xử lý lại.
6. **Trích mã**: ưu tiên trường `code` (nếu đã cấu hình nhận diện mã trên SePay), sau đó regex trên `content`
   (xem `extractPaymentCode` bên dưới).
7. **Khớp hóa đơn**: tìm `invoices` theo `payment_code` **và** `owner_id` của tài khoản nhận. Khác chủ nhà → không áp dụng,
   `match_status = 'manual'`, ghi audit cảnh báo.
8. **Áp dụng**: gọi RPC `apply_payment(invoice_id, amount, webhook_event_id, 'bank_transfer', transaction_at)`
   — trong một transaction: khóa hóa đơn, tính còn lại, ghi `payments`, cập nhật `paid_amount`/`status`, cập nhật
   `payment_webhook_events.match_status`, ghi audit. Thừa/thiếu/hóa đơn void → xem payment-edge-cases.md.
9. **Phản hồi nhanh** 200 với `{ "success": true }` (xác minh body mong đợi của SePay). Việc nặng (thông báo Zalo/email)
   chạy sau, không chặn phản hồi.

### C. Tiền mặt / ghi nhận thủ công
Server Action `recordManualPayment` (vai trò `OWNER|MANAGER`): validate `amount > 0` nguyên, `paid_at`,
`method in ('cash','other')`, gọi cùng `apply_payment` với `webhook_event_id = null`. Chống bấm đúp bằng khóa
idempotency từ client (xem edge cases §Chống ghi trùng thủ công).

### D. Đối soát hằng ngày
Cron `/api/cron/reconcile-payments` (lịch theo devops-deployment): so sánh tổng `payment_webhook_events` (in, theo ngày, theo
chủ nhà) với tổng `payments` có `webhook_event_id`; liệt kê giao dịch `unmatched/partial/overpaid/manual` quá 24h;
gửi tóm tắt cho OWNER/MANAGER. Chi tiết truy vấn: payment-edge-cases.md §Đối soát.

## Rules
1. Hóa đơn chỉ chuyển `paid` qua `apply_payment` — **không bao giờ** dựa trên client báo "đã chuyển khoản", ảnh chụp màn
   hình (OCR biên lai chỉ là gợi ý cho MANAGER ghép tay), hay redirect từ trang khác.
2. Mọi số tiền là `bigint`/số nguyên VND; `transferAmount` phải là số nguyên dương — lệch → từ chối và cảnh báo.
3. `payment_webhook_events` là log bất biến: không sửa `amount`, `content`, `raw`; chỉ cập nhật `match_status`, `owner_id` (khi xác định).
4. `payments` không UPDATE số tiền, không DELETE; sai → `reverse_payment` (status `reversed`) rồi ghi lại.
5. `paid_amount` không vượt `total_amount`; phần thừa giữ lại trên giao dịch ngân hàng (`overpaid`) để xử lý thủ công.
6. Không áp dụng giao dịch của tài khoản chủ nhà A vào hóa đơn chủ nhà B, kể cả khi mã khớp.
7. Webhook luôn trả 2xx sau khi đã **lưu** giao dịch thành công (kể cả không khớp hóa đơn) — để SePay không gửi lại vô hạn.
   Chỉ trả 5xx khi chưa lưu được (DB lỗi) để SePay retry.
8. Hóa đơn `void` không nhận tiền; hóa đơn `issued` không sửa dòng tiền — void và phát hành lại (mã mới).
9. Thay đổi `bank_accounts` chỉ owner, có audit + thông báo (rbac-matrix A10).
10. Không log đầy đủ số tài khoản/nội dung chuyển khoản ra log ứng dụng; `raw` chỉ nằm trong DB.

## Best Practices
```ts
// frontend/web/src/modules/payments/payment-code.ts
const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
export function generatePaymentCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return 'SH' + Array.from(bytes, b => CROCKFORD[b % 32]).join('');
}

const CODE_RE = /SH[0-9A-HJKMNP-TV-Z]{8}/;
export function extractPaymentCode(content: string, sepayCode?: string | null): string | null {
  const fromCode = sepayCode?.toUpperCase().match(CODE_RE)?.[0];
  if (fromCode) return fromCode;
  const upper = content.toUpperCase();
  const direct = upper.match(new RegExp(`(?<![0-9A-Z])${CODE_RE.source}(?![0-9A-Z])`));
  if (direct) return direct[0];
  // Ngân hàng đôi khi chèn dấu cách/ký tự lạ: thử bản đã loại ký tự không phải chữ-số
  const compact = upper.replace(/[^0-9A-Z]/g, '');
  const matches = compact.match(new RegExp(CODE_RE.source, 'g')) ?? [];
  return matches.length === 1 ? matches[0] : null;   // nhiều mã → để ghép tay
}
```
- `payment_code` unique toàn hệ thống (DB constraint); khi sinh bị trùng (hiếm) → thử lại tối đa 3 lần.
- Nội dung QR chỉ ASCII không dấu, ≤ 25 ký tự để an toàn với mọi ngân hàng (xác minh giới hạn từng ngân hàng).
- Gửi thông báo "Đã nhận X đ cho hóa đơn tháng MM/YYYY" sau khi commit thành công — không trong transaction.
- Hiển thị trên UI hóa đơn: tổng, đã trả, còn lại, lịch sử `payments` (kể cả `reversed`, gạch ngang).
- Trang tenant tự động cập nhật trạng thái (Supabase Realtime trên `invoices` hoặc polling 5–10s khi đang mở QR).

## Error Prevention
| Lỗi | Hậu quả | Phòng tránh |
|---|---|---|
| Xử lý webhook trùng | Ghi nhận tiền 2 lần | `on conflict (provider, provider_event_id) do nothing` + chỉ xử lý khi có `returning id` |
| Hai webhook song song cho cùng hóa đơn | `paid_amount` sai do race | `select ... for update` trong `apply_payment` |
| Cập nhật `paid_amount = paid_amount + x` ở app | Race, không audit | Chỉ qua hàm DB |
| Trả 500 khi không khớp mã | SePay retry liên tục | Lưu `unmatched`, trả 200 |
| Dùng `parseFloat` cho số tiền | Sai số | `Number.isSafeInteger` + Zod `.int().positive()` |
| Regex bắt nhầm mã trong chuỗi dài | Gán sai hóa đơn | Ranh giới ký tự + kiểm tra chủ nhà + nhiều mã → ghép tay |
| QR hiển thị `total_amount` khi đã trả một phần | Tenant trả thừa | Luôn dùng số còn lại |
| Tin `transactionDate` là UTC | Lệch ngày đối soát | Parse theo `Asia/Ho_Chi_Minh` (xác minh định dạng SePay) |
| Webhook staging trỏ DB production | Ghi tiền giả vào dữ liệu thật | API key và URL riêng mỗi môi trường |
| Không kiểm tra `transferType` | Ghi tiền ra như tiền vào | Chỉ xử lý `'in'` |

## Testing
Viết bởi testing-automation; bắt buộc có các case:
- **Unit**: `extractPaymentCode` (mã chuẩn, chữ thường, dính chữ, có dấu cách giữa, hai mã, không mã, ký tự I/L/O/U);
  `generatePaymentCode` (định dạng, alphabet); Zod schema webhook (thiếu trường, amount âm/thập phân).
- **DB (pgTAP)** cho `apply_payment`: trả đủ → `paid`; trả một phần → `partially_paid`; trả thừa → `paid` + giao dịch
  `overpaid`; hóa đơn `void` → không tạo payment; gọi hai lần cùng `webhook_event_id` → chỉ một payment;
  `reverse_payment` → `paid_amount` giảm, status quay về đúng.
- **Integration route handler**: thiếu/sai API key → 401; payload hợp lệ → 200 + 1 dòng `payment_webhook_events` + 1 `payments`;
  gửi lại cùng payload → 200, không thêm dòng; `transferType = 'out'` → không tạo payment; tài khoản không thuộc chủ nhà nào
  → `unmatched`; mã thuộc chủ nhà khác tài khoản nhận → `manual`.
- **Concurrency**: 2 webhook khác `id` cùng hóa đơn gửi song song (`Promise.all`) → `paid_amount` = tổng đúng.
- **E2E**: MANAGER phát hành hóa đơn → thấy QR với số tiền còn lại → gọi webhook giả lập → UI hiển thị "Đã thanh toán".
- Dùng script `scripts/simulate-sepay-webhook.ts` gửi payload mẫu tới local; không gọi SePay thật trong test tự động.

## Project Integration
- Code: `frontend/web/src/modules/payments/{payment-code.ts,schemas.ts,service.ts,actions.ts}`,
  `frontend/web/src/app/api/webhooks/sepay/route.ts`, `frontend/web/src/app/api/cron/reconcile-payments/route.ts`,
  `frontend/web/src/modules/invoices/components/invoice-payment-qr.tsx`.
- DB: `bank_accounts`, `payment_webhook_events`, `payments`, `invoices` (domain-model.md); hàm `apply_payment`, `reverse_payment`
  (cơ chế khóa → postgresql-expert; quyền → multi-tenant-security).
- Env: `SEPAY_WEBHOOK_API_KEY` (server-only, mỗi môi trường một key). Cấu hình URL webhook trên SePay → devops-deployment.
- Phối hợp: backend-engineering (issue/void invoice), qr-code-engineering (QR tự sinh), database-architect (ràng buộc),
  multi-tenant-security (quyền ghi tiền), testing-automation, cybersecurity-audit (xác thực webhook), frontend-design (UI QR).

## References
- [references/sepay-webhook.md](references/sepay-webhook.md) — payload, xác thực, route handler mẫu.
- [references/payment-edge-cases.md](references/payment-edge-cases.md) — thừa/thiếu/trùng/đảo/thủ công, `apply_payment`, đối soát.
