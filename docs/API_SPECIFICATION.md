# API_SPECIFICATION — Homi

> Phiên bản 2.0 · 2026-12-07. Nguồn sự thật: `backend/api/src/mutations/index.ts` (chữ ký),
> `packages/schemas/src/*` (input), `packages/types/src/result.ts` (kết quả & mã lỗi).
> Trạng thái triển khai từng hàm: xem [DEVELOPMENT_STATUS.md](DEVELOPMENT_STATUS.md).

## 1. Nguyên tắc chung
- Web: thao tác ghi đi qua **Server Actions** (`'use server'`) → gọi `mutations.*` của `@smarthost/api-client`.
- Mobile: gọi trực tiếp `mutations.*` với Supabase client theo session người thuê (RLS áp dụng).
- `ownerId` **luôn** lấy từ session phía server (SessionUser.ownerId), không nhận từ form/body.
- Mọi input validate bằng Zod phía server, kể cả khi client đã validate.
- Ở `DATA_MODE=demo`, mọi thao tác ghi trả `DEMO_READ_ONLY`.

### 1.1 Kết quả
```ts
type ActionResult<T> = { ok: true; data: T } | { ok: false; error: { code: ErrorCode; message: string; fieldErrors?: Record<string, string[]> } };
```
`message` tiếng Việt, an toàn hiển thị; không chứa SQL, stack trace hay secret.

### 1.2 Mã lỗi (`ERROR_CODES`)
| Code | HTTP (route handler) | Khi nào |
|---|---|---|
| `VALIDATION_ERROR` | 400 / 422 | Input sai schema; `fieldErrors` theo tên trường |
| `UNAUTHENTICATED` | 401 | Chưa đăng nhập / session hết hạn |
| `FORBIDDEN` | 403 | Không đủ quyền (capability hoặc RLS `42501`) |
| `NOT_FOUND` | 404 | Không có bản ghi hoặc không thuộc phạm vi người dùng |
| `CONFLICT` | 409 | Trùng unique, trùng thời gian hợp đồng, hóa đơn không thể thanh toán/hủy |
| `RATE_LIMITED` | 429 | Vượt giới hạn tần suất |
| `PAYMENT_ERROR` | 400 | Lỗi nghiệp vụ thanh toán |
| `PLAN_LIMIT_REACHED` | 402/409 | Vượt giới hạn gói |
| `DEMO_READ_ONLY` | 403 | Ghi trong chế độ demo |
| `NOT_CONFIGURED` | 503 | Chưa cấu hình Supabase / dịch vụ ngoài |
| `EXTERNAL_SERVICE_ERROR` | 502 | SePay/AI/OCR lỗi |
| `INTERNAL_ERROR` | 500 | Lỗi không xác định (đã log phía server) |

Ánh xạ lỗi Postgres → AppError: `fromPostgrestError()` trong `backend/api/src/errors.ts`
(`23505→CONFLICT`, `23503/23514→VALIDATION_ERROR`, `23P01→CONFLICT`, `42501→FORBIDDEN`, `PGRST116→NOT_FOUND`,
DB function `raise exception 'CODE' using errcode='P0001'` → mã nghiệp vụ tương ứng).

## 2. Thao tác ghi theo module

