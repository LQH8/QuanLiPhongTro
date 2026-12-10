# SECURITY ATTACK SURFACE — SmartHost AI

> Bản đồ bề mặt tấn công · 2026-12-08 · Rủi ro ban đầu (trước kiểm thử): **H** cao · **M** trung bình · **L** thấp.
> Kết quả xác minh: [VULNERABILITY_REGISTER.md](VULNERABILITY_REGISTER.md). Không ghi secret/token trong tài liệu này.

## 1. Kiến trúc tin cậy (trust boundaries)

```
Trình duyệt / App mobile ──(cookie phiên Supabase, JWT)──► Next.js (Server Components, Server Actions, Route Handlers)
        │                                                      │ session client (RLS)  │ admin client (secret key)
        └──────────── JWT của user, gọi thẳng ───────────────► Supabase PostgREST / RPC / Storage ◄─┘
                                                                └── Postgres: RLS + SECURITY DEFINER functions
```
**Hệ quả quan trọng:** người dùng đã đăng nhập luôn có thể gọi **trực tiếp** PostgREST/RPC bằng JWT của mình (bỏ qua giao diện
và Server Action). Vì vậy **RLS + quyền GRANT + kiểm tra trong DB function là ranh giới bảo mật thật**; kiểm tra ở Next.js chỉ là lớp thứ hai.

## 2. Frontend (frontend/web)

| Bề mặt | Chi tiết | Rủi ro |
|---|---|---|
| Trang công khai `/`, `/login`, `/register`, `/forgot-password`, `/r/[token]` | Tham số `?next=` sau đăng nhập (`safeNext`, `components/forms/auth-forms.tsx:14`); token QR phòng chỉ kiểm định dạng | M |
| Khu chủ nhà `/dashboard/*` (15 mục), người thuê `/portal/*`, admin `/admin/*` | Guard theo vai trò ở layout/page (`lib/auth/session.ts`) + `proxy.ts` chặn khách | M |
| Tham số lọc/tìm kiếm (`q`, `status`, `period`, `page`) | Lọc trong TypeScript, không ghép chuỗi SQL/PostgREST | L |
| Cookie | Supabase SSR (`sb-*-auth-token`, đọc được bởi JS theo thiết kế của `@supabase/ssr`), `sh_demo_role` (HttpOnly, SameSite=Lax) | M |
| Storage phía client | Web: `localStorage['sh-theme']` (không nhạy cảm). Mobile: phiên Supabase trong **AsyncStorage** | L |
| Header bảo mật | `next.config.ts:3` — có XFO DENY, nosniff, Referrer-Policy, Permissions-Policy; **không có CSP**, HSTS phụ thuộc hosting | M |
| HTML không escape | Chỉ `layout.tsx` (script theme hằng số) dùng `dangerouslySetInnerHTML` | L |

## 3. Backend (Next.js)

| Bề mặt | Xác thực / phân quyền | Đầu vào tin cậy? | Rủi ro |
|---|---|---|---|
| Server Actions chủ nhà (14, `lib/server/owner-actions.ts`) | `guardedAction`: session → capability → Zod → demo → client RLS | `ownerId` lấy từ session; id bản ghi từ client nhưng mutation lọc `owner_id` + RLS | M |
| Server Actions portal (2), admin (1) | `guardedAction` (TENANT/`maintenance.manage`; `admin.manage`) | như trên | M |
| Auth actions (`lib/server/auth-actions.ts`) | Supabase Auth; **mã nguồn mới** có rate limit theo IP + email-hash và ghi `auth_events` | email/mật khẩu | H |
| `enterDemoAction` | Chỉ chạy khi `DATA_MODE=demo` — nhưng **không chặn ở production** | vai trò từ form | M |
| `POST /api/webhooks/sepay` | `Authorization: Apikey` so sánh constant-time; giới hạn 64 KB; (mới) rate limit theo IP; admin client | body SePay (Zod) | H |
| `GET /api/cron/mark-overdue` | `Bearer CRON_SECRET` (timingSafeEqual) | — | M |
| `POST /api/telemetry` (mới) | **Ẩn danh được phép**; rate limit theo IP (X-Forwarded-For đầu tiên) + theo user; ≤50 sự kiện/≤32 KB; ghi bằng admin RPC | toàn bộ body (Zod) | M |
| `GET /api/health` (mới) | Công khai; `?deep=1` thăm dò DB (không rate limit), trả `mode` | — | L |
| `proxy.ts` (mới) | Gán `x-request-id`, `getClaims`, **bỏ qua `/api/*`** (route tự xác thực) | header `x-request-id` (regex) | L |
| Rate limiter (`lib/observability/rate-limit.ts`, mới) | Postgres `rate_limit_hit` qua admin; fallback bộ nhớ từng instance | khóa IP = **phần tử đầu của X-Forwarded-For** | M |
| Logger (`lib/observability/logger.ts`) | JSON + `redact()` cho fields | `msg` là hằng số | L |

