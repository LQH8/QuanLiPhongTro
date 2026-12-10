# SECURITY HARDENING CHECKLIST — SmartHost AI

> 2026-12-08 · Đối chiếu OWASP Top 10:**2025** và ASVS **5.0** theo tên danh mục mà nhóm kiểm thử nắm được —
> **xác minh lại với owasp.org** (đặc biệt số thứ tự/tên danh mục 2025 và tên chương ASVS 5.0).
> Ký hiệu: ✅ đạt + có bằng chứng · ⚠️ một phần / rủi ro còn lại · ⬜ chưa làm · 🔒 BLOCKED (cần Supabase/domain thật).
> Bằng chứng: [SECURITY_RETEST_REPORT.md](SECURITY_RETEST_REPORT.md) · Lỗ hổng: [VULNERABILITY_REGISTER.md](VULNERABILITY_REGISTER.md)

## 1. Ánh xạ phát hiện ↔ chuẩn

| OWASP Top 10:2025 | ASVS 5.0 | Phát hiện | Trạng thái |
|---|---|---|---|
| A01 Broken Access Control | V8 Authorization | SEC-001, 002, 003, 005, 006, 008, 013 | ✅ (DB/local) · 🔒 Storage API, PostgREST HTTP |
| A02 Security Misconfiguration | V13 Configuration, V3 Web Frontend | SEC-004, 011, 021 | ✅ 004, 011 · ⬜ 021 (OPEN) · 🔒 HSTS |
| A03 Software Supply Chain Failures | V15 Secure Coding & Architecture | SEC-017 | ⚠️ ACCEPTED_RISK (tooling Expo) |
| A04 Cryptographic Failures | V14 Data Protection, V11 Cryptography | SEC-016 | ⚠️ sửa, chưa test thiết bị |
| A05 Injection | V1 Encoding & Sanitization | (không phát hiện: W14, PostgREST filter, plpgsql review) | ✅ |
| A06 Insecure Design | V2 Validation & Business Logic | SEC-002, 007, 019 | ✅ 002, 007 · ⚠️ 019 ACCEPTED_RISK |
| A07 Authentication Failures | V6 Authentication, V7 Session | SEC-012, 014, 020 | ⚠️ 012/014 RETESTED · 🔒 020, GoTrue |
| A08 Software or Data Integrity Failures | V2, V8 | SEC-009, 010 | ✅ |
| A09 Logging & Alerting Failures | V16 Security Logging & Error Handling | SEC-015 | ✅ (header client = `client_reported`) |
| A10 Mishandling of Exceptional Conditions | V16 | SEC-018 | ⚠️ 405 cho PUT/DELETE/PATCH; TRACE ACCEPTED_RISK |

## 2. Checklist triển khai (trước khi đưa vào sử dụng thật)

### Xác thực & phiên
- [x] Server xác thực bằng `getUser()`/`getClaims()`; không tin `getSession()` (proxy dùng `getClaims`, action dùng `getUser`).
- [x] Rate limit đăng nhập/đăng ký/quên mật khẩu theo IP + tài khoản (băm), trước khi gọi nhà cung cấp xác thực.
- [x] Không lộ email đã đăng ký khi đăng ký / quên mật khẩu (SEC-020 — mã đã sửa, 🔒 chưa quan sát với GoTrue).
- [x] Redirect sau đăng nhập chỉ cùng origin + khu vực cho phép (SEC-003).
- [ ] 🔒 Cấu hình Supabase Auth: bật xác nhận email, giới hạn rate của Auth, độ dài/độ mạnh mật khẩu, thời hạn JWT/refresh — xác minh trên project.
- [ ] Cân nhắc CAPTCHA / độ trễ tăng dần thay vì khóa cứng 15 phút (chống khóa tài khoản nạn nhân).

