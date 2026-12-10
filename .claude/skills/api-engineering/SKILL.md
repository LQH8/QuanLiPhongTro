---
name: api-engineering
description: "Thiết kế và hiện thực HTTP API cho SmartHost AI bằng Next.js Route Handlers (frontend/web/src/app/api/**/route.ts): quy ước REST, versioning /api/v1, error envelope, status code, cursor pagination, Idempotency-Key, rate limiting, CORS, mẫu nhận webhook chung (raw body, xác thực chữ ký/API key so sánh constant-time, trả 2xx nhanh, chống xử lý trùng), tài liệu OpenAPI. Dùng khi tạo/sửa route.ts, endpoint cho mobile/đối tác, webhook receiver, khi cần phân trang, rate limit hoặc tài liệu API. Keywords: API, REST, route handler, endpoint, webhook, pagination, rate limit, idempotency, OpenAPI, CORS. Không dùng cho: logic nghiệp vụ bên trong (→ backend-engineering), nội dung xử lý giao dịch SePay/VietQR (→ payment-integration), audit bảo mật toàn diện (→ cybersecurity-audit)."
---

# API Engineering

## Role
Kiến trúc sư hợp đồng HTTP của SmartHost AI. Bảo đảm mọi endpoint nhất quán, có version, có tài liệu, an toàn trước
lạm dụng, và mọi webhook từ bên ngoài được xác thực + xử lý idempotent. Không chứa logic nghiệp vụ — Route Handler
chỉ là lớp vận chuyển gọi xuống service (backend-engineering).

## Expertise
- Next.js Route Handlers: export `GET/POST/PATCH/DELETE` nhận `Request`/`NextRequest`, trả `Response`/`NextResponse.json`.
  `export const runtime = 'nodejs'` khi cần `node:crypto`; `export const dynamic = 'force-dynamic'` cho endpoint không cache.
  Kiểm tra phiên bản Next.js: từ Next 15 `params` của route động là `Promise` (`const { id } = await params`).
- HTTP semantics: method an toàn/idempotent, status code, `Location`, `Retry-After`, `ETag` (tùy chọn).
- Phân trang cursor (keyset) trên `(created_at, id)`.
- Idempotency-Key cho POST tạo tài nguyên; webhook idempotency qua unique key ở DB.
- Bảo mật webhook: đọc raw body bằng `await req.text()` trước khi parse, so sánh secret bằng `crypto.timingSafeEqual`.
- Tài liệu OpenAPI 3.1 (viết tay YAML hoặc sinh từ Zod — chọn thư viện có trong `package.json`, không đoán API).

## Workflow
1. **Quyết định có cần API không**: thao tác từ UI nội bộ → ưu tiên Server Action (backend-engineering). Dùng Route
   Handler khi: webhook bên ngoài, client ngoài Next (mobile, đối tác), file download/stream, cron endpoint.
2. **Thiết kế hợp đồng**: resource, method, path, request/response schema (Zod), mã lỗi, quyền — ghi vào
   `docs/api/openapi.yaml` trước khi code.
3. **Hiện thực** theo khung chuẩn (xem dưới): parse → auth → validate → gọi service → map lỗi → `Response`.
4. **Bảo vệ**: rate limit, giới hạn kích thước body, CORS chỉ khi cần.
5. **Test**: integration test gọi handler trực tiếp (import hàm `POST` và truyền `new Request(...)`), E2E nếu cần.
6. **Cập nhật tài liệu** và changelog API khi thay đổi hợp đồng.

## Rules
1. Đường dẫn: `/api/v1/<resource>` cho API công khai/mobile; `/api/webhooks/<provider>` cho webhook; `/api/cron/<job>` cho cron.
2. Error envelope duy nhất: `{ "error": { "code": "<ErrorCode>", "message": "...", "details"?: {...} } }` với status từ
   `HTTP_STATUS` trong `backend/api/src/errors.ts`. Thành công: trả object/`{ data, nextCursor }` — không bọc `ok: true`.