## 4. Database (Supabase / Postgres)

| Bề mặt | Ghi chú | Rủi ro |
|---|---|---|
| 31 bảng `public` (29 nghiệp vụ + `auth_events`, `telemetry_events`), RLS bật tất cả | GRANT ghi bị thu hồi với bảng tài chính/hợp đồng/role/audit | H |
| Ghi trực tiếp còn cho phép: `employees` (OWNER), `tenants` (OWNER/MANAGER), `profiles` (chính mình), `utility_readings`, `maintenance_requests`, `rooms`… | **cột nhạy cảm (`user_id`, `status`, `email`, `confirmed_by`) không bị giới hạn theo cột** | H |
| Helper `private.*` SECURITY DEFINER: `has_owner_access`, `can_access_property/room`, `my_*_ids`, `is_tenant_of_owner`, (mới) `accessible_owner_ids`, `staff_property_ids`, `staff_room_ids` | quyết định toàn bộ RLS | H |
| RPC SECURITY DEFINER `public.*`: `create_rental_contract`, `terminate_rental_contract`, `create_invoice_with_items`, `issue_invoice`, `void_invoice`, `apply_payment`, `reverse_payment`, `mark_overdue_invoices`, `create_maintenance_request`, `accept_employee_invites`, `link_tenant_account`, `review_owner_verification`, `admin_platform_overview`, `admin_list_owners`, `current_session_context`, (mới) `ingest_telemetry`, `rate_limit_hit` | mỗi hàm tự kiểm quyền; anon không có EXECUTE | H |
| Trigger: `handle_new_user` (vai trò từ metadata đăng ký), `enforce_plan_limits` (**chỉ BEFORE INSERT**), `guard_room_status` (GUC), `audit_row` (mới: ghi ip/UA/request_id **từ request header**) | | M |
| `private.is_service_role()` | dựa trên claim `role` hoặc `session_user` superuser | M |

## 5. Storage

4 bucket private (`meter-photos`, `maintenance-photos`, `tenant-documents`, `verification-documents`), quyền theo thư mục đầu
`{owner_id}/…` (`backend/supabase/migrations/20261207001000_storage.sql`). `maintenance-photos` cho **mọi người thuê (kể cả cũ)** của chủ nhà đọc. Không có policy UPDATE/DELETE (trừ tenant-documents DELETE) → không ghi đè. Giới hạn 5 MB + MIME ở cấu hình bucket (chỉ hiệu lực trên Storage API thật). | M

## 6. Mobile (frontend/mobile)

| Bề mặt | Rủi ro |
|---|---|
| Phiên Supabase (access + refresh token) lưu **AsyncStorage** (không mã hóa) | L |
| Quét QR: URL `https://…/r/<token>` bất kỳ host nào đều được mở bằng nút "Mở trang thông tin phòng" | M |
| Tải ảnh sửa chữa lên `maintenance-photos/{owner_id}/{room_id}/…` | L |

## 7. Hạ tầng & cấu hình

| Bề mặt | Hiện trạng | Rủi ro |
|---|---|---|
| Biến môi trường | Zod validate (`lib/env.ts`); secret chỉ phía server; `.env.local` trống; `.env.example` mặc định `DATA_MODE=demo` | M |
| Secrets trong repo | Gitleaks: 1 phát hiện = JWT giả trong test redaction (dương tính giả) | L |
| Dependencies | npm audit: 3 moderate (minimatch ReDoS qua tooling Expo, chỉ lúc build) | L |
| Source map / secret trong bundle client | Không có | L |
| CI/CD, Docker, TLS, CORS | Chưa tồn tại / phụ thuộc Vercel & Supabase | — |
