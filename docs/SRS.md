# SRS — Đặc tả yêu cầu phần mềm Homi

> Smart Rental Management System · Phiên bản 2.0 · 2026-12-07 · Trạng thái: Draft (cần ChatGPT/Codex review)
> Hợp đồng dữ liệu: `packages/types/src/database.ts` · Thiết kế CSDL: [DATABASE_DESIGN.md](DATABASE_DESIGN.md)

## 1. Giới thiệu

### 1.1 Mục đích
Homi là nền tảng SaaS quản lý nhà trọ thông minh gồm **Website** (Next.js) và **Mobile App** (Expo),
dùng chung một backend Supabase. Chủ nhà quản lý khu trọ, tòa nhà, phòng, người thuê, hợp đồng, điện nước,
dịch vụ, hóa đơn, thanh toán, sửa chữa, nhân viên; người thuê xem hóa đơn, thanh toán QR và gửi yêu cầu sửa chữa.

### 1.2 Phạm vi phiên bản 1.0
- Website: Landing page, Owner Dashboard, Tenant Portal, Admin Portal.
- Mobile App: ưu tiên trải nghiệm người thuê (14 màn hình).
- Backend: Supabase Postgres + Auth + Storage + RLS + Database Functions; webhook SePay trên Next.js Route Handler.

### 1.3 Thuật ngữ
| Thuật ngữ | Định nghĩa | Định danh trong code |
|---|---|---|
| Chủ nhà (OWNER) | Khách hàng SaaS sở hữu dữ liệu kinh doanh | `profiles.id` = `owner_id` |
| Khu nhà trọ | Một địa điểm kinh doanh | `properties` |
| Tòa nhà / Tầng / Phòng | Cấp tổ chức vật lý | `buildings` / `floors` / `rooms` |
| Người thuê (TENANT) | Người thuê phòng | `tenants` (+ `user_id` nếu có tài khoản) |
| Hợp đồng | Hợp đồng thuê phòng | `rental_contracts`, `contract_tenants` |
| Kỳ hóa đơn | Ngày 1 của tháng, giờ Việt Nam | `period` (`YYYY-MM-01`) |
| Mã thanh toán | `SH` + 8 ký tự Crockford base32 trong nội dung chuyển khoản | `invoices.payment_code` |

## 2. Tác nhân (Actors)

| Vai trò | Mô tả | Khu vực sử dụng |
|---|---|---|
| `SUPER_ADMIN` | Quản trị nền tảng: tài khoản, xác minh chủ nhà, gói dịch vụ, nhật ký | `/admin/*` |
| `OWNER` | Chủ nhà trọ, toàn quyền trên dữ liệu `owner_id` của mình | `/dashboard/*` |
| `MANAGER` | Quản lý, được OWNER mời; vận hành mọi khu trọ của chủ nhà, trừ nhân viên / gói dịch vụ / cài đặt | `/dashboard/*` (giới hạn) |
| `STAFF` | Nhân viên: ghi chỉ số, xử lý sửa chữa, xem phòng/người thuê được gán | `/dashboard/*` (giới hạn) |
| `TENANT` | Người thuê: chỉ thấy dữ liệu của chính mình | `/portal/*`, Mobile App |

Ma trận quyền chi tiết: [SECURITY.md §4](SECURITY.md) (phản chiếu `packages/shared/src/permissions.ts`).

## 3. Yêu cầu chức năng (theo thứ tự triển khai)

Mỗi module phải có: schema DB, TypeScript types, Zod schema, server operation, business logic, UI, loading/error
state, phân quyền, test, tài liệu. Ký hiệu AC = tiêu chí nghiệm thu.

### M1. Authentication
- **US-1.1** Đăng ký tài khoản OWNER hoặc TENANT bằng email + mật khẩu (`signUpSchema`).
  AC: mật khẩu ≥ 8 ký tự có chữ và số; phải đồng ý điều khoản; tạo `profiles` + `user_roles`.
- **US-1.2** Đăng nhập / đăng xuất / quên mật khẩu (Supabase Auth). AC: sau đăng nhập chuyển hướng theo
  `homePathFor(roles)` → `/admin`, `/dashboard`, `/portal` hoặc `/onboarding`.
- **US-1.3** Phiên đăng nhập được xác thực phía server bằng `auth.getUser()`/`getClaims()`; không tin `getSession()`.

### M2. Role-Based Access Control
- **US-2.1** Mỗi người dùng có một hoặc nhiều vai trò trong `user_roles`. AC: menu và nút được ẩn theo `can(roles, capability)`.
- **US-2.2** Mọi server action kiểm tra vai trò lại phía server. AC: STAFF gọi action `employee.manage` nhận `FORBIDDEN`.

