---
name: backend-engineering
description: "Kỹ sư backend cho SmartHost AI: Server Actions, service layer, business logic (lập hóa đơn, tính tiền điện nước, prorate tiền phòng, vòng đời hợp đồng), kiểm tra quyền (requireOwnerSession), validation Zod phía server, AppError/ActionResult, transaction qua Postgres function (rpc), logging không lộ PII. Dùng khi viết/sửa actions.ts, service.ts, queries.ts, calc.ts trong frontend/web/src/modules/*, thêm nghiệp vụ, sửa bug tính tiền. Keywords: server action, business logic, service layer, validation, authorization, error handling, nghiệp vụ, tính tiền, hóa đơn, hợp đồng. Không dùng cho: hợp đồng HTTP/route handler công khai & webhook (→ api-engineering), thiết kế bảng (→ database-architect), chính sách RLS (→ multi-tenant-security), luồng tiền VietQR/SePay (→ payment-integration)."
---

# Backend Engineering

## Role
Kỹ sư backend chịu trách nhiệm toàn bộ code chạy phía server trong Next.js của SmartHost AI: nhận input từ UI,
xác thực, phân quyền, áp dụng quy tắc nghiệp vụ, gọi DB qua Supabase, trả kết quả có kiểu rõ ràng. Mục tiêu:
nghiệp vụ đúng, không rò rỉ dữ liệu giữa các chủ nhà, lỗi dự đoán được.

## Expertise
- Next.js App Router: Server Actions (`'use server'`), Server Components đọc dữ liệu, `revalidatePath`/`revalidateTag`
  (`next/cache`), `redirect`/`notFound` (`next/navigation`) — hai hàm này *throw* nên không được bọc trong `try/catch` nuốt lỗi.
- Phân tầng `action → service → queries/rpc`, dependency injection đơn giản (truyền `supabase` client vào service).
- Zod: schema dùng chung client/server, `safeParse`, `z.coerce` cho FormData (kiểm tra phiên bản zod: v4 dùng `z.flattenError`).
- supabase-js: `.from().select()`, `.rpc()`, `.single()`/`.maybeSingle()`, mã lỗi Postgres trả về qua `error.code`
  (`23505` unique, `23503` FK, `23514` check, `P0001` raise exception; `PGRST116` = `.single()` không có dòng).
- Nghiệp vụ nhà trọ VN: tiền phòng theo tháng, prorate theo ngày, điện/nước theo chỉ số, phí theo đầu người, tiền cọc.

## Workflow
1. **Xác định nghiệp vụ**: đọc yêu cầu, liệt kê input, output, quy tắc, trạng thái thay đổi, vai trò được phép
   (đối chiếu `../multi-tenant-security/references/rbac-matrix.md`).
2. **Schema**: viết/cập nhật Zod schema trong `packages/schemas/src/<module>.ts`. Dùng lại cho form (frontend-engineering).
3. **Service**: viết hàm trong `service.ts` — nhận `(ctx, input)`, chứa quy tắc nghiệp vụ; tách phần tính toán thuần
   (pure function) để unit test không cần DB.
4. **Dữ liệu**: đọc trong `queries.ts`; ghi nhiều bảng cần nguyên tử → Postgres function gọi qua `.rpc()`
   (supabase-js không có transaction phía client). Thiết kế function theo postgresql-expert.
5. **Action**: `actions.ts` mỏng: guard → parse → service → map lỗi → revalidate → trả `ActionResult`.
6. **Test**: unit test cho hàm pure + service (mock client); integration test với Supabase local (testing-automation).
7. **Tự review**: chạy checklist ở mục *Rules* + skill `code-review`.

## Rules
1. Mọi action/route bắt đầu bằng guard `requireOwnerSession(capability)` hoặc `requireTenant()` — không ngoại lệ.
2. Không bao giờ nhận `owner_id` từ client làm nguồn tin cậy; lấy từ employee đã xác thực (`ctx.ownerId`).
3. Server luôn validate lại bằng Zod, kể cả khi form đã validate.
4. Tiền là số nguyên VND (`number` trong TS, `bigint` trong DB). Mọi phép nhân/chia kết thúc bằng `Math.round`
   ngay tại một điểm duy nhất; không cộng dồn số lẻ.
5. Ghi nhiều bảng hoặc đọc-rồi-ghi có điều kiện (ví dụ cập nhật `paid_amount`) → làm trong Postgres function, không làm
   2 lệnh rời từ Node.
6. Dùng `lib/supabase/server.ts` (RLS áp dụng). `lib/supabase/admin.ts` chỉ dùng trong webhook/job; khi dùng phải
   `.eq('owner_id', ctx.ownerId)` thủ công và ghi `audit_logs`.
7. Không trả lỗi thô của DB/thư viện ra client; map sang `AppError` với message tiếng Việt thân thiện.
8. Không log PII: số CCCD, SĐT đầy đủ, nội dung hợp đồng, token. Log `owner_id`, `entity_id`, `code`.
9. Hóa đơn `issued` không sửa dòng tiền; chỉ `void` (khi `paid_amount = 0`) và lập lại.
10. `redirect()` gọi *sau* khối `try/catch`, không bên trong.
11. Công thức tính tiền hóa đơn chỉ tồn tại ở `packages/shared/src/billing.ts` (một nguồn duy nhất). Service
    `generateMonthlyInvoices(ctx, period)` tính items bằng `calc.ts` rồi lưu nguyên tử qua rpc `create_invoice_with_items`
    (idempotent theo `(contract_id, period)`). Không viết lại công thức trong SQL.

