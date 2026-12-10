# SECURITY REMEDIATION REPORT — SmartHost AI

> Giai đoạn 2 của red team (khắc phục) · 2026-12-08 · Thực hiện: Claude Code (SEC-FIX)
> Nguồn: [VULNERABILITY_REGISTER.md](VULNERABILITY_REGISTER.md) (SEC-001…SEC-021) · Kết quả kiểm thử lại: [SECURITY_RETEST_REPORT.md](SECURITY_RETEST_REPORT.md)
> Không khẳng định hệ thống "an toàn tuyệt đối". Các phần phụ thuộc Supabase thật (GoTrue, PostgREST qua HTTP, Storage API) vẫn **BLOCKED**.

## 1. Nguyên tắc đã áp dụng
- Sửa tại **gốc** (Postgres: quyền cột, policy RLS, hàm `SECURITY DEFINER`, trigger; server: kiểm tra phía máy chủ) — không che bằng giao diện.
- **Một migration bổ sung, có thể rà soát**: `backend/supabase/migrations/20261208000300_security_hardening.sql` — không xóa bảng/cột/dữ liệu;
  hàm cũ không an toàn bị **thu hồi quyền** (không drop); khối `ROLLBACK` ghi ở cuối file.
- Mỗi bản sửa có **regression test** (PGlite attack suite, validator, unit test, web attack suite).
- Thứ tự: HIGH → MEDIUM → LOW → INFO.

## 2. Bản sửa theo lỗ hổng

| ID | Mức | Nguyên nhân gốc | Bản sửa (file) | Regression |
|---|---|---|---|---|
| SEC-001 | HIGH | `employees` ghi được `user_id/status/joined_at`; ngữ cảnh chủ nhà suy theo `joined_at` | Quyền cột + policy `with check` (chỉ `invited`, `user_id` rỗng); `accept_employee_invite(id)` do chính người được mời gọi, thu hồi `accept_employee_invites()`; `current_session_context` + `frontend/web/src/lib/auth/session.ts` chọn ngữ cảnh xác định (OWNER trước, rồi lần nhận việc sớm nhất; vai trò chỉ từ ngữ cảnh đang dùng) | db G04, G05, R04–R07; validator |
| SEC-002 | HIGH | `link_tenant_account` không cần đồng ý, trả uid; `tenants.user_id` ghi trực tiếp | Bảng `tenant_invitations`, `invite_tenant_account` (không tra `auth.users`), `accept_tenant_invitation` (email đã xác thực khớp), `my_pending_invitations`; thu hồi `link_tenant_account`; quyền cột trên `tenants`; mutations `inviteTenantAccount`, `acceptTenantInvitation`, `listMyInvitations`, `acceptEmployeeInvite` | db G01–G03, R01–R03; validator |
| SEC-003 | MED | Kiểm chuỗi thay vì phân tích URL | `frontend/web/src/lib/safe-redirect.ts` + dùng trong `auth-forms.tsx` | unit 19 case; web W09 |
| SEC-005 | MED | Policy mặc định gồm STAFF cho mọi người thuê | `staff_contract_ids()`, `staff_tenant_ids()`; policy `tenants`, `contract_tenants`, `employees`, `employee_assignments` | db D03, R08; validator |
| SEC-006 | MED | Storage chỉ xét "là người thuê của chủ nhà" | Đường dẫn `{owner}/{room}/{file}`; tenant chỉ phòng đang thuê; STAFF theo phòng được gán; insert kiểm phòng thuộc chủ nhà | db E06, H02; validator |
| SEC-007 | MED | Giới hạn gói chỉ kiểm khi INSERT | Trigger `enforce_plan_limit_reactivate` (BEFORE UPDATE OF status) | db F05, F06, R10 |
| SEC-012 | MED | Thiếu rate limit (bản build cũ) | Đã có trong mã nguồn (Lead); build lại + test HTTP/unit | web W16; `auth-actions.test.ts` |
| SEC-004 | LOW | Không có CSP | CSP + COOP + Permissions-Policy, HSTS khi HTTPS (`frontend/web/next.config.ts`) | web W01, W25; QA 54/54 |
| SEC-008 | LOW | `my_contract_ids` bỏ qua `left_at` | `tenant_period_visible()` trong policy `invoices`/`payments` | db H01 |
| SEC-009 | LOW | `profiles` update không giới hạn cột | Quyền cột + trigger `sync_profile_email` trên `auth.users` | db E08, R11 |
| SEC-010 | LOW | Cột attribution do client đặt | Trigger `reading_attribution` | db I01, R09 |
| SEC-011 | LOW | Demo không bị cấm ở production | Guard trong `frontend/web/src/lib/env.ts`, `.env.example` mặc định `supabase` | unit; web W08 |
| SEC-013 | LOW | Phân loại QR theo đường dẫn, không theo origin | `frontend/mobile/src/lib/qr.ts` so origin với `EXPO_PUBLIC_WEB_URL` | web W18 (classifier thật) |
| SEC-014 | LOW | Dùng giá trị đầu của XFF | `clientIpFrom` (header tin cậy / `x-real-ip` trên Vercel / giá trị cuối XFF) | unit 4 case; web W22 |
| SEC-015 | LOW | Audit lấy header client làm dữ kiện | `audit_row()` ghi vào `metadata.client_reported`; `proxy.ts` luôn tự sinh request id | db J07; web W26 |
| SEC-016 | LOW | Phiên lưu AsyncStorage | `frontend/mobile/src/lib/secure-session-storage.ts` (Keychain/Keystore, chia khúc) | typecheck — thiết bị NOT TESTED |
| SEC-018 | INFO | Phương thức không hỗ trợ đi tới code chuyển đổi request | `proxy.ts` trả 405 cho PUT/DELETE/PATCH/…; TRACE: ACCEPTED_RISK (bị Next từ chối trước proxy) | web W19, W19b |
| SEC-020 | INFO | Thông báo riêng cho email đã đăng ký | `signUpAction` trả cùng kết quả "kiểm tra email" | BLOCKED (GoTrue) |
| SEC-017 | INFO | Phụ thuộc tooling Expo | ACCEPTED_RISK (chỉ lúc build) | `npm audit` trong CI |
| SEC-019 | INFO | Guard GUC | ACCEPTED_RISK (không với tới qua PostgREST) | db I03 (INFO) |
| SEC-021 | INFO | Health công khai trả `mode`, deep probe không xác thực | **OPEN** — file ngoài phạm vi SEC-FIX, chuyển Lead | web W24 (INFO) |

