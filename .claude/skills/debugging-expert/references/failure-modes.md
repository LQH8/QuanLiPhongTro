# Failure Mode Playbooks — SmartHost AI

Mỗi playbook: Dấu hiệu → Chẩn đoán → Sửa đúng → Regression test.

## 1. RLS trả về rỗng / ghi 0 dòng
**Dấu hiệu:** trang danh sách trống; update báo thành công nhưng dữ liệu không đổi.
**Chẩn đoán:**
1. Xác nhận user: trên server dùng `supabase.auth.getUser()` — có `user.id` không?
2. `select * from employees where user_id = '<id>'` (bằng quyền postgres, local) — có dòng `status = 'active'` đúng `owner_id`?
3. Chạy query với JWT user (xem SKILL.md) — rỗng → policy chặn. Đọc policy: `select * from pg_policies where tablename = 'invoices';`
4. Helper `private.has_owner_access()` có `security definer` + `set search_path = ''` và tham chiếu bảng đủ schema không?
**Sửa đúng:** sửa dữ liệu employee hoặc policy (theo multi-tenant-security). **Sai:** đổi sang admin client.
**Test:** pgTAP: member thấy dữ liệu; non-member không thấy.

## 2. Hydration mismatch
**Dấu hiệu:** cảnh báo "Text content does not match server-rendered HTML" / "Hydration failed".
**Nguyên nhân hay gặp:** `new Date().toLocaleDateString()` không truyền `timeZone` → server (UTC trên Vercel) và
browser (UTC+7) ra ngày khác; `Intl.NumberFormat` khác locale; `Math.random()`/`Date.now()` trong render; extension trình duyệt
chèn thuộc tính; thẻ HTML lồng không hợp lệ.
**Sửa đúng:** format bằng helper cố định `locale: 'vi-VN'`, `timeZone: 'Asia/Ho_Chi_Minh'`; giá trị "thời điểm hiện tại"
tính ở server và truyền xuống; nội dung chỉ-client đặt trong `useEffect`. Tránh rải `suppressHydrationWarning`.
**Test:** E2E bắt lỗi console trên trang bị ảnh hưởng.

## 3. Session/cookie không refresh
**Dấu hiệu:** bị đăng xuất ngẫu nhiên, Server Component thấy user null trong khi client thấy đã đăng nhập.
**Chẩn đoán:** middleware/proxy có gọi Supabase để refresh token và trả về response mang cookie mới không? `matcher` có loại trừ
nhầm route? Server Component không ghi được cookie — `setAll` trong server client phải bọc try/catch (theo mẫu `@supabase/ssr`)
và việc refresh phải xảy ra ở middleware/proxy.
**Sửa đúng:** theo hướng dẫn chính thức `@supabase/ssr` cho phiên bản Next.js đang dùng (supabase-expert sở hữu mẫu code).
**Test:** E2E: đăng nhập, chờ/giả lập token hết hạn (hoặc xóa access token cookie), điều hướng → vẫn đăng nhập.

## 4. Server Action lỗi bị che
**Dấu hiệu:** production chỉ thấy thông báo chung + `digest`; dev thấy lỗi đầy đủ.
**Nguyên nhân:** Next.js không gửi message lỗi server sang client ở production (bảo vệ thông tin).
**Sửa đúng:** lỗi nghiệp vụ dự kiến → `return { ok: false, error: { code, message } }` (CLAUDE.md §8); chỉ `throw` lỗi
bất ngờ và log server kèm `requestId`. Tìm digest trong Vercel logs.
**Test:** unit/integration assert `result.ok === false && result.error.code === 'VALIDATION_ERROR'`.

