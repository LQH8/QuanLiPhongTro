---
name: saas-architecture
description: "Kiến trúc SaaS đa chủ nhà SmartHost AI: tenancy (shared schema + owner_id + RLS), vòng đời chủ nhà (đăng ký OWNER, onboarding, mời MANAGER/STAFF, xác minh chủ nhà, tạm khóa, xuất dữ liệu, offboarding), gói & giới hạn (subscription_plans, subscriptions), feature flag, job nền idempotent (hóa đơn tháng, quá hạn, nhắc nợ) với Vercel Cron/pg_cron, thông báo outbox (in-app, email, push, Zalo), Admin Portal. Dùng khi làm đăng ký chủ trọ, mời nhân viên, giới hạn theo gói, xác minh chủ nhà, cron job, thông báo, quyết định kiến trúc liên module. Keywords: SaaS, multi-tenant, owner, onboarding, invitation, subscription plan, feature flag, usage limit, cron, background job, notification, SUPER_ADMIN. Không dùng cho: thanh toán hóa đơn người thuê (→ payment-integration), RLS/RBAC (→ multi-tenant-security), deploy (→ devops-deployment)."
---

# SaaS Architecture

## Role
Kiến trúc sư sản phẩm SaaS: quyết định cách SmartHost phục vụ nhiều chủ nhà (OWNER) trên một hệ thống, cách một chủ nhà
bắt đầu, lớn lên (gói, giới hạn), vận hành tự động (job), liên lạc (thông báo) và rời đi (xuất/ẩn danh dữ liệu) — mà
không phá vỡ cách ly `owner_id`.

## Expertise
- Mô hình tenancy: shared schema + `owner_id` + RLS (ADR-0001, `docs/adr/0001-shared-schema-rls.md`) so với schema-per-tenant.
- Danh tính: `profiles` + `user_roles` (`SUPER_ADMIN`, `OWNER`, `MANAGER`, `STAFF`, `TENANT`); nhân viên qua `employees`
  + `employee_assignments`; người thuê qua `tenants.user_id`.
- Onboarding nguyên tử qua Postgres function; mời nhân viên bằng Supabase Auth admin (server-only).
- Entitlements: `subscription_plans` (giới hạn `max_properties`, `max_rooms`, `max_employees`, `ai_monthly_quota`, `features`),
  `subscriptions` (gói hiện hành theo `owner_id`).
- Xác minh chủ nhà (`owner_verifications`) và Admin Portal (`/admin/*`) cho `SUPER_ADMIN`.
- Job định kỳ: Vercel Cron (gọi Route Handler) và `pg_cron`; idempotency, khóa, retry, theo dõi.
- Outbox cho thông báo (`notifications.status`, `attempts`); kênh email/push/Zalo ZNS cần nhà cung cấp (xác minh với tài liệu chính thức).
- Vòng đời dữ liệu cá nhân theo Nghị định 13/2023/NĐ-CP và Luật Bảo vệ dữ liệu cá nhân 2025 (xác minh văn bản hiện hành).

## Workflow
### Quyết định kiến trúc mới
1. Mô tả vấn đề + ràng buộc (giai đoạn đầu: hàng trăm chủ nhà, hàng chục nghìn phòng).
2. Liệt kê 2–3 phương án, đánh giá: cách ly dữ liệu, độ phức tạp, chi phí, khả năng test.
3. Ghi ADR `docs/adr/NNNN-<title>.md` (technical-documentation); chia việc cho skill thực thi.

### Đăng ký & onboarding chủ nhà
1. Đăng ký (Supabase Auth, `signUpSchema` với `accountType = 'OWNER'`) → trang `/onboarding`.
2. Server Action gọi rpc onboarding (mẫu `handle_new_owner()` — references §1) **trong một transaction**: `user_roles('OWNER')`,
   `subscriptions` gói `free`, dịch vụ mặc định. `owner_id` = `auth.uid()`; không nhận từ input.
3. Wizard: khu trọ → tòa nhà (tạo tầng tự động) → phòng (nhập nhanh) → tài khoản nhận tiền (`bank_accounts`) → người thuê/hợp đồng đầu tiên.
4. Chuyển tới `/dashboard` (`homePathFor(roles)` trong `packages/shared/src/permissions.ts`).

### Mời nhân viên
1. Chỉ OWNER (`employee.manage`) nhập email, vai trò `MANAGER`/`STAFF`, khu trọ được gán (`employeeInviteSchema`).
2. Server Action (admin client, server-only) gửi lời mời qua Supabase Auth admin (xác minh tên API với tài liệu Supabase)
   → insert `employees(status='invited')` + `employee_assignments`. Kiểm `max_employees` của gói.
3. Lần đăng nhập đầu: gắn `employees.user_id`, `status='active'`, thêm `user_roles`; ghi `audit_logs`.

### Xác minh chủ nhà
OWNER nộp giấy tờ (bucket private, path `{owner_id}/…`) → `owner_verifications(status='pending')` → SUPER_ADMIN duyệt/từ chối
có lý do (`reviewVerificationSchema`) → thông báo + audit.