| Module | Mutation (`mutations.*`) | Input schema | Trả về | Quyền (capability) |
|---|---|---|---|---|
| Khu trọ | `createProperty`, `updateProperty`, `archiveProperty` | `propertyInputSchema`; sửa: `propertyUpdateSchema` `{ propertyId, data }` | `{ id }` | `property.manage` |
| Tòa nhà | `createBuilding` (tạo cả tầng) | `buildingInputSchema` | `{ id }` | `property.manage` |
| Phòng | `createRoom`, `updateRoom` (không đổi tòa; tầng phải cùng tòa — FK `(building_id, floor_id)`), `updateRoomStatus` | `roomInputSchema`, `roomUpdateSchema` `{ roomId, data }`, `roomStatusUpdateSchema` | `{ id }` | `room.manage` |
| Người thuê | `createTenant`, `updateTenant` (server tiêm `hashIdNumber`; để trống CCCD khi sửa = giữ nguyên) | `tenantInputSchema`, `tenantUpdateSchema` `{ tenantId, data }` | `{ id }` | `tenant.manage` |
| | `inviteTenantAccount` (→ `invite_tenant_account()`; không gửi email, không tiết lộ email đã đăng ký hay chưa) | `tenantInviteSchema` `{ tenantId, email }` | `{ id, joinUrl }` (action web) | `tenant.manage` (DB: OWNER/MANAGER) |
| Lời mời | `acceptTenantInvitation`, `acceptEmployeeInvite` — người được mời tự nhận, chỉ lời mời gửi tới email **đã xác nhận** của họ; đọc bằng `listMyInvitations` (`my_pending_invitations()`) | `invitationAcceptSchema` `{ kind, invitationId }` | `{ next }` (action web) | người đăng nhập |
| Hợp đồng | `createContract`, `terminateContract` | `contractInputSchema`, `terminateContractSchema` | `{ id }` | `contract.manage` |
| Điện nước | `upsertUtilityReading` | `utilityReadingInputSchema` | `{ id }` | `utility.record` |
| Hóa đơn | `generateInvoices` | `generateInvoicesSchema` | `{ created, skipped }` | `invoice.manage` |
| | `issueInvoices` | `issueInvoicesSchema` (≤ 200 id) | `{ issued, failed[] }`; hạn đóng theo `payment_due_days` từng hợp đồng | `invoice.manage` |
| | `confirmReadings` | `confirmReadingsSchema` (≤ 500 id, `seenAt`) | `{ confirmed, changed }`; chỉ số sửa sau `seenAt` không được duyệt. `generateInvoices` bỏ qua phòng có chỉ số chưa duyệt và trả `unconfirmed[]` | `invoice.manage` |
| | `restoreProperty` | id khu trọ | `{ id }`; `PLAN_LIMIT_REACHED` khi vượt gói | `property.manage` |
| | `revokeRoomQrCodes` | `roomQrRevokeSchema` | `{ revoked }`; giữ lại mã `keepId` | `room.manage` |
| | `issueInvoice`, `voidInvoice` | `issueInvoiceSchema`, `voidInvoiceSchema` | `{ id }` | `invoice.manage` |
| Thanh toán | `recordCashPayment` (→ `apply_payment()`) | `cashPaymentSchema` (có `idempotencyKey`) | `{ id }` | `payment.record` |
| Sửa chữa | `createMaintenanceRequest` (TENANT hoặc nhân sự; tối đa 3 ảnh `photoPaths`, client tải lên bucket `maintenance-photos` trước khi gửi) | `maintenanceRequestInputSchema` | `{ id }` | `portal.view` / `maintenance.manage` |
| | `updateMaintenanceRequest` | `maintenanceUpdateSchema` | `{ id }` | `maintenance.manage` |
| Nhân viên | `inviteEmployee` | `employeeInviteSchema` (STAFF bắt buộc chọn khu trọ, MANAGER thì không) | `{ id }` | `employee.manage` |
| | `updateEmployee` (→ `update_employee()`), `cancelEmployeeInvite` (→ `cancel_employee_invite()`, chỉ lời mời chưa ai nhận) | `employeeUpdateSchema`, `employeeIdSchema` | `{ id }` | `employee.manage` (DB: OWNER) |
| Dịch vụ của phòng | `saveRoomServices` (→ `save_room_services()`; gửi cả danh sách, giá để trống = theo bảng giá) | `roomServicesSchema` | `{ count }` | `room.manage` (DB: OWNER/MANAGER) |
| Thông báo | `markNotificationRead` | `uuid` | `{ id }` | người nhận |
| Xác minh | `submitOwnerVerification` (trình duyệt tải giấy tờ thẳng vào bucket riêng tư `verification-documents/{ownerId}/verification/…`, server kiểm tra lại tiền tố đường dẫn) | `ownerVerificationSchema` | `{ id }` | OWNER |
| | `reviewOwnerVerification` | `reviewVerificationSchema` | `{ id }` | `admin.manage` |

Web gọi các mutation trên qua Server Actions trong `frontend/web/src/lib/server/{owner,portal,admin,invitation}-actions.ts` (`guardedAction`: đăng nhập → quyền → Zod → `DEMO_READ_ONLY` ở chế độ demo → client RLS). Trang `/invitations` (mọi người đã đăng nhập) liệt kê và nhận lời mời.

