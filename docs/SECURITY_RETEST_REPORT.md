# SECURITY RETEST REPORT — SmartHost AI

> Kiểm thử lại vòng 2 (sau khắc phục) · 2026-12-08 · Môi trường: Windows 11, Node 22.17, PGlite (shim Supabase), web production build
> `next start` **cục bộ** (`DATA_MODE=demo`, `ALLOW_DEMO_IN_PRODUCTION=1`), Playwright Chromium. Không có Supabase/Docker → GoTrue,
> PostgREST qua HTTP, Storage API: **BLOCKED**. Mọi tài khoản/dữ liệu là dữ liệu kiểm thử; không chạm production hay bên thứ ba.

## 1. Kết quả tổng hợp

| Bộ kiểm thử | Lệnh | Trước sửa (giai đoạn 1) | Sau sửa (vòng 2) |
|---|---|---|---|
| DB attack suite (PGlite) | `node tests/security/db-attacks.mjs` | 49 chặn · **14 lọt** · 1 info | **74 chặn · 0 lọt** · 1 info (63 cũ + 11 biến thể vòng 2) |
| Web attack suite | `$env:BASE_URL="http://localhost:3300"; node tests/security/web-attacks.mjs` | 12 chặn · **5 lọt** · 1 info | **24 chặn · 0 lọt** · 4 info (exit 0) |
| Migration validator | `npm run db:validate` | 40/40 | **40/40** (32 bảng; luồng mời/chấp nhận mới) |
| Unit — web | `npx vitest run` (frontend/web, PowerShell) | 62 | **91/91** (+safe-redirect 19 case, env guard, trusted IP, rate limit auth) |
| Unit — packages | `npx vitest run` (root) | 59 | **59/59** |
| QA chức năng (hồi quy) | `npx playwright test tests/e2e/qa --project=desktop` | 54/54 | **54/54** (với CSP bật) |
| Smoke e2e (desktop + Pixel 7) | `npx playwright test tests/e2e/smoke.spec.ts` | 10/10 | **10/10** |
| Typecheck | web, mobile, 5 packages | pass | **pass**; ESLint web 0 lỗi |
| Gitleaks | `gitleaks dir . --config tests/security/gitleaks.toml` | 1 (JWT giả trong test) | 1 (cùng JWT giả — false positive) |

## 2. Kiểm thử vòng 2 "như hacker lần thứ hai" (biến thể, vai trò/tài khoản khác, API trực tiếp)

| ID | Kịch bản | Kết quả |
|---|---|---|
| R01 | SEC-002: `invite_tenant_account` với email đã đăng ký vs chưa đăng ký | Cùng kết quả (id lời mời) — không còn oracle |
| R02 | SEC-002: người thuê B nhận lời mời gửi tới tenant A; liệt kê lời mời | `INVITATION_NOT_FOUND`; bảng lời mời không đọc được |
| R03 | SEC-002: portal nạn nhân trước khi đồng ý | 0 hóa đơn / 0 tài khoản ngân hàng của kẻ tấn công; chỉ thấy 1 lời mời chờ |
| R04 | SEC-001: kích hoạt / sửa `joined_at` / gán `user_id` qua UPDATE | Cả 3 bị từ chối (quyền cột + policy) |
| R05 | SEC-001: nạn nhân **chủ động** nhận lời mời của C sau đó | Ngữ cảnh phiên vẫn là chủ nhà A (nhận việc sớm nhất) |
| R06 | SEC-001: gọi auto-accept hàng loạt | `permission denied` |
| R07 | SEC-001: người ngoài nhận lời mời của email khác | `INVITATION_NOT_FOUND` |
| R08 | SEC-005: STAFF đọc người thuê/contract_tenants/đồng nghiệp ngoài phạm vi | Chỉ thấy người thuê khu được gán; 0 liên kết khu khác; 0 đồng nghiệp |
| R09 | SEC-010: STAFF insert chỉ số "đã xác nhận bởi chủ nhà" | Lưu `recorded_by = staff`, `confirmed_by = null` |
| R10 | SEC-007: kích hoạt nhiều khu trong 1 câu UPDATE | `PLAN_LIMIT_REACHED`, vẫn 1 khu active |
| R11 | SEC-009: sửa tên (được) và email (cấm) trong cùng phiên | Tên đổi được; email bị chặn |
| W08 | SEC-011: chạy guard env thật | demo + production → từ chối; có cờ → cho phép |
| W09 | SEC-003: 9 payload (`/\`, TAB, LF, `//`, `///`, `https:`, `javascript:`, `%5C`, `%2F%2F`) | Tất cả bị từ chối |
| W16 | SEC-012: 140 request `/api/telemetry` | 429 sau 121 request, `Retry-After` > 0 |
| W18 | SEC-013: classifier QR thật, 5 trường hợp | Đúng cả 5 (host lạ, subdomain giả, http, đúng origin, `smarthost://`) |
| W19 / W19b | SEC-018: PUT/DELETE/PATCH; TRACE | 405; TRACE 500 body chung (ACCEPTED_RISK) |
| W20 / W21 | `/api/telemetry`: >32 KB, JSON hỏng, 51 sự kiện, type sai; thân lỗi | 413/400/400/400; không lộ stack/nội bộ |
| W22 | SEC-014: xoay hop đầu XFF giả (proxy nối hop thật) | Vẫn bị 429 sau 121 request |
| W23 | SEC-014: tự host không proxy, XFF 1 giá trị | INFO — rủi ro còn lại đã ghi nhận |
| W24 | SEC-021: `/api/health` | INFO — vẫn lộ `mode`, deep probe không xác thực (OPEN) |
| W25 | SEC-004: nội dung CSP | Đủ `frame-ancestors/object-src/base-uri/form-action/default-src`, không wildcard |
| W26 | SEC-015: gửi `X-Request-Id` giả | Server trả id mới (UUID), không phản chiếu id giả |
| W27 | Đổi giá trị cookie demo sang vai trò khác giữa phiên | Không vào được khu của vai trò khác |

## 3. Chưa kiểm thử / bị chặn bởi môi trường
- **BLOCKED (cần Supabase):** session fixation, hết hạn/refresh token, reset mật khẩu, thu hồi phiên khi đăng xuất, brute-force thật qua
  GoTrue, quyền cột/RLS qua PostgREST HTTP, Storage API (MIME, kích thước, SVG, ghi đè, signed URL), SePay với khóa thật, TLS/HSTS/CORS trên domain.
- **NOT TESTED:** race condition (PGlite một phiên), ứng dụng mobile trên thiết bị (SecureStore, quét QR bằng camera), SEC-020 (phản hồi GoTrue).
- **Không có công cụ:** OWASP ZAP, Burp Suite, Semgrep, Trivy (xem SECURITY_TEST_SCOPE.md).

## 4. Cách chạy lại
```powershell
npm run db:validate
node tests/security/db-attacks.mjs                 # exit 1 nếu còn lỗ hổng
cd frontend/web; $env:DATA_MODE="demo"; $env:ALLOW_DEMO_IN_PRODUCTION="1"; npm run build; npx next start -p 3300   # cửa sổ 1
cd ..\..; $env:BASE_URL="http://localhost:3300"; node tests/security/web-attacks.mjs          # cửa sổ 2
cd frontend/web; $env:E2E_BASE_URL="http://localhost:3300"; npx playwright test tests/e2e --project=desktop
```
Lưu ý: chạy bộ QA **trước** web attack suite (W16/W22 cố ý làm cạn bucket rate limit telemetry trong 60 giây).
