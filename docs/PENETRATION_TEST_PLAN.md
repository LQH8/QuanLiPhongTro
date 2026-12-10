# PENETRATION TEST PLAN — SmartHost AI

> Kế hoạch kiểm thử xâm nhập · 2026-12-08 · Phạm vi: [SECURITY_TEST_SCOPE.md](SECURITY_TEST_SCOPE.md) ·
> Bề mặt: [SECURITY_ATTACK_SURFACE.md](SECURITY_ATTACK_SURFACE.md) · Kết quả: [PENETRATION_TEST_REPORT.md](PENETRATION_TEST_REPORT.md)

## 1. Phương pháp
1. **Recon:** đọc toàn bộ route, Server Action, mutation, migration (RLS, GRANT, SECURITY DEFINER), cấu hình, mobile.
2. **Kiểm thử chủ động an toàn:** mỗi kỹ thuật tấn công được viết thành kịch bản tái chạy được trong `tests/security/`.
   Trạng thái mỗi kịch bản: `PASS` (bị chặn) · `VULN` (khai thác được) · `INFO` · `SKIP`.
3. **Xác minh thủ công** mọi phát hiện (không dựa vào kết quả scanner), ghi bằng chứng an toàn, file:line, cách sửa.
4. **Sửa & retest** (giai đoạn sau, do Lead): suite giữ nguyên làm regression; exit code ≠ 0 khi còn `VULN`.

## 2. Ma trận kiểm thử

| Nhóm (brief) | Kịch bản | Cách thực hiện | Suite |
|---|---|---|---|
| A. Authentication | truy cập khu bảo vệ khi chưa đăng nhập; cookie demo giả mạo/rác; demo ở production; open redirect `?next=`; cờ cookie; enumeration tài khoản; brute-force/rate limit | HTTP + review | web W06–W10, W16; review |
| A. (GoTrue) | session fixation, hết hạn & xoay vòng refresh token, reset mật khẩu, thu hồi phiên | — | **BLOCKED** (cần Supabase) |
| B. Authorization / BOLA / IDOR | Owner B ↔ Owner A trên mọi bảng; cập nhật/xóa theo id đoán được; đổi `owner_id`; gọi mọi RPC với id của người khác; MANAGER/STAFF vượt quyền; STAFF ngoài khu được gán; tenant ↔ tenant | PGlite với vai trò thật | db A*, B*, C*, D*, E* |
| B. Leo thang | tự cấp SUPER_ADMIN, tự duyệt xác minh, nâng gói, sửa vai trò nhân viên, **gán người khác làm nhân viên/người thuê** | PGlite | db C*, G* |
| C. Injection | SQL (format/%s trong plpgsql), PostgREST filter (`.or()`), tham số tìm kiếm, payload VietQR | review + HTTP | review; web W14 |
| D. XSS / trình duyệt | reflected (q, status, token, next=javascript:), stored (React escape), CSP, clickjacking, CSRF Server Action | HTTP + Chromium | web W01–W03, W11, W14 |
| E. API | webhook/cron không/sai khóa, lỗi lộ stack, phương thức lạ (TRACE), body lớn, rate limit | HTTP + review | web W05, W12, W13, W15, W16 |
| F. File upload | MIME/size/path/ghi đè/SVG ở Storage API | — | **BLOCKED**; RLS storage kiểm ở db D05, E05–E07, H02 |
| G. SSRF / path traversal | fetch URL do người dùng nhập (không có), đường dẫn storage, `/r/[token]`, QR mobile | review | web W18 |
| H. Business logic | người thuê tự đánh dấu đã trả, số tiền âm/0/lẻ/tràn, hợp đồng chồng lấn, liên kết webhook giả, **vượt giới hạn gói**, truy cập sau khi hết quyền | PGlite | db E02, F*, H* |
| H. Race condition | thanh toán đồng thời | — | **NOT TESTED** (PGlite 1 phiên; thiết kế dùng `FOR UPDATE`) |
| I. Supabase | RLS tắt, anon, SECURITY DEFINER, RPC thiếu kiểm quyền, storage policy | PGlite | db A*, B*, J* |
| J. Misconfiguration | source map, secret trong bundle, X-Powered-By, demo ở production, secret trong repo | HTTP + Gitleaks | web W03, W08, W17; Gitleaks |
| K. Logging | log chứa PII/token, người dùng đọc/sửa log, giả mạo sự kiện, flood log, thuộc tính audit giả | PGlite + review | db C07, J01–J07; review logger |

## 3. Tiêu chí mức độ (theo khả năng khai thác trong cấu hình production)
- **CRITICAL:** đọc/sửa dữ liệu của chủ nhà/người thuê khác hàng loạt, chiếm quyền admin, xác nhận thanh toán giả.
- **HIGH:** chiếm quyền/gán quyền tài khoản khác không cần đồng ý, gian lận thanh toán có tính khả thi, rò rỉ PII có mục tiêu.
- **MEDIUM:** rò rỉ dữ liệu trong cùng chủ nhà vượt quyền tối thiểu, vượt giới hạn thương mại, open redirect, thiếu chống brute-force.
- **LOW:** toàn vẹn thuộc tính/log, cấu hình phòng thủ chiều sâu thiếu, rủi ro phụ thuộc cấu hình triển khai.
- **INFORMATIONAL:** quan sát, không khai thác được qua API.

## 4. Lệnh chạy

```powershell
# DB (không cần server)
node tests/security/db-attacks.mjs
# Web (bản build hiện có, KHÔNG build lại trong giai đoạn 1)
cd frontend/web; $env:DATA_MODE="demo"; npx next start -p 3300      # cửa sổ 1
$env:BASE_URL="http://localhost:3300"; node tests/security/web-attacks.mjs   # cửa sổ 2 (tại root)
# Secrets & dependencies
& "$env:LOCALAPPDATA\Programs\gitleaks\gitleaks.exe" dir . --redact --no-banner   # cấu hình bỏ qua node_modules/.next: xem PENETRATION_TEST_REPORT §5
npm audit
```

## 5. Retest (giai đoạn 5)
Sau khi sửa: chạy lại cả hai suite (phải `exit 0`), cộng thêm biến thể: tham số khác, vai trò khác, gọi API trực tiếp
(PostgREST với JWT) và qua giao diện, phiên hết hạn, người dùng đã mất quyền. Khi có Supabase staging: bổ sung các mục BLOCKED ở §2.