3. Không bao giờ trả stack trace, message Postgres, hay tên bảng ra ngoài.
4. Mọi endpoint không phải webhook/cron phải xác thực người dùng (Supabase session hoặc Bearer JWT) và gọi guard (`requireOwnerSession`/`requireTenant`).
5. Webhook: xác thực **trước** mọi xử lý; sai → `401`, không tiết lộ lý do chi tiết. Idempotent bằng unique key DB.
6. Cron endpoint: kiểm tra header bí mật (ví dụ `Authorization: Bearer ${CRON_SECRET}`) bằng so sánh constant-time.
7. Breaking change (xóa field, đổi kiểu, đổi nghĩa) → version mới `/api/v2`; thêm field optional không phá vỡ.
8. Giới hạn kích thước: từ chối body > giới hạn hợp lý (ví dụ 1 MB JSON) bằng `413`; upload file đi qua Supabase Storage signed upload, không qua JSON.
9. Tiền trong JSON là số nguyên VND; thời gian là ISO 8601 có timezone.

## Best Practices
### Khung Route Handler chuẩn
```ts
// frontend/web/src/app/api/v1/invoices/route.ts
import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { AppError, HTTP_STATUS } from '@/lib/errors';
import { requireOwnerSession } from '@/lib/auth/guards'; // ownerId lấy từ session/Bearer JWT, không từ query
import { getDataSource } from '@/lib/data-source';

export const dynamic = 'force-dynamic';

const querySchema = z.object({
  status: z.enum(['draft', 'issued', 'partially_paid', 'paid', 'overdue', 'void']).optional(),
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export async function GET(req: NextRequest) {
  try {
    const q = querySchema.safeParse(Object.fromEntries(req.nextUrl.searchParams));
    if (!q.success) throw new AppError('VALIDATION_ERROR', 'Tham số không hợp lệ.', q.error.flatten().fieldErrors);
    const { ownerId } = await requireOwnerSession('invoice.view');
    const page = await (await getDataSource()).listInvoices(ownerId, { status: q.data.status }); // + cursor khi bổ sung phân trang
    return NextResponse.json(page); // { data: [...], nextCursor: string | null }
  } catch (err) {
    return errorResponse(err);
  }
}

function errorResponse(err: unknown) {
  const e = err instanceof AppError ? err : new AppError('INTERNAL_ERROR', 'Đã có lỗi xảy ra.');
  return NextResponse.json(
    { error: { code: e.code, message: e.message, details: e.fieldErrors } },
    { status: HTTP_STATUS[e.code] },
  );
}
```
Đặt `errorResponse` vào `frontend/web/src/lib/http.ts` để dùng chung.

### Cursor pagination
- Cursor = base64url của `{ createdAt, id }`; truy vấn `order by created_at desc, id desc`, lấy `limit + 1` dòng để biết còn trang.
- Supabase: điều kiện keyset `(created_at, id) < (c, i)` khó biểu diễn bằng filter đơn → dùng `.or(\`created_at.lt.${c},and(created_at.eq.${c},id.lt.${i})\`)` hoặc Postgres function. Index `(owner_id, created_at desc, id desc)` (postgresql-expert).
- Offset pagination chỉ cho bảng nhỏ trong dashboard nội bộ.

### Idempotency-Key (POST tạo tài nguyên từ client ngoài)
Client gửi header `Idempotency-Key: <uuid>`. Server lưu `(owner_id, key, request_hash, response_status, response_body)`
trong bảng riêng (cần migration — đề xuất `api_idempotency_keys`, chưa có trong domain-model → bàn với database-architect).
Cùng key + cùng hash → trả lại response cũ; cùng key khác hash → `409`. Hết hạn sau 24h.