### Phân quyền & cách ly dữ liệu
- [x] RLS bật trên 32/32 bảng `public`; GRANT tường minh; quyền **cột** cho `employees`, `tenants`, `profiles`.
- [x] Liên kết tài khoản (nhân viên, người thuê) chỉ qua **lời mời + chấp nhận** của chính người dùng.
- [x] STAFF giới hạn theo khu/phòng được gán (người thuê, hợp đồng, hóa đơn, chỉ số, sửa chữa, ảnh).
- [x] Người thuê rời đi không thấy hóa đơn sau ngày rời; storage ảnh theo phòng đang thuê.
- [x] Client không thể xác nhận thanh toán / sửa `paid_amount` / tự cấp vai trò.
- [ ] 🔒 Chạy lại `tests/security/db-attacks.mjs` logic qua PostgREST thật (Supabase local/staging) + `supabase test db` (pgTAP).

### Trình duyệt & HTTP
- [x] CSP (không nonce do PPR — `'unsafe-inline'` cho script, ghi nhận), `frame-ancestors 'none'`, XFO DENY, nosniff, Referrer-Policy,
      Permissions-Policy, COOP, không `X-Powered-By`, không source map công khai.
- [x] Phương thức không hỗ trợ → 405 (trừ TRACE — chặn ở edge).
- [ ] 🔒 HSTS + `upgrade-insecure-requests` bật khi triển khai HTTPS (`VERCEL=1` hoặc `ENABLE_HSTS=1`); kiểm tra TLS trên domain.
- [ ] Chặn TRACE ở CDN/reverse proxy (SEC-018).
- [ ] `/api/health`: bỏ `mode`, bảo vệ `?deep=1` (SEC-021 — OPEN).

### API & webhook
- [x] Webhook SePay: rate limit theo IP **trước** khi kiểm khóa, so khóa constant-time, giới hạn kích thước, idempotent.
- [x] Telemetry: giới hạn 32 KB / 50 sự kiện, schema chặt, 429 + `Retry-After`, lỗi không lộ nội bộ.
- [x] IP cho rate limit: không tin hop đầu của XFF; `TRUSTED_IP_HEADER` / `x-real-ip` trên Vercel (xác minh).
- [ ] 🔒 Kiểm thử SePay với khóa thật + payload thật (sandbox).

### Cấu hình & bí mật
- [x] `DATA_MODE=demo` bị từ chối ở production trừ khi `ALLOW_DEMO_IN_PRODUCTION=1`; `.env.example` mặc định `supabase`.
- [x] Không có secret trong mã nguồn (gitleaks: 1 false positive — JWT giả trong test).
- [ ] Đặt các secret (`SUPABASE_SECRET_KEY`, `SEPAY_WEBHOOK_API_KEY`, `CRON_SECRET`, `ID_NUMBER_HMAC_KEY`, `LOG_HMAC_KEY`) chỉ trên môi trường server (Vercel); xoay vòng định kỳ.
- [ ] `npm audit` trong CI; nâng Expo khi có bản vá `minimatch` (SEC-017).

### Dữ liệu cá nhân & log
- [x] CCCD chỉ lưu HMAC + 4 số cuối, cần đồng ý; ảnh CCCD ở bucket chỉ OWNER/MANAGER.
- [x] Log/telemetry qua `redact()`; audit bất biến; header client trong audit được gắn nhãn không tin cậy.
- [ ] Chính sách lưu trữ & xóa theo Nghị định 13/2023/NĐ-CP và Luật BVDLCN (xác minh yêu cầu pháp lý).

### Mobile
- [x] Phiên lưu Keychain/Keystore (SEC-016); QR chỉ mở origin của ứng dụng (SEC-013).
- [ ] Kiểm thử trên thiết bị thật (SecureStore, camera, deep link); certificate/SSL pinning — cân nhắc.

## 3. Rủi ro còn lại (residual)
1. `script-src 'unsafe-inline'` (đánh đổi do PPR) — nếu xuất hiện lỗi XSS, CSP không chặn được script nội tuyến.
2. Rate limit theo IP yếu khi tự host không có proxy tin cậy.
3. Khóa tài khoản 15 phút có thể bị lạm dụng để làm phiền người dùng.
4. Toàn bộ kết luận về RLS/Storage dựa trên PGlite + shim; hành vi PostgREST/Storage/GoTrue thật **chưa** được kiểm chứng.
5. Không có kiểm thử race condition thật (cần nhiều kết nối Postgres).