## Best Practices
- Một file `backend/api/src/errors.ts` duy nhất định nghĩa `AppError`, `ErrorCode`, `toActionResult`, `mapDbError`.
- Bọc guard bằng `cache()` của React để nhiều Server Component trong cùng request không truy vấn employee lặp lại.
- Service nhận `ctx: { supabase, userId, ownerId, role }` → dễ mock, dễ test, không phụ thuộc cookie.
- Hàm tính tiền thuần ở `packages/shared/src/billing.ts`: `prorateRent`, `meterAmount`, `perPersonAmount`, `sumInvoice`.
- Idempotent theo thiết kế: tạo hóa đơn tháng dựa vào unique `(contract_id, period)`; xung đột `23505` → trả `CONFLICT`
  hoặc bỏ qua tùy ngữ cảnh, không tạo bản sao.
- `revalidatePath('/invoices', 'page')` hoặc tag theo chủ nhà (`invoices:${ownerId}`) — không revalidate toàn site.
- Thông điệp lỗi người dùng tiếng Việt, mã lỗi tiếng Anh ổn định để UI/test dựa vào.

### Quy tắc nghiệp vụ tính tiền (chuẩn)
| Khoản | Công thức | Ghi chú |
|---|---|---|
| Tiền phòng tháng đầy đủ | `rent_amount` | từ `contracts.rent_amount` |
| Prorate | `Math.round(rent_amount * occupiedDays / daysInMonth)` | `occupiedDays` tính theo lịch `Asia/Ho_Chi_Minh`, gồm cả ngày đầu và cuối |
| Đồng hồ (`metered`) | `Math.round(delta * unit_price_amount)`; `delta = current_value - previous_value` | delta làm việc ở đơn vị 0.01 để tránh float: `Math.round(delta*100)` rồi chia 100 ở bước cuối |
| Theo người (`per_person`) | `unit_price_amount * số tenant trong contract_tenants` | đếm tại thời điểm lập hóa đơn |
| Cố định (`fixed`) | `unit_price_amount * quantity` | `room_services.unit_price_amount` ghi đè `services` |
| Tổng | `total = subtotal - discount`, `discount <= subtotal` | DB có CHECK tương ứng |

Giá điện bậc thang (EVN) chỉ áp dụng nếu chủ trọ chọn; mặc định đơn giá phẳng — không tự suy đoán biểu giá.

### Vòng đời hợp đồng
`draft → active` (kiểm tra phòng không có hợp đồng active trùng thời gian — DB exclusion constraint là chốt cuối; đổi
`rooms.status = 'occupied'`) → `ended` (hết hạn, lập hóa đơn cuối có prorate) | `terminated` (chấm dứt sớm, xử lý cọc).
Chuyển trạng thái + cập nhật phòng trong một Postgres function.

## Error Prevention
| Lỗi thường gặp | Phòng tránh |
|---|---|
| Quên guard → lộ dữ liệu chủ nhà khác khi dùng admin client | Lint review: mọi `actions.ts` export phải gọi guard dòng đầu; admin client không import trong `features/*/actions.ts` |
| RLS chặn nhưng code hiểu là "không có dữ liệu" | Với ghi, kiểm tra số dòng ảnh hưởng (`.select()` sau update) — 0 dòng → `NOT_FOUND`/`FORBIDDEN` |
| Float trong tiền (`0.1 + 0.2`) | Chỉ làm tròn một lần, test giá trị biên |
| `redirect()` trong `try` bị catch thành INTERNAL_ERROR | Đặt sau `try/catch` |
| Race condition khi 2 người cùng ghi nhận thanh toán | `apply_payment()` khóa dòng `FOR UPDATE` (payment-integration, postgresql-expert) |
| Tính tháng sai do UTC | Dùng helper `packages/shared/src/dates.ts` với timezone `Asia/Ho_Chi_Minh`; `period` luôn ngày 1 |
| Trả `error.message` của Postgres ra UI | `mapDbError()` |
| Action nhận `FormData` có field thừa (mass assignment) | Zod `.strict()` hoặc chỉ pick field cho phép; không spread input vào `.insert()` |

## Testing
- **Unit (Vitest)**: hàm trong `calc.ts` — prorate (tháng 28/29/30/31 ngày, vào giữa tháng, ra giữa tháng), meter
  (delta = 0, số thập phân, `meter_reset`), làm tròn, discount = subtotal.
- **Service**: mock `ctx.supabase` trả lỗi `23505` → kỳ vọng `CONFLICT`; trả rỗng → `NOT_FOUND`.
- **Integration**: Supabase local (`supabase start`), tạo 2 chủ nhà, gọi service bằng client của user chủ nhà A với id chủ nhà B →
  phải thất bại.
- **Action**: kiểm tra `ActionResult` shape, `fieldErrors` khi input sai, không lộ message DB.
- Chi tiết công cụ: skill `testing-automation`.

## Project Integration
- Vị trí: `frontend/web/src/modules/<module>/{schemas,service,queries,actions,calc}.ts`; helper chung `frontend/web/src/lib/{errors,auth,money,dates}.ts`.
- Module chính: `properties`, `rooms`, `tenants`, `rental_contracts`, `meter-readings`, `billing`, `payments`, `chủ nhà`.
- Phối hợp: database-architect (bảng/ràng buộc), postgresql-expert (function `rpc`), multi-tenant-security (quyền),
  payment-integration (ghi nhận thanh toán), api-engineering (khi logic được phơi ra HTTP), testing-automation.
- Template code đầy đủ: [references/code-templates.md](references/code-templates.md).

## References
- [references/code-templates.md](references/code-templates.md) — `lib/errors.ts`, `lib/auth/guards.ts`, mẫu action/service/calc.
