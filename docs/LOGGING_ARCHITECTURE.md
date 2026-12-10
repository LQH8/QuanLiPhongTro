# LOGGING ARCHITECTURE — SmartHost AI

> Phiên bản 1.0 · 2026-12-08 · Trạng thái: **Implemented + unit tested**; ghi vào Supabase thật **chưa kiểm chứng** (chưa có project).
> Liên quan: [PERFORMANCE_ARCHITECTURE.md](PERFORMANCE_ARCHITECTURE.md) · [PRODUCTION_MONITORING.md](PRODUCTION_MONITORING.md) · [SECURITY.md](SECURITY.md)

## 1. Ba loại dữ liệu — ba cơ chế khác nhau

| Loại | Mục đích | Ai ghi | Độ tin cậy | Lưu ở | Giữ trong |
|---|---|---|---|---|---|
| **A. Authentication logs** | Đăng nhập/đăng xuất, thất bại, reset mật khẩu, bị chặn rate limit, dấu hiệu bất thường | **Chỉ backend** (Server Action, service role) | Cao — ghi đồng bộ (await, timeout 1,5 s); lỗi → ghi đầy đủ ra error log | `public.auth_events` | ≥ 1 năm (đề xuất) |
| **B. Audit logs** | Thay đổi dữ liệu quan trọng: phòng, hợp đồng, hóa đơn, thanh toán, tài khoản ngân hàng | **Trigger trong Postgres** (cùng transaction với thay đổi) | Tuyệt đối — không thể có thay đổi mà thiếu audit | `public.audit_logs` (append-only) | Lâu dài (nghĩa vụ tài chính) |
| **C. Application telemetry** | Lỗi frontend, page view, chỉ số kỹ thuật | Trình duyệt / mobile → `POST /api/telemetry` | Best effort — có thể bỏ khi quá tải | `public.telemetry_events` | 30 ngày (`private.purge_telemetry`) |

Log kỹ thuật của server (JSON trên stdout/stderr) là kênh thứ tư: dùng cho vận hành, thu bởi log drain của nền tảng.

Nguyên tắc: **dữ liệu bảo mật và nghiệp vụ (A, B) không bao giờ đi qua đường telemetry (C)** và không bao giờ do frontend tự ghi.

## 2. A — Authentication logs

- Nguồn: `frontend/web/src/lib/observability/auth-events.ts` → `recordAuthEvent(type, {userId, email, metadata})`,
  được gọi trong `frontend/web/src/lib/server/auth-actions.ts` (đăng nhập, đăng ký, quên mật khẩu, đăng xuất, bị chặn).
- Trường: `event_id` (uuid, unique — chống ghi trùng khi backfill), `event_type`, `user_id`, `email_hmac`
  (HMAC-SHA256 với `LOG_HMAC_KEY`; **không lưu email thô**), `ip` (hop đầu của `x-forwarded-for`), `user_agent` (≤256),
  `request_id`, `metadata` (≤2 KB), `created_at`.
- Không fire-and-forget: ghi được `await` với timeout 1,5 s. Nếu DB lỗi/chậm, toàn bộ sự kiện được ghi ra
  `stderr` dạng JSON (`auth_event.write_failed`) — log drain vẫn giữ, có thể backfill nhờ `event_id`. Backend restart
  giữa chừng: Server Action chưa trả kết quả nên người dùng thấy lỗi và thử lại; sự kiện đã xác nhận ghi không bị mất.
- Quyền đọc: RLS — `SUPER_ADMIN` đọc tất cả; người dùng đọc lịch sử đăng nhập của chính mình. Không có policy ghi;
  trigger `auth_events_immutable` chặn UPDATE/DELETE kể cả từ hàm `SECURITY DEFINER`.
- Supabase Auth cũng có nhật ký riêng (`auth.audit_log_entries`) — dùng đối chiếu, không thay thế bảng này
  (xác minh với tài liệu Supabase).