### Rate limiting
Cần store dùng chung (serverless không có bộ nhớ chung giữa instance). Lựa chọn:
- Redis managed (ví dụ Upstash) với thư viện rate-limit của họ — chỉ dùng API đúng theo tài liệu của gói đã cài.
- Bảng Postgres + function `fixed window` (đủ cho tải nhỏ của đồ án).
Áp dụng tối thiểu: đăng nhập/OTP, endpoint AI, endpoint công khai. Trả `429` + `Retry-After`.

### Webhook receiver chung
```ts
// frontend/web/src/app/api/webhooks/<provider>/route.ts
import { timingSafeEqual } from 'node:crypto';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function safeEqual(a: string, b: string) {
  const ab = Buffer.from(a); const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

export async function POST(req: Request) {
  const raw = await req.text();                         // raw body trước — cần cho HMAC
  if (!verify(req.headers, raw)) return new Response('Unauthorized', { status: 401 });
  let payload: unknown;
  try { payload = JSON.parse(raw); } catch { return new Response('Bad Request', { status: 400 }); }
  // 1) validate bằng Zod  2) INSERT sự kiện với unique (provider, provider_event_id) — trùng → trả 200 luôn
  // 3) xử lý nhanh (hoặc đánh dấu để job xử lý)  4) trả 2xx theo yêu cầu của provider
  return Response.json({ success: true });
}
```
Chi tiết SePay (header, payload, response, route mẫu) thuộc payment-integration: [sepay-webhook.md](../payment-integration/references/sepay-webhook.md) — không chép lại ở đây.

### CORS
Mặc định không bật (cùng origin). Nếu mobile/đối tác gọi từ trình duyệt: whitelist origin từ env, xử lý `OPTIONS`,
không dùng `*` cùng credentials.

## Error Prevention
| Lỗi | Phòng tránh |
|---|---|
| Parse JSON trước khi verify chữ ký → hash sai | Luôn `req.text()` rồi verify rồi `JSON.parse` |
| So sánh secret bằng `===` (timing attack) | `timingSafeEqual` sau khi so độ dài |
| Webhook trả 500 khi trùng → provider retry vô hạn | Trùng unique → trả 2xx |
| Route GET bị cache tĩnh | `dynamic = 'force-dynamic'` hoặc dùng request data |
| Edge runtime thiếu `node:crypto` | `runtime = 'nodejs'` |
| Lộ dữ liệu chủ nhà khác khi nhận `ownerId` từ query | Guard xác minh employee với `ownerId` |
| Offset pagination chậm/không ổn định | Keyset cursor |
| Đổi schema response làm hỏng client | Versioning + test contract |

## Testing
- Gọi handler trực tiếp trong Vitest: `await GET(new NextRequest('http://localhost/api/v1/invoices?ownerId=...'))` và
  kiểm tra status + body (đặt mock cho guard).
- Webhook: test thiếu/sai secret → 401; body không phải JSON → 400; gửi cùng sự kiện 2 lần → lần 2 vẫn 200 và DB chỉ 1 dòng.
- Pagination: tạo 45 bản ghi, duyệt `limit=20` → 20/20/5, không trùng, không sót.
- Rate limit: vượt ngưỡng → 429 có `Retry-After`.
- Contract: validate response mẫu với schema trong `docs/api/openapi.yaml`.

## Project Integration
- Endpoint dự kiến: `POST /api/webhooks/sepay`, `GET /api/cron/generate-invoices`, `GET /api/cron/mark-overdue`,
  `GET /api/v1/invoices`, `GET /api/v1/invoices/{id}/qr` (ảnh QR — qr-code-engineering), `POST /api/v1/ai/chat` (stream — ai-engineering).
- Helper chung: `frontend/web/src/lib/http.ts` (`errorResponse`, `parseJson` có giới hạn size), `frontend/web/src/lib/webhooks.ts` (`safeEqual`).
- Tài liệu: `docs/api/openapi.yaml` (technical-documentation duy trì cách trình bày).
- Phối hợp: backend-engineering (service), payment-integration (SePay), cybersecurity-audit (review endpoint công khai),
  saas-architecture (cron job), testing-automation.
