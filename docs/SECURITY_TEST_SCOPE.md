# SECURITY TEST SCOPE — SmartHost AI

> Phạm vi kiểm thử xâm nhập (red team) giai đoạn 1 · 2026-12-08 · Người thực hiện: Claude Code (worker SEC).
> Mọi bằng chứng dùng tài khoản và dữ liệu giả lập. Không có dữ liệu thật, không có môi trường production.

## 1. Mục tiêu được phép

| Hạng mục | Giá trị | Ghi chú |
|---|---|---|
| Web (HTTP) | `http://localhost:3300` | `next start` với `DATA_MODE=demo`, bản build `frontend/web/.next` ngày **2026-12-07** (chưa có `/api/health`, `/api/telemetry`, rate limit đăng nhập) |
| Domain được phép | `localhost`, `127.0.0.1` | Suite web từ chối mọi host khác (trừ khi đặt `SEC_ALLOW_TARGET=1` cho staging **đã được duyệt**) |
| Database | PGlite (Postgres WASM, trong RAM) + shim Supabase | Áp **toàn bộ** `backend/supabase/migrations/*` (13 file, gồm `20261208000100`, `20261208000200`) |
| Storage | Bảng `storage.objects`/`storage.buckets` trong shim + 4 bucket private | Chỉ kiểm được **RLS policy**, không kiểm được Storage API |
| Mã nguồn | toàn bộ repo `d:\DOANTOTNGHIEP` (trừ `node_modules`, `.next`) | Review thủ công + Gitleaks + npm audit |
| Mobile | `frontend/mobile/src` — review tĩnh | Không có thiết bị/emulator |

## 2. API thuộc phạm vi

| Endpoint | Kiểm thử |
|---|---|
| Trang: `/`, `/login`, `/register`, `/forgot-password`, `/dashboard/*`, `/portal/*`, `/admin/*`, `/r/[token]`, `/onboarding` | HTTP (bản build 12-07) |
| Server Actions (`frontend/web/src/lib/server/*-actions.ts`) | HTTP (CSRF, action id) + review code |
| `POST /api/webhooks/sepay` | HTTP (chưa cấu hình khóa → 503) + review |
| `GET /api/cron/mark-overdue` | HTTP + review |
| `POST /api/telemetry`, `GET /api/health` | **Chỉ review code** — không có trong bản build đang chạy, không được phép build lại (NOT TESTED qua HTTP) |
| Supabase PostgREST / RPC (`public.*`) | Mô phỏng chính xác vai trò `authenticated`/`anon` + `request.jwt.claims` trong PGlite |

## 3. Tài khoản kiểm thử (tạo trong PGlite, email miền `test.local`)

| Tài khoản | Vai trò | Ghi chú |
|---|---|---|
| owner.a@test.local | OWNER (gói pro) | 2 khu (P1, P2), 3 phòng, 3 người thuê, hóa đơn đã phát hành |
| owner.b@test.local | OWNER (gói free) | 1 khu |
| owner.c@test.local | OWNER (gói pro) | **Kẻ tấn công** — chủ nhà hợp lệ cố can thiệp người dùng khác |
| tenant.a@test.local / tenant.b@test.local | TENANT của A | phòng R1 / R2 |
| tenant.c@test.local | TENANT | chưa liên kết |
| staff.a@test.local | STAFF của A | chỉ được gán khu P1 |
| manager.a@test.local | MANAGER của A | |
| admin@test.local | SUPER_ADMIN | |
| outsider@test.local | không vai trò | |

Chế độ demo web chỉ có **một** chủ nhà mẫu (OWNER/MANAGER/TENANT/SUPER_ADMIN chọn qua cookie `sh_demo_role`) — kiểm thử chéo chủ nhà chỉ thực hiện ở tầng DB.

## 4. Công cụ

| Công cụ | Trạng thái | Kết quả |
|---|---|---|
| Node 22 `fetch` / `http` + Playwright Chromium (`playwright-core`) | Có sẵn | Suite `tests/security/web-attacks.mjs`, xác nhận URL trong Chromium |
| PGlite 0.6 | Có sẵn | Suite `tests/security/db-attacks.mjs` |
| npm audit | Có sẵn | Đã chạy (3 moderate) |
| Gitleaks 8.30.1 | Tải bản Windows chính thức (phát hành 2026-03-21) vào `%LOCALAPPDATA%\Programs\gitleaks`, không cần admin | Đã chạy `gitleaks dir` |
| Semgrep | **Không có** (Python có, Semgrep chưa cài) | NOT TESTED — không tự ý cài gói Python |
| OWASP ZAP, Burp Suite, Trivy, Docker | **Không có** | NOT TESTED |
| k6 | Thuộc kiểm thử tải, không dùng cho bảo mật | — |

## 5. Ngoài phạm vi / bị chặn (BLOCKED)

- Supabase thật: **GoTrue** (session fixation, hết hạn/xoay vòng refresh token, đặt lại mật khẩu, thu hồi phiên khi đăng xuất, brute force thật), **PostgREST qua HTTP** (schema được expose, column grant, phân trang lạm dụng), **Storage API** (MIME/size thật, ghi đè, SVG, signed URL TTL, path traversal ở gateway).
- Webhook SePay thật / sandbox (chưa có khóa), giao dịch tiền (không bao giờ dùng tiền thật).
- TLS, HSTS, CORS trên domain thật; CI/CD; container — chưa tồn tại.
- Race condition thật (PGlite chỉ có một phiên).
- Mọi host bên thứ ba; `evil.example` chỉ dùng làm chuỗi kiểm tra phân tích URL, **không** gửi request tới.

## 6. Quy tắc đã tuân thủ
Không DDoS (tối đa 20 request liên tiếp cho kiểm tra rate limit), không chạm dữ liệu thật, không ghi secret/token vào báo cáo,
không sửa mã sản phẩm, không build lại web (theo yêu cầu của Lead).