## 3. B — Audit logs

- Ghi bởi trigger `private.audit_row()` trên `invoices`, `payments`, `rental_contracts`, `bank_accounts`, `rooms`
  (bổ sung `rooms` trong migration `20261208000100`). Ghi **trong cùng transaction** với thay đổi → không thể mất hoặc lệch.
- Trường theo yêu cầu: `event_id` (uuid unique), `actor_id` (`auth.uid()`), `owner_id`, `action` (= event_type, ví dụ
  `invoices.update`), `entity_type` (= resource_type), `entity_id` (= resource_id), `created_at` (timestamp),
  `before`/`after` (jsonb), `metadata`. **Cập nhật SEC-015 (migration `20261208000300`):** `x-request-id`, IP và user-agent đến từ
  header mà client có thể tự đặt, nên **không** được ghi vào cột `request_id`/`ip`/`user_agent` như sự thật; chúng nằm ở
  `metadata.client_reported` (request id chỉ nhận khi đúng định dạng) — vẫn dùng để đối chiếu, không dùng làm bằng chứng.
  `proxy.ts` luôn tự sinh trace id mới, không nhận id từ client.
- Truy vết đầu-cuối: `proxy.ts` gán `x-request-id` cho mỗi request → client Supabase phía server gửi header này →
  PostgREST đặt GUC `request.headers` → trigger đọc bằng `private.request_header('x-request-id')`.
  Cùng một `request_id` xuất hiện trong log JSON của app, `auth_events.request_id` và `audit_logs.metadata->client_reported->request_id` (ở audit chỉ để đối chiếu — xem SEC-015).
  (Cơ chế `request.headers` của PostgREST: **xác minh trên Supabase thật** — PGlite không mô phỏng được.)
- Bất biến: trigger `audit_logs_immutable` + không có quyền INSERT/UPDATE/DELETE cho `authenticated`.
  Đọc: `OWNER` thấy audit của mình; `SUPER_ADMIN` thấy tất cả (RLS).

## 4. C — Telemetry: tiếp nhận không làm nghẽn hệ thống

```
Browser/Mobile ──(batch ≤20, mỗi 10 s / khi đầy)──▶ POST /api/telemetry ──(1 RPC / batch)──▶ ingest_telemetry()
   bounded queue (200)                              • ≤32 KB, ≤50 sự kiện, Zod           • 1 INSERT … ON CONFLICT
   backoff + full jitter                            • rate limit IP 120/phút, user 60/phút   (event_id) DO NOTHING
   Retry-After (429/503)                            • redact props                        • clamp thời gian client
   sendBeacon khi ẩn trang                          • 202 / 400 / 413 / 429 / 503
```

| Yêu cầu | Cách đáp ứng |
|---|---|
| Không tạo kết nối DB mới cho mỗi sự kiện | App gọi PostgREST qua HTTP (Supavisor/PostgREST giữ pool). 1 batch = 1 lệnh INSERT. |
| Batch logging | Client gom 20 sự kiện hoặc 10 s (`packages/shared/src/event-buffer.ts`); server từ chối >50 sự kiện, >32 KB. Thông số chỉnh theo kết quả load test. |
| Idempotency | `event_id` sinh ở client; `unique(event_id)` + `ON CONFLICT DO NOTHING`; batch gửi lại → đếm `duplicates`, không ghi trùng. |
| Retry với exponential backoff + jitter | `backoffDelay` = full jitter, trần 60 s; tôn trọng `Retry-After`. |
| Backpressure | 429 khi vượt rate limit; 503 + `Retry-After: 5` khi DB lỗi; queue client giới hạn, bỏ sự kiện cũ nhất và đếm `dropped`. |
| Dead-letter | Batch lỗi vĩnh viễn (400) hoặc hết lượt retry bị bỏ và đếm `failedBatches` ở client; phía server, batch không ghi được trả 503 để client giữ lại. Không có bảng dead-letter riêng: telemetry là best effort — **xem quyết định ở §7**. |
| Frontend không gửi tùy ý | Schema chặt (type `^[a-z0-9_.]{1,64}$`, props ≤2 KB), rate limit, không cho ghi thẳng bảng (không grant). |
| Không ghi sự kiện vô giá trị | Chỉ `page_view` (pathname, không query string) và `client_error` (tối đa 5 lỗi khác nhau/trang). Không heartbeat, không render event. |