## 3. Quyết định đánh đổi (trade-offs)
1. **CSP không dùng nonce** — ứng dụng bật Cache Components/Partial Prerendering; tài liệu Next.js đi kèm
   (`node_modules/next/dist/docs/app/guides/content-security-policy.md`, mục "Static vs Dynamic Rendering with CSP") nêu PPR
   **không tương thích** với nonce. Vì vậy `script-src 'self' 'unsafe-inline'`. Lớp chống XSS chính vẫn là escaping của React/RSC
   (W14 PASS); CSP vẫn chặn script/kết nối tới origin lạ, framing, plugin, `base`/`form` sai đích. Phương án tương lai: SRI (thử nghiệm)
   hoặc tắt PPR cho trang nhạy cảm để dùng nonce.
2. **Chấp nhận lời mời theo email đã xác thực** thay vì token bí mật — đủ chứng minh quyền sở hữu email (Supabase xác thực), không cần
   gửi token; mỗi lời mời phải được chấp nhận **riêng**, có hạn 14 ngày (người thuê).
3. **Khóa theo tài khoản khi đăng nhập sai** (5/15 phút) có thể bị lạm dụng để khóa tạm người khác — chấp nhận ở mức hiện tại;
   đề xuất CAPTCHA / độ trễ tăng dần (chưa làm).
4. **IP sau proxy**: khi tự host không có reverse proxy, IP do client khai → rate limit theo IP yếu; triển khai sau Vercel/proxy hoặc
   đặt `TRUSTED_IP_HEADER`.

## 4. Thay đổi ảnh hưởng vận hành (cần Lead cập nhật tài liệu)
- `next build`/`next start` ở chế độ demo cục bộ cần `ALLOW_DEMO_IN_PRODUCTION=1` (đã thêm vào `frontend/web/playwright.config.ts`).
  README, `docs/QA_REPORT.md` §10, `tests/load/README.md` vẫn ghi lệnh cũ.
- `docs/LOGGING_ARCHITECTURE.md` mô tả `audit_logs.request_id/ip/user_agent` do trigger điền — nay các giá trị header của client nằm ở
  `metadata.client_reported` (không tin cậy).
- Chỉ số điện nước do STAFF ghi ở trạng thái **chưa xác nhận** (OWNER/MANAGER xác nhận) — có thể cần nút "Xác nhận" trên UI.
- Luồng cấp quyền cổng thông tin người thuê / nhận việc của nhân viên cần UI: danh sách `my_pending_invitations` + nút chấp nhận.
- Sửa ngoài phạm vi để build được: `frontend/web/src/components/shared/telemetry-reporter.tsx` bọc `<Suspense>` (lỗi prerender có sẵn
  từ trước: `usePathname()` ngoài Suspense với Cache Components).
- Quirk có sẵn (không phải lỗ hổng): trigger giới hạn gói khi INSERT đếm cả lúc chèn khu `archived` → chèn khu đã lưu trữ cũng bị từ chối khi đầy gói.
