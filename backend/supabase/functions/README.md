# backend/supabase/functions

Không có Edge Function nào đang được triển khai — đây là lựa chọn có chủ đích:

| Việc | Chạy ở đâu | Lý do |
|---|---|---|
| Webhook SePay (`POST /api/webhooks/sepay`) | Next.js Route Handler trong `frontend/web` (runtime Node.js) | Dùng chung code xử lý `processSepayWebhook()` trong `@smarthost/api-client/server`, test bằng Vitest, deploy cùng web |
| Job hằng ngày (đánh dấu quá hạn, sinh hóa đơn tháng) | `/api/cron/*` (Vercel Cron, header `CRON_SECRET`) hoặc `pg_cron` gọi `public.mark_overdue_invoices()` | Logic nằm trong hàm Postgres, idempotent |

Thư mục này dành cho các tác vụ cần chạy gần database hoặc tách khỏi web ở các phase sau:

- **OCR chỉ số điện nước / CCCD** (Phase 6) — nhận đường dẫn ảnh trong bucket `meter-photos`, gọi engine OCR, trả giá trị + độ tin cậy; người dùng xác nhận trước khi ghi `utility_readings`. Xem skill `ocr-engineering`.
- **AI Assistant** (Phase 6) — tool calling chạy bằng JWT của người dùng để RLS vẫn áp dụng. Xem skill `ai-engineering`.

Khi thêm function: `npx supabase functions new <name>`; secrets đặt bằng `supabase secrets set` (không commit); function gọi DB bằng client mang JWT người dùng, chỉ dùng service role khi bắt buộc và phải tự lọc `owner_id`.
