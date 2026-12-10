# SePay Webhook — SmartHost AI

> Mọi chi tiết về SePay trong file này cần **xác minh với tài liệu chính thức SePay** (docs.sepay.vn) trước khi triển khai:
> tên trường, định dạng ngày, cơ chế xác thực, body phản hồi mong đợi, chính sách retry. Khi tài liệu khác file này →
> tài liệu thắng, sửa file này.

## Cấu hình phía SePay (thủ công, theo môi trường)
- Liên kết tài khoản ngân hàng nhận tiền của chủ trọ với SePay.
- Tạo webhook: URL `https://<domain>/api/webhooks/sepay`, chỉ sự kiện tiền vào, kiểu xác thực **API Key**.
- (Tùy chọn) Cấu hình nhận diện mã thanh toán: tiền tố `SH`, độ dài phần sau 8 ký tự — khi đó trường `code` có giá trị.
- Staging và production dùng URL + API key khác nhau.

## Xác thực
Với kiểu API Key, request có header (xác minh):
```
Authorization: Apikey <SEPAY_WEBHOOK_API_KEY>
Content-Type: application/json
```

## Payload (các trường thường gặp — xác minh)
| Trường | Kiểu | Ý nghĩa | Map sang `payment_webhook_events` |
|---|---|---|---|
| `id` | number | ID giao dịch phía SePay — khóa idempotency | `provider_event_id` (lưu dạng text) |
| `gateway` | string | Tên ngân hàng | `payload` |
| `transactionDate` | string | Thời điểm giao dịch, dạng `YYYY-MM-DD HH:mm:ss` giờ VN | `transaction_at` (parse +07:00) |
| `accountNumber` | string | Số tài khoản nhận | `account_number` |
| `code` | string \| null | Mã thanh toán SePay nhận diện được | dùng để khớp |
| `content` | string | Nội dung chuyển khoản | `content` |
| `transferType` | `"in"` \| `"out"` | Chiều giao dịch | chỉ xử lý `in` |
| `transferAmount` | number | Số tiền giao dịch | `amount` |
| `accumulated` | number | Số dư lũy kế | `payload` (dùng đối soát) |
| `subAccount` | string \| null | Tài khoản phụ / VA | `payload` |
| `referenceCode` | string | Mã tham chiếu ngân hàng | `reference_code` |
| `description` | string | Toàn bộ nội dung SMS/biến động | `payload` |

Ví dụ (minh họa, không phải dữ liệu thật):
```json
{
  "id": 92704,
  "gateway": "Vietcombank",
  "transactionDate": "2026-12-05 14:02:37",
  "accountNumber": "0011001234567",
  "code": "SH7K2Q9MXA",
  "content": "SH7K2Q9MXA P101 thang 12",
  "transferType": "in",
  "transferAmount": 3500000,
  "accumulated": 19077000,
  "subAccount": null,
  "referenceCode": "MBVCB.3278907687",
  "description": ""
}
```

## Phản hồi
Trả HTTP 200 với `{ "success": true }` khi đã lưu giao dịch (xác minh body/status SePay coi là thành công). SePay có cơ
chế gửi lại khi không nhận được phản hồi thành công (xác minh số lần/khoảng thời gian) → handler phải idempotent và nhanh.

## Zod schema
```ts
// frontend/web/src/modules/payments/schemas.ts
import { z } from 'zod';
export const sepayWebhookSchema = z.object({
  id: z.union([z.number().int(), z.string().min(1)]).transform(String),
  gateway: z.string(),
  transactionDate: z.string().regex(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/),
  accountNumber: z.string().min(4),
  code: z.string().nullish(),
  content: z.string().default(''),
  transferType: z.enum(['in', 'out']),
  transferAmount: z.number().int().positive(),
  accumulated: z.number().nullish(),
  subAccount: z.string().nullish(),
  referenceCode: z.string().nullish(),
  description: z.string().nullish(),
});
export type SepayWebhook = z.infer<typeof sepayWebhookSchema>;
```

## Route handler mẫu
```ts
// frontend/web/src/app/api/webhooks/sepay/route.ts
import { timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { serverEnv } from '@/lib/env';
import { sepayWebhookSchema } from '@/modules/payments/schemas';
import { processSepayWebhook } from '@smarthost/api-client/server'; // server-only

export const runtime = 'nodejs';

function isAuthorized(header: string | null): boolean {
  const expected = Buffer.from(`Apikey ${serverEnv.SEPAY_WEBHOOK_API_KEY}`);
  const actual = Buffer.from(header ?? '');
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export async function POST(req: Request) {
  if (!isAuthorized(req.headers.get('authorization'))) {
    return NextResponse.json({ error: { code: 'UNAUTHENTICATED', message: 'Invalid credentials' } }, { status: 401 });
  }
  const parsed = sepayWebhookSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    console.warn('[sepay] invalid payload', parsed.error.flatten().fieldErrors);   // không log content/account
    return NextResponse.json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid payload' } }, { status: 400 });
  }
  try {
    await processSepayWebhook(createAdminClient(), rawBody);   // lưu idempotent + khớp + apply_payment
    return NextResponse.json({ success: true });
  } catch (err) {
    console.error('[sepay] processing failed', { txnId: parsed.data.id, err });
    // Chỉ 5xx khi CHƯA lưu được giao dịch; lỗi sau khi đã lưu được xử lý trong service (đánh dấu manual) và trả 200.
    return NextResponse.json({ error: { code: 'INTERNAL_ERROR', message: 'Temporary failure' } }, { status: 500 });
  }
}
```

## `processSepayWebhook` — `backend/api/src/server/sepay.ts` (thứ tự bước)
1. `transferType === 'out'` → (tùy chọn) lưu `ignored`, return.
2. Tra `bank_accounts` theo `account_number` → `ownerId | null`.
3. Insert `payment_webhook_events` với `on conflict (provider, provider_event_id) do nothing` — supabase-js:
   `.upsert(row, { onConflict: 'provider,provider_event_id', ignoreDuplicates: true }).select('id')`
   (xác minh tùy chọn upsert của phiên bản supabase-js). Không có dòng trả về → trùng → return.
4. `ownerId` null → `unmatched`, cảnh báo, return.
5. `extractPaymentCode(content, code)` → không có → `unmatched`, return.
6. Tìm invoice theo `payment_code` + `owner_id = ownerId`. Không thấy → `manual` (có thể là mã của chủ nhà khác), return.
7. `rpc('apply_payment', {...})` — hàm cập nhật luôn `match_status`. Lỗi nghiệp vụ (void, đã trả đủ) → `manual`.
8. Ghi audit `system.sepay.payment_applied` (trong hàm DB hoặc ngay sau).
9. Lên lịch thông báo (không chặn phản hồi; dùng `after()` của Next.js nếu phiên bản hỗ trợ — xác minh, hoặc bảng `notifications`).

## Kiểm thử local
```bash
curl -X POST http://localhost:3000/api/webhooks/sepay \
  -H "Authorization: Apikey $SEPAY_WEBHOOK_API_KEY" -H "Content-Type: application/json" \
  -d @scripts/fixtures/sepay-in.json
```
Expose local cho SePay thật (chỉ khi cần, tài khoản test): dùng tunnel (ngrok/cloudflared) — URL tạm, key riêng, tắt sau khi xong.