## 5. Webhook SePay không tới / không khớp
**Chẩn đoán theo thứ tự:**
1. Request có tới server không? Log dòng đầu tiên trong `frontend/web/src/app/api/webhooks/sepay/route.ts` (không log toàn bộ body).
2. Môi trường local: SePay không gọi được `localhost` → dùng tunnel (cloudflared/ngrok) cho URL tạm.
3. Middleware/proxy có redirect `/api/webhooks/*` sang `/login`? → loại trừ trong `matcher`.
4. Vercel Deployment Protection chặn preview URL?
5. Auth header sai → handler trả 401 → SePay retry (xem payment-integration về định dạng header).
6. Tới nhưng `match_status = 'unmatched'` → so `content` với regex `payment_code`; ngân hàng có thể thêm tiền tố/hậu tố,
   viết hoa/thường, bỏ ký tự.
**Sửa đúng:** theo payment-integration; dữ liệu `payment_webhook_events.raw` là nguồn để replay local.
**Test:** integration test với payload fixture thật đã ẩn danh.

## 6. Lệch múi giờ → sai kỳ `period`
**Ví dụ lỗi:** `new Date(2026, 11, 1).toISOString().slice(0, 10)` chạy ở máy UTC+7 → `'2026-11-30'`.
**Sửa đúng:** tính kỳ từ thành phần ngày theo `Asia/Ho_Chi_Minh` (ví dụ `Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' })`
→ `YYYY-MM-DD`, lấy `YYYY-MM-01`), hoặc tính ở Postgres: `date_trunc('month', now() at time zone 'Asia/Ho_Chi_Minh')::date`.
Cột `period` là `date` — truyền chuỗi `'YYYY-MM-01'`, không truyền `Date` object.
**Test:** fake time tại `2026-11-30T17:30:00Z` (00:30 ngày 1/12 giờ VN) → period `2026-12-01`.

## 7. bigint / number
- Cột `bigint` qua supabase-js đến dưới dạng JSON number; VND an toàn trong `Number.MAX_SAFE_INTEGER`. Không chuyển sang float
  bằng phép chia trung gian; chia (ví dụ chia tiền theo đầu người) phải làm tròn có quy tắc và dồn phần dư vào một dòng.
- Input từ form là string có dấu chấm phân cách (`1.500.000`) → parse bằng helper bỏ ký tự không phải số, rồi zod `int().nonnegative()`.
- `numeric` (chỉ số đồng hồ) có thể đến dạng number hoặc string tùy cấu hình — kiểm tra kiểu thực tế, không giả định.

## 8. Cache Next.js trả dữ liệu cũ
**Chẩn đoán:** dữ liệu đúng trong DB nhưng UI cũ → sau Server Action có gọi `revalidatePath('/invoices', 'page')`
hoặc `revalidateTag` tương ứng không? Hành vi cache mặc định khác nhau giữa các bản Next.js — kiểm tra phiên bản.
**Test:** E2E: thao tác → assert UI cập nhật không cần reload.

## 9. Env thiếu / sai môi trường
`frontend/web/src/lib/env.ts` validate bằng zod khi khởi động → lỗi rõ ràng thay vì `undefined` lan truyền.
Kiểm tra env có được đặt cho đúng môi trường Vercel (Production/Preview/Development) không.

## 10. Lỗi constraint thường gặp → thông báo người dùng
| SQLSTATE | Ý nghĩa SmartHost | Mã lỗi app |
|---|---|---|
| 23505 | trùng `invoice_no`, trùng hóa đơn cùng kỳ, trùng webhook | `CONFLICT` |
| 23P01 | hợp đồng `active` chồng thời gian trên cùng phòng | `CONFLICT` |
| 23514 | vi phạm check (chỉ số giảm, tiền âm) | `VALIDATION_ERROR` |
| 23503 | tham chiếu sai/khác tenant (FK kép) | `VALIDATION_ERROR` hoặc `NOT_FOUND` |
| 42501 | RLS/quyền | `FORBIDDEN` |
| 40001/40P01 | xung đột đồng thời | retry có giới hạn, sau đó `CONFLICT` |