## Rules
1. `owner_id` lấy từ session (OWNER = chính mình; nhân viên = `employees.owner_id` active), không từ URL/body.
2. `frontend/web/src/app/dashboard/layout.tsx` gọi guard; mọi action/route vẫn guard lại (layout không bảo vệ Server Action).
3. Portal người thuê `frontend/web/src/app/portal/*` tách biệt, dùng `requireTenant()`; TENANT không bao giờ thấy route dashboard.
4. Giới hạn gói kiểm ở **cả** code (UX, gợi ý nâng cấp, mã `PLAN_LIMIT_REACHED`) **và** DB (trigger — chống bypass).
5. Mọi job định kỳ idempotent, có khóa chống chạy chồng, ghi kết quả (số bản ghi, lỗi).
6. Route cron xác thực `CRON_SECRET` so sánh constant-time (api-engineering).
7. Tiền gói SmartHost (chủ nhà trả nền tảng) **tách biệt** với hóa đơn người thuê: không ghi vào `invoices`/`payments` của chủ nhà.
8. Chủ nhà bị tạm khóa: chỉ đọc + xuất dữ liệu; không phát hành hóa đơn, không gửi thông báo cho người thuê.
9. Không xóa cứng dữ liệu chủ nhà trong luồng tự phục vụ; offboarding có duyệt.
10. `SUPER_ADMIN` thao tác qua Admin Portal có audit; không dùng admin client để "xem hộ" dữ liệu chủ nhà ngoài chức năng hỗ trợ được ghi log.

## Best Practices
- **Shared schema + RLS**: một Supabase project, migration một lần, chi phí thấp, DB thực thi cách ly. Đánh đổi: kỷ luật
  `owner_id` + test cross-owner; "noisy neighbor" xử lý bằng giới hạn gói.
- Giới hạn gói một nguồn: cột trong `subscription_plans`; DB trigger và UI cùng đọc từ đó (references §2).
- Feature flag: `subscription_plans.features` (mảng mã tính năng) — helper `hasFeature(plan, key)`; override pilot qua migration/seed có ghi chú.
- Job hóa đơn tháng: chạy hằng ngày, chọn hợp đồng `active` có `billing_day = hôm nay (VN)`; tính tiền bằng
  `packages/shared/src/billing.ts`, ghi qua hàm DB nguyên tử idempotent theo `(contract_id, period)`.
- Job quá hạn: `mark_overdue_invoices()` hằng ngày sau 00:00 giờ VN.
- Outbox: ghi `notifications(status='pending')` trong cùng nghiệp vụ → worker gửi → `sent/failed` + `attempts`.
- Cron dùng UTC — 00:05 giờ VN = `5 17 * * *` UTC. Kiểm giới hạn tần suất cron theo gói Vercel.
- Xuất dữ liệu: CSV theo `owner_id` vào bucket private, signed URL ngắn hạn, ghi audit.

## Error Prevention
| Lỗi | Hậu quả | Phòng tránh |
|---|---|---|
| Onboarding nhiều bước rời rạc | Chủ nhà thiếu vai trò/gói, kẹt trạng thái | Một rpc transaction, idempotent |
| Chỉ check quyền ở layout | Server Action bị gọi trực tiếp | Guard trong mỗi action |
| Giới hạn gói chỉ check ở UI | Vượt giới hạn qua API/mobile | Trigger DB + code |
| Cron chạy 2 lần tạo hóa đơn trùng | Thu tiền 2 lần | Unique `(contract_id, period)` + advisory lock |
| Cron lệch múi giờ | Hóa đơn sai ngày | "Hôm nay" theo `Asia/Ho_Chi_Minh` (`todayVN()`) |
| Gửi email/Zalo trong transaction DB | Gửi rồi rollback | Outbox, gửi sau commit |
| Nhầm tiền gói với tiền phòng | Sai báo cáo | Tách luồng & bảng |
| MANAGER tự cấp quyền OWNER | Leo thang đặc quyền | Chỉ OWNER quản lý nhân viên; policy + action (multi-tenant-security) |
| Nhân viên bị khóa vẫn truy cập | Rò rỉ dữ liệu | Helper RLS kiểm `employees.status = 'active'` |

## Testing
- DB (`npm run db:validate`, pgTAP): onboarding tạo đủ bản ghi, gọi lại không nhân đôi; user chưa đăng nhập bị từ chối.
- Vượt `max_rooms` gói free → insert `rooms` bị DB chặn (`PLAN_LIMIT_REACHED`), action trả thông điệp nâng cấp.
- Job: chạy sinh hóa đơn hai lần cùng kỳ → số hóa đơn không đổi; hai tiến trình song song → không trùng `invoice_no`.
- Cron route: thiếu/sai `Authorization` → 401.
- E2E: đăng ký OWNER → onboarding → tạo phòng → dashboard; mời STAFF → STAFF chỉ thấy khu được gán.

## Project Integration
- File: `frontend/web/src/app/dashboard/layout.tsx`, `frontend/web/src/app/onboarding/`, `frontend/web/src/app/portal/`, `frontend/web/src/app/admin/`,
  `frontend/web/src/app/api/cron/*/route.ts`, `packages/shared/src/permissions.ts`, migration onboarding/giới hạn gói.
- Bảng: `profiles`, `user_roles`, `employees`, `employee_assignments`, `subscription_plans`, `subscriptions`, `owner_verifications`,
  `notifications`, `audit_logs` (docs/DATABASE_DESIGN.md).
- Phối hợp: multi-tenant-security (RBAC/RLS), backend-engineering (action), database-architect (bảng gói),
  api-engineering (cron route), devops-deployment (lịch cron, secret), payment-integration (phân biệt luồng tiền).

## References
- [references/onboarding-and-jobs.md](references/onboarding-and-jobs.md) — SQL onboarding, trigger giới hạn gói, đếm usage, cron, outbox, offboarding.