### M3. Multi-Tenant Security
- **US-3.1** OWNER không truy cập được dữ liệu OWNER khác. AC: test RLS cross-owner trả rỗng / lỗi `42501`.
- **US-3.2** TENANT chỉ xem hợp đồng, hóa đơn, thanh toán, yêu cầu sửa chữa của chính mình. AC: test RLS cross-tenant.
- **US-3.3** MANAGER/STAFF chỉ thấy khu trọ được gán. AC: nhân viên không có gán nào → danh sách rỗng.

### M4. Property Management (Khu nhà trọ)
- **US-4.1** OWNER tạo/sửa/lưu trữ khu trọ (`propertyInputSchema`). AC: khu đã `archived` ẩn khỏi danh sách mặc định;
  không xóa cứng khi còn tòa nhà.
- **US-4.2** Danh sách khu trọ có số tòa, số phòng, số phòng đang thuê.

### M5. Building Management (Tòa nhà, tầng)
- **US-5.1** Tạo tòa nhà với mã và số tầng → hệ thống tạo `floors` 1..n trong cùng transaction.
  AC: mã tòa duy nhất trong khu; tạo thất bại không để lại tầng mồ côi.

### M6. Room Management
- **US-6.1** CRUD phòng: mã, tầng, diện tích, giá thuê, tiền cọc, số người tối đa, tiện nghi.
  AC: mã phòng duy nhất trong tòa; tiền là số nguyên VND ≥ 0.
- **US-6.2** Trạng thái `vacant`/`reserved`/`maintenance` đổi thủ công; `occupied` chỉ do kích hoạt hợp đồng.
- **US-6.3** Lọc theo khu/tòa/trạng thái, tìm theo mã phòng hoặc tên người thuê (không dấu).

### M7. Tenant Management (Người thuê)
- **US-7.1** Thêm/sửa người thuê: họ tên, SĐT, email, ngày sinh, giới tính, quê quán, nghề nghiệp, liên hệ khẩn cấp.
- **US-7.2** CCCD: chỉ lưu `id_number_hash` (HMAC-SHA256) + `id_number_last4`; bắt buộc `id_consent_at` trước khi lưu.
  AC: số CCCD đầy đủ không xuất hiện trong DB, log hay response.
- **US-7.3** Liên kết tài khoản TENANT (`tenants.user_id`) để dùng Portal/Mobile.

### M8. Contract Management
- **US-8.1** Tạo hợp đồng: phòng, người thuê chính, người ở cùng, ngày bắt đầu/kết thúc, giá thuê, cọc, ngày lập hóa đơn (1–28).
  AC: không trùng thời gian với hợp đồng `active` khác trên cùng phòng; kích hoạt → phòng `occupied`.
- **US-8.2** Thanh lý hợp đồng (`terminateContractSchema`) có lý do; phòng trở về `vacant`.
- **US-8.3** Cảnh báo hợp đồng sắp hết hạn (≤ 30 ngày) trên dashboard.

### M9. Utility Management (Điện, nước)
- **US-9.1** Cấu hình đơn giá điện/nước theo khu (giá cố định hoặc bậc thang — `utility_rates`).
- **US-9.2** Ghi chỉ số theo kỳ (thủ công hoặc OCR). AC: duy nhất theo (phòng, loại, kỳ); chỉ số mới ≥ cũ trừ khi
  `meter_reset`; OCR cần người xác nhận (`confirmed_by`).

### M10. Service Management (Wi-Fi, rác, gửi xe…)
- **US-10.1** Danh mục dịch vụ: giá cố định, theo người hoặc theo đồng hồ. **US-10.2** Gán dịch vụ cho phòng, cho phép ghi đè giá.

### M11. Invoice Management
- **US-11.1** Sinh hóa đơn kỳ cho mọi hợp đồng `active` (idempotent theo `(contract_id, period)`).
  Công thức duy nhất ở `packages/shared/src/billing.ts`: tiền phòng (prorate theo ngày) + điện + nước + dịch vụ (dịch vụ cố định cũng tính theo số ngày ở khi ở không trọn tháng) − giảm giá. Đổi khách giữa tháng: điện nước chia theo chỉ số chốt khi trả phòng (`meter_handovers`).
- **US-11.2** Vòng đời: `draft → issued → partially_paid → paid`; `issued/partially_paid → overdue` (job hằng ngày);
  `draft/issued → void` chỉ khi `paid_amount = 0`. Hóa đơn đã phát hành không sửa dòng tiền — hủy và lập lại.
- **US-11.3** Mỗi hóa đơn phát hành có `payment_code` duy nhất.

### M12. Payment Management
- **US-12.1** QR VietQR hiển thị **số tiền còn lại** + mã thanh toán.
- **US-12.2** SePay webhook tự động ghi nhận chuyển khoản: xác thực API key, chống xử lý trùng
  (`unique (provider, provider_event_id)`), khớp `payment_code`, gọi `apply_payment()`. AC: thanh toán thiếu → `partially_paid`;
  thừa → hóa đơn `paid`, phần thừa ở `payment_webhook_events.match_status = 'overpaid'`.