Auth (Supabase Auth, không qua mutations): đăng ký `signUpSchema`, đăng nhập `signInSchema`, quên mật khẩu `forgotPasswordSchema`, đặt mật khẩu mới `resetPasswordSchema`.
Liên kết trong email đặt lại mật khẩu mở `/auth/confirm` (nhận `?code=` hoặc `?token_hash=&type=recovery`) rồi sang `/reset-password`. Cần khai báo
`<SITE_URL>/auth/confirm` ở Supabase → Authentication → URL Configuration → Redirect URLs, và Site URL = `<SITE_URL>`.

## 3. Thao tác đọc
Toàn bộ qua `SmartHostDataSource` (31 phương thức, nhóm Owner / Shared / Tenant / Admin) — xem
`packages/types/src/data-source.ts`. Ví dụ: `getOwnerOverview(ownerId)`, `listInvoices(ownerId, { status, period, search })`,
`getTenantHome(userId)`, `getPlatformOverview()`.

## 4. Route Handlers

### 4.1 `POST /api/webhooks/sepay`
- Runtime Node.js; đọc raw body `await req.text()` trước khi parse.
- Header: `Authorization: Apikey <khóa>`. Có hai loại khóa:
  - Khóa chung `SEPAY_WEBHOOK_API_KEY` của nền tảng (so sánh constant-time): nhận giao dịch của mọi tài khoản đã đăng ký.
  - Khóa riêng chủ nhà tạo ở Cài đặt → Tự khớp chuyển khoản (tra theo SHA-256 qua `use_sepay_key`): chỉ tính cho tài khoản nhận tiền
    và hóa đơn của chính họ. Giao dịch vào tài khoản khác trả 200 nhưng không lưu. `provider_event_id` = `own:<owner_id>:<id>`.
  - Một giao dịch đến qua cả hai khóa chỉ tính một lần; bản sau ghi `ignored` / `DUPLICATE_DELIVERY`.
- Body (xác minh với tài liệu SePay):
```json
{ "id": 92704, "gateway": "Vietcombank", "transactionDate": "2026-12-07 10:15:00", "accountNumber": "0011001234567",
  "code": null, "content": "NGUYEN VAN A SH7K2Q9MXA", "transferType": "in", "transferAmount": 3500000,
  "accumulated": 19077000, "subAccount": null, "referenceCode": "MBVCB.3278907687", "description": "" }
```
- Xử lý: `processSepayWebhook(adminClient, rawBody)` (`@smarthost/api-client/server`).
| Kết quả | HTTP | Body |
|---|---|---|
| Thành công / đã xử lý trước đó (trùng) | 200 | `{ "success": true }` |
| Sai API key | 401 | `{ "success": false }` |
| Body sai định dạng | 400 | `{ "success": false, "message": "..." }` |
| Lỗi hệ thống (SePay sẽ retry) | 500 | `{ "success": false }` |

### 4.2 Cron
| Endpoint | Lịch (giờ VN) | Việc |
|---|---|---|
| `GET /api/cron/generate-invoices` | 00:30 hằng ngày | Sinh hóa đơn cho hợp đồng có `billing_day` = hôm nay (idempotent) |
| `GET /api/cron/mark-overdue` | 01:00 hằng ngày | `activate_started_contracts` → `purge_old_viewing_requests` → `mark_overdue_invoices()` → `remind_due_invoices()`; mỗi bước ghi một dòng `cron_runs`, bước phụ lỗi không chặn bước chính |
Header bắt buộc `Authorization: Bearer <CRON_SECRET>`; sai → 401. Trả `{ ok, processed }`.

`mark-overdue` còn có bước cuối `send-push`: gửi thông báo đẩy còn chờ.

`POST /api/push/dispatch`: database gọi khi có thông báo mới. `Authorization: Bearer <PUSH_DISPATCH_SECRET>`; sai → 401, chưa cấu hình → 503, đúng → 202 rồi gửi sau khi trả lời. Xem `PUSH_NOTIFICATIONS.md`.

### 4.3 `/r/[token]` (trang công khai)
Gọi `room_qr_is_valid(sha256(token))`: mã không có thật, đã hủy hoặc của phòng ngừng sử dụng → “Mã QR không hợp lệ”. Trang không hiện phòng hay tên người; mọi nút đi qua đăng nhập. Không tra được (demo, lỗi DB) thì coi là hợp lệ.

## 5. Phiên bản & tương thích
API nội bộ (server actions) không version. Nếu mở API công khai cho đối tác/mobile ngoài Supabase: tiền tố `/api/v1`,
cursor pagination, `Idempotency-Key` cho POST — xem skill `api-engineering`.