Tải mục tiêu (kịch bản kiểm thử, không phải hành vi thật): 1.000 người × 1 sự kiện/5 s ≈ 200 sự kiện/s ≈ **10 request/s
khi gom 20/batch** → ~10 INSERT/s vào Postgres — thấp hơn nhiều so với khả năng của một instance Postgres nhỏ.

## 5. Vì sao không dùng Kafka / RabbitMQ / Redis / worker riêng

| Phương án | Đánh giá ở tải mục tiêu |
|---|---|
| Ghi thẳng 1 sự kiện / 1 INSERT | 200 INSERT/s + 200 request/s — lãng phí, **không chọn** |
| **Batch ở client + 1 INSERT/batch (đã chọn)** | ~10 INSERT/s, không thêm hạ tầng, idempotent, dễ vận hành |
| Queue (Supabase Queues/pgmq, Redis, Kafka) + worker | Cần khi ingestion vượt khả năng ghi đồng bộ hoặc cần xử lý nặng sau khi nhận. Chi phí: thêm thành phần, giám sát queue lag, worker. **Chưa cần**; điểm chuyển đổi: p95 của `/api/telemetry` > 300 ms hoặc DB CPU do telemetry > 20 % trong load test. Khi đó chọn pgmq (Supabase Queues) trước Kafka vì nằm sẵn trong Postgres (xác minh với tài liệu Supabase). |

## 6. Bảo vệ dữ liệu trong log

- `packages/shared/src/redact.ts` áp dụng cho **mọi** log JSON của server (`lib/observability/logger.ts`) và `props` telemetry:
  che theo **tên khóa** (`password`, `token`, `secret`, `authorization`, `cookie`, `api_key`, `cccd`, `id_number`…) và theo
  **mẫu** (JWT, `sb_secret_…`, `Bearer/Apikey …`, dãy 12 số CCCD, email → `n***@domain`), xóa xuống dòng (chống log injection),
  giới hạn độ sâu/kích thước. Có unit test.
- Không bao giờ ghi: mật khẩu, access/refresh token, secret key, số CCCD đầy đủ, nội dung tài liệu định danh.
- Quyền đọc: `auth_events` (admin + chính chủ), `audit_logs` (chủ nhà của dữ liệu + admin), `telemetry_events` (chỉ admin).
- Lưu giữ: telemetry 30 ngày (purge job); counters rate limit 1 ngày; auth/audit theo chính sách lưu trữ của dự án
  (đề xuất ≥ 1 năm; audit tài chính lâu hơn — xác minh yêu cầu pháp lý).

## 7. Quyết định đã ghi nhận
1. Telemetry **không** có dead-letter queue phía server — mất telemetry khi quá tải là chấp nhận được; mất auth/audit thì không
   (hai loại này đi đường đồng bộ/transactional).
2. Rate limit lưu trong bảng `UNLOGGED` của Postgres — mất bộ đếm khi DB crash là chấp nhận được.
3. Bảng log chưa partition: chuyển sang partition theo tháng khi `telemetry_events` > ~50 triệu dòng hoặc purge > 1 phút.

## 8. File liên quan
`backend/supabase/migrations/20261208000100_observability_and_rate_limits.sql` · `frontend/web/src/lib/observability/*` ·
`frontend/web/src/app/api/telemetry/route.ts` · `frontend/web/src/components/shared/telemetry-reporter.tsx` ·
`packages/shared/src/{redact,event-buffer}.ts` · `packages/schemas/src/telemetry.ts`