- **US-12.3** Ghi nhận tiền mặt với `idempotencyKey` (gửi 2 lần chỉ ghi 1 lần).
- **US-12.4** Frontend **không bao giờ** tự xác nhận thanh toán.

### M13. QR Code Management
- **US-13.1** Mỗi phòng có QR riêng (`room_qr_codes`) dẫn tới `/r/[token]`; token ngẫu nhiên, chỉ lưu hash; có thể thu hồi.
- **US-13.2** Mục đích: xem thông tin phòng, onboarding người thuê, báo sửa chữa.

### M14. Maintenance Management
- **US-14.1** TENANT gửi yêu cầu sửa chữa (ảnh, danh mục, mức ưu tiên) từ Portal/Mobile; `owner_id` suy ra từ phòng trong DB.
- **US-14.2** OWNER/MANAGER phân công nhân viên, cập nhật trạng thái `open → assigned → in_progress → resolved → closed`, ghi chi phí.

### M15. Employee Management
- **US-15.1** OWNER mời MANAGER/STAFF qua email, gán khu trọ (`employee_assignments`). **US-15.2** Khóa nhân viên (`disabled`).

### M16. Notification
- **US-16.1** Thông báo in-app (hóa đơn mới, thanh toán thành công, cập nhật sửa chữa); email/push/Zalo qua outbox (`notifications.status`).

### M17. Reports
- **US-17.1** Doanh thu đã thu / đã lập theo tháng, tỷ lệ lấp đầy, công nợ, hóa đơn quá hạn. AC: số liệu khớp tổng `payments` confirmed.

### M18. Owner Verification
- **US-18.1** OWNER nộp giấy tờ (bucket riêng tư); SUPER_ADMIN duyệt/từ chối có lý do.

### M19. Subscription
- **US-19.1** Gói `free`/`pro`/`business` với giới hạn khu trọ, phòng, nhân viên, quota AI. AC: vượt giới hạn → `PLAN_LIMIT_REACHED`.

### M20. AI Assistant
- **US-20.1** Trợ lý hỏi đáp dữ liệu của chủ nhà (tóm tắt công nợ, soạn thông báo); tool calling chạy bằng client RLS của
  người dùng. AC: AI không ghi dữ liệu tài chính khi chưa có xác nhận của người dùng; không lộ dữ liệu chủ nhà khác.
- **US-20.2** Chưa có API key → adapter + mock provider được đánh dấu rõ, hướng dẫn cấu hình.

### M21. OCR
- **US-21.1** Ảnh đồng hồ → đề xuất chỉ số + độ tin cậy → người dùng xác nhận → `utility_readings.source = 'ocr'`.
- **US-21.2** OCR CCCD chỉ để điền form, không lưu số đầy đủ, cần đồng ý trước.

## 4. Yêu cầu phi chức năng
| Nhóm | Yêu cầu |
|---|---|
| Hiệu năng | LCP < 2,5s trên 4G cho dashboard; webhook phản hồi < 1s; danh sách dùng phân trang |
| Bảo mật | OWASP Top 10; RLS mọi bảng; secret chỉ ở server; storage riêng tư cho CCCD/giấy tờ; audit log bất biến |
| Dữ liệu cá nhân | Tuân thủ Luật Bảo vệ dữ liệu cá nhân 91/2025/QH15 và Nghị định 356/2025/NĐ-CP; chi tiết ở `docs/LEGAL_COMPLIANCE.md` |
| Độ tin cậy | Thanh toán idempotent; bản ghi tài chính không DELETE; migration có kế hoạch rollback |
| Khả dụng | Giao diện tiếng Việt; WCAG 2.2 AA; responsive desktop/tablet/mobile; Mobile App giao diện native riêng |
| Bảo trì | TypeScript strict, không `any` tùy tiện; logic nghiệp vụ trong `packages/*` dùng chung web + mobile |
| Kiểm thử | Unit test logic tiền/ngày/quyền; pgTAP/PGlite cho RLS; E2E Playwright cho luồng chính |

## 5. Trạng thái triển khai
Mỗi chức năng được báo cáo theo 5 mức: **UI implemented → Backend implemented → Database connected →
Integration tested → Production ready**. Không tuyên bố hoàn thành chỉ vì giao diện đã có. Theo dõi tại
[DEVELOPMENT_STATUS.md](DEVELOPMENT_STATUS.md) và [ROADMAP.md](ROADMAP.md).

## 6. Ngoài phạm vi (v1.0)
Hóa đơn điện tử có giá trị pháp lý; kết nối trực tiếp API ngân hàng (dùng SePay trung gian); kế toán/thuế;
quản lý vật tư chi tiết; ứng dụng mobile cho OWNER (dùng web responsive); thanh toán thẻ quốc tế.
