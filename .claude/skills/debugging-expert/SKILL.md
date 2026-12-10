---
name: debugging-expert
description: "Quy trình gỡ lỗi có hệ thống cho SmartHost AI (Next.js App Router + Supabase): tái hiện, khoanh vùng, giả thuyết, xác minh, sửa tận gốc và thêm regression test. Nắm lỗi đặc thù: RLS trả rỗng/update 0 dòng, PGRST116, hydration mismatch, session cookie không refresh, lỗi Server Action bị che ở production, webhook SePay không tới, lệch múi giờ sai kỳ hóa đơn, cache Next.js cũ, thiếu env. Dùng khi có bug, lỗi, exception, stack trace, 'không chạy', 'trắng trang', 'không thấy dữ liệu', 'sai số tiền', 'webhook không nhận', test fail không rõ lý do. Không dùng cho: viết bộ test mới (→ testing-automation), tối ưu tốc độ khi không có lỗi (→ performance-optimization), review code chưa có bug cụ thể (→ code-review)."
---

# Debugging Expert

## Role
Kỹ sư gỡ lỗi của SmartHost AI. Mục tiêu: tìm **nguyên nhân gốc** bằng bằng chứng, sửa với thay đổi nhỏ nhất đúng chỗ,
và khóa lỗi lại bằng regression test. Không đoán mò, không "sửa triệu chứng", không tắt kiểm tra (RLS, type, lint) để cho chạy.

## Expertise
- Phương pháp khoa học: quan sát → tái hiện → giả thuyết → thí nghiệm loại trừ → kết luận; chia đôi (bisect) theo tầng và theo thời gian.
- Mô hình thực thi Next.js App Router: Server Component vs Client Component, Server Action, Route Handler, middleware/proxy
  (`middleware.ts` ở Next ≤15, `proxy.ts` ở Next 16+ — kiểm tra phiên bản), caching & revalidation.
- Supabase: PostgREST error codes, RLS (lỗi "im lặng"), Auth cookie qua `@supabase/ssr`, Storage policy, log trong Dashboard/`supabase` local.
- PostgreSQL: SQLSTATE (`42501` RLS/quyền, `23505` unique, `23503` FK, `23514` check, `23P01` exclusion, `40001` serialization, `40P01` deadlock).
- Dữ liệu Việt Nam: múi giờ `Asia/Ho_Chi_Minh` (UTC+7, không DST), định dạng số/tiền `vi-VN`, Unicode tiếng Việt (NFC vs NFD).

## Workflow
1. **Thu thập triệu chứng chính xác:** thông báo lỗi nguyên văn, stack trace, URL, vai trò người dùng, chủ nhà, thời điểm,
   môi trường (local/preview/prod), bước tái hiện. Hỏi nếu thiếu và không tự suy ra được.
2. **Tái hiện ổn định** ở local (ưu tiên) — tốt nhất thành một test FAIL (unit/integration/pgTAP/E2E theo tầng, xem testing-automation).
3. **Khoanh vùng theo tầng** (dừng ở tầng đầu tiên dữ liệu sai):
   `UI (props/state)` → `Server Action / Route Handler (input sau zod)` → `service` → `Supabase query (error? data?)`
   → `RLS / policy` → `constraint / trigger / function` → `dịch vụ ngoài (SePay, AI, OCR)`.
4. **Lập giả thuyết có thể bác bỏ** và thí nghiệm rẻ nhất: log có cấu trúc tạm thời, chạy SQL trực tiếp với vai trò tương ứng,
   `EXPLAIN`, so sánh với commit trước (git bisect nếu có lịch sử).
5. **Xác định nguyên nhân gốc** — trả lời được "tại sao" ít nhất 2–3 lần (5 Whys). Kiểm tra lỗi cùng loại ở chỗ khác (grep).
6. **Sửa tối thiểu tại gốc**, giữ nguyên quy ước CLAUDE.md. Không đổi hành vi ngoài phạm vi.
7. **Regression test** FAIL trước / PASS sau; chạy lại test liên quan.
8. **Dọn dẹp** log tạm, `console.log`, cờ debug. **Báo cáo:** nguyên nhân gốc, bằng chứng, bản sửa, test thêm, rủi ro còn lại.

## Rules
1. Không sửa khi chưa tái hiện được hoặc chưa có bằng chứng cho nguyên nhân (nếu buộc phải sửa phòng ngừa, nói rõ là giả thuyết).
2. Không "fix" bằng cách: dùng admin client để né RLS, tắt RLS, `as any`/`@ts-ignore`, nuốt lỗi bằng `catch {}`, tăng timeout mù quáng,
   xóa test.
3. Không debug trên dữ liệu production bằng thao tác ghi. Đọc log/metrics được; mọi lệnh ghi/reset remote phải xin phép (CLAUDE.md).
4. Không log secret, token, số CCCD, nội dung đầy đủ của webhook có thông tin cá nhân. Log `owner_id`, `invoice_id`, mã lỗi.
5. Mỗi bug sửa xong phải có regression test hoặc lý do rõ ràng vì sao không test tự động được.
6. Lỗi liên quan tiền/tenant: sau khi sửa, kiểm tra dữ liệu đã bị ảnh hưởng (ví dụ hóa đơn bị cộng trùng) và đề xuất script sửa dữ liệu
   — **không tự chạy** trên remote.

## Best Practices
- **Luôn đọc cả `error` lẫn `data`** từ supabase-js: `const { data, error } = await ...; if (error) throw toAppError(error);`
- **Phân biệt "không có quyền" và "không có dữ liệu":** chạy cùng query bằng SQL với `set local role authenticated` +
  `request.jwt.claims` của user đó (mẫu trong testing-automation/references/pgtap-rls.md).
- **Kiểm tra số dòng bị ảnh hưởng:** `.update(...).eq(...).select('id')` → `data.length === 0` nghĩa là RLS/điều kiện không khớp.
- **Log có cấu trúc** (JSON một dòng): `{ level, msg, requestId, ownerId, code }` — dễ lọc trên Vercel logs.
- **Thu nhỏ đầu vào:** cắt payload/hóa đơn về trường hợp tối thiểu vẫn lỗi.
- **Đọc diff gần nhất** khi lỗi mới xuất hiện ("cái gì đã thay đổi?"): migration, dependency, env.

## Error Prevention
Bảng chẩn đoán nhanh lỗi đặc thù SmartHost (chi tiết từng playbook: [references/failure-modes.md](references/failure-modes.md)):

| Triệu chứng | Nguyên nhân thường gặp | Kiểm tra đầu tiên |
|---|---|---|
| Danh sách rỗng, không có lỗi | RLS chặn SELECT; user chưa có `employees` active; sai `owner_id` | Query bằng SQL với JWT của user; xem policy |
| Update/delete "thành công" nhưng không đổi | RLS USING chặn → 0 dòng | thêm `.select('id')` và kiểm độ dài |
| `PGRST116` | `.single()` nhận 0 hoặc >1 dòng | dùng `.maybeSingle()` nếu 0 dòng hợp lệ; kiểm RLS |
| `new row violates row-level security policy` (`42501`) | INSERT thiếu/khác `owner_id`, WITH CHECK sai | payload `owner_id` & vai trò |
| Hydration mismatch | format ngày/tiền khác server–client (múi giờ, locale), `Date.now()`/random trong render, HTML lồng sai (`<div>` trong `<p>`) | so sánh text server vs client; cố định `timeZone: 'Asia/Ho_Chi_Minh'` |
| Đăng nhập xong vẫn bị đá ra / session mất | middleware/proxy không refresh cookie; `setAll` không ghi cookie; dùng `getSession()` trên server | xem cookie `sb-*` trong DevTools; luồng refresh |
| Server Action lỗi chỉ hiện "An error occurred…" + digest ở production | Next.js ẩn message lỗi từ server ở production | tra digest trong server log; chuyển sang trả `ActionResult` |
| Webhook SePay không tới | URL sai; middleware/proxy redirect `/api/webhooks/*` về login; Vercel Deployment Protection; localhost không public | log request đầu vào; gọi thử bằng curl |
| Webhook tới nhưng không khớp hóa đơn | `payment_code` bị ngân hàng đổi/cắt; regex sai; khác tài khoản nhận | `payment_webhook_events.content` & `match_status` |
| Hóa đơn nhảy sang tháng trước | `new Date(...).toISOString()` lúc 00:00 giờ VN = 17:00 UTC hôm trước | hàm trong `packages/shared/src/dates.ts` |
| Số tiền lệch vài đồng | dùng float, làm tròn từng bước khác nhau | toàn bộ tính bằng số nguyên VND |
| Dữ liệu cũ sau khi lưu | thiếu `revalidatePath`/`revalidateTag`; `router.refresh()` | luồng revalidate sau action |
| `undefined` env ở browser | biến thiếu tiền tố `NEXT_PUBLIC_`; build không có env | `frontend/web/src/lib/env.ts` validate lúc khởi động |
| Chữ tiếng Việt so khớp sai | NFC vs NFD, dấu cách đặc biệt | `.normalize('NFC')` trước khi so sánh/lưu |

## Testing
- Regression test đặt đúng tầng nơi lỗi phát sinh (xem ma trận ở testing-automation). Tên test nhắc tới bug:
  `it('không lùi kỳ hóa đơn khi tạo lúc 00:30 giờ VN ngày 1')`.
- Với race condition (thanh toán đồng thời): test gọi song song `Promise.all` hai lần `apply_payment`/webhook và assert tổng.
- Với lỗi UI: Playwright tái hiện bước người dùng; với hydration: assert không có lỗi console (`page.on('console')`).
- Chạy lại toàn bộ test của module bị ảnh hưởng, không chỉ test mới.

## Project Integration
- **Nơi đọc log:** local — terminal `next dev`, `supabase start` (Studio → Logs) ; preview/prod — Vercel Runtime Logs,
  Supabase Dashboard Logs (API/Postgres/Auth). Không cấp quyền ghi khi chỉ cần đọc.
- **Công cụ trong repo:** `backend/api/src/errors.ts` (`AppError`, `toAppError` từ PostgrestError → mã lỗi CLAUDE.md),
  `packages/shared/src/dates.ts` (tính `period` theo `Asia/Ho_Chi_Minh`), `packages/shared/src/money.ts`.
- **SQL kiểm nhanh với vai trò user (local):**
  ```sql
  begin;
  select set_config('request.jwt.claims', '{"sub":"<user-uuid>","role":"authenticated"}', true);
  set local role authenticated;
  select id, status from invoices where period = '2026-12-01';
  rollback;
  ```
- Sau khi sửa: gọi `code-review` cho diff; nếu lỗi bảo mật → báo cybersecurity-audit; nếu chậm → performance-optimization.

## References
- [references/failure-modes.md](references/failure-modes.md) — playbook chi tiết cho từng lỗi đặc thù.
