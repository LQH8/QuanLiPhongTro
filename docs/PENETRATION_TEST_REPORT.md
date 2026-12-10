# PENETRATION TEST REPORT — SmartHost AI (giai đoạn 1)

> Red team giai đoạn 1 · 2026-12-08 · Phạm vi: [SECURITY_TEST_SCOPE.md](SECURITY_TEST_SCOPE.md) · Kế hoạch:
> [PENETRATION_TEST_PLAN.md](PENETRATION_TEST_PLAN.md) · Chi tiết từng lỗ hổng: [VULNERABILITY_REGISTER.md](VULNERABILITY_REGISTER.md).
> Giai đoạn này **chỉ phát hiện và chứng minh** — chưa sửa mã sản phẩm. Không kết luận hệ thống đã an toàn.

## 1. Tóm tắt điều hành

- **Không có lỗ hổng CRITICAL.** Ranh giới chính đứng vững: chủ nhà B không đọc/sửa được bất kỳ dữ liệu nào của chủ nhà A (31 bảng),
  người thuê không đọc được hóa đơn/hợp đồng/hồ sơ của người thuê khác, **không ai tự xác nhận được thanh toán** (không GRANT, không
  policy, hàm `apply_payment` từ chối), anon không đọc bảng nào và không gọi được hàm nào, mọi RPC SECURITY DEFINER đều chặn id của chủ nhà khác.
- **2 lỗ hổng HIGH** cùng một gốc: chủ nhà có thể **tự gắn tài khoản người khác** vào tài khoản của mình — làm nhân viên ACTIVE
  (SEC-001, chiếm ngữ cảnh phiên) hoặc làm người thuê (SEC-002, chèn hóa đơn có QR ngân hàng của kẻ gian vào portal nạn nhân; hàm còn
  trả user id theo email). Cần sửa trước khi đưa vào sử dụng thật.
- **5 MEDIUM**: open redirect sau đăng nhập, STAFF đọc PII người thuê ngoài khu được gán, ảnh sửa chữa đọc chéo giữa người thuê,
  vượt giới hạn gói, thiếu rate limit trong bản build đã kiểm (mã nguồn mới đã bổ sung — chờ retest).

| Mức | Số lượng | Mã |
|---|---|---|
| CRITICAL | 0 | — |
| HIGH | 2 | SEC-001, SEC-002 |
| MEDIUM | 5 | SEC-003, SEC-005, SEC-006, SEC-007, SEC-012 |
| LOW | 9 | SEC-004, SEC-008, SEC-009, SEC-010, SEC-011, SEC-013, SEC-014, SEC-015, SEC-016 |
| INFORMATIONAL | 5 | SEC-017, SEC-018, SEC-019, SEC-020 (NOT TESTED), SEC-021 (NOT TESTED qua HTTP) |
| **Tổng** | **21** | Đã sửa: 0 · Đã retest: 0 · Chưa xử lý: 21 (SEC-012 đang được Lead khắc phục trong mã nguồn) |

## 2. Kết quả chạy suite (lần cuối, 2026-12-08)

| Suite | Môi trường | Kết quả |
|---|---|---|
| `node tests/security/db-attacks.mjs` | PGlite + 13 migration (gồm `20261208000100`, `20261208000200`) | **49 chặn · 14 khai thác được · 1 info · 0 lỗi** (exit 1) |
| `node tests/security/web-attacks.mjs` | `next start` :3300, `DATA_MODE=demo`, bản build 2026-12-07 | **12 chặn · 5 khai thác được · 1 info · 0 lỗi** (exit 1) |
| Gitleaks 8.30.1 `dir` (bỏ qua node_modules/.next) | ~9 MB mã nguồn | 1 phát hiện = JWT giả trong `packages/shared/src/observability.test.ts` (fixture test redaction) → **dương tính giả**, không có secret thật |
| npm audit | root workspace | 0 critical · 0 high · 3 moderate (SEC-017) |
| Kiểm tra bundle client | `.next/static` | 0 source map · 0 chuỗi secret |
| Chromium (Playwright) | localhost:3300 | xác nhận SEC-003: `/\evil.example`, `/\t/evil.example` → `http://evil.example/` |

### Đã kiểm và bị chặn (tóm tắt các kịch bản PASS)
Anon (bảng, hàm, storage) · chủ nhà B đọc/sửa/chèn/đổi `owner_id` dữ liệu A · 8 RPC với id của A (`apply_payment`, `void_invoice`,
`reverse_payment`, `terminate_rental_contract`, `create_rental_contract`, `create_invoice_with_items`, `create_maintenance_request`,
`link_tenant_account` trên người thuê của A) · sửa `paid_amount`, chèn `payments`, tự cấp SUPER_ADMIN, tự duyệt xác minh, gọi RPC admin,
sửa/xóa audit log, gọi `mark_overdue_invoices`, tự nâng gói · MANAGER/STAFF tự nâng quyền, MANAGER mời nhân viên · STAFF đọc
phòng/hóa đơn/thanh toán/CCCD ngoài phạm vi, ghi chỉ số khu khác · người thuê đọc dữ liệu người thuê khác, tự đánh dấu đã trả,
hạ giá phòng/hợp đồng, báo sửa chữa phòng người khác, đọc CCCD và tài liệu xác minh · số tiền âm/0/lẻ/tràn, hợp đồng chồng lấn,
liên kết webhook giả · bảng log mới: anon/user không đọc/ghi `auth_events`, `telemetry_events`, không gọi `rate_limit_hit`
(không thể khóa tài khoản người khác qua RPC), không sửa log · trang bảo vệ khi chưa đăng nhập (7 route), cookie rác, CSRF Server
Action từ Origin lạ, webhook/cron không khóa, XSS phản xạ (q/status/token/next=javascript:), lỗi không lộ stack/SQL cho client,
XFO/nosniff/Referrer-Policy, không X-Powered-By, cờ cookie HttpOnly+SameSite=Lax+Secure.

## 3. Phát hiện chính (chi tiết ở VULNERABILITY_REGISTER)

| ID | Mức | Tóm tắt | Hướng sửa |
|---|---|---|---|
| SEC-001 | HIGH | Insert/update `employees` với `user_id` bất kỳ + `status='active'` → nạn nhân thành nhân viên của kẻ gian, `current_session_context` trả chủ nhà của kẻ gian | Grant theo cột, insert chỉ `invited` + `user_id null`, kích hoạt bằng chấp nhận lời mời; chọn ngữ cảnh chủ nhà tường minh |
| SEC-002 | HIGH | `link_tenant_account` không cần đồng ý, trả uid theo email, cấp TENANT; `tenants.user_id` sửa trực tiếp được → hóa đơn + QR kẻ gian trong portal nạn nhân | Luồng lời mời/chấp nhận, không trả uid, revoke cột `user_id` |
| SEC-003 | MEDIUM | `safeNext` bị vượt bằng `\` và TAB | Phân tích bằng `new URL` + so origin + allow-list tiền tố |
| SEC-005 | MEDIUM | `tenants_select` cho STAFF mọi người thuê | Giới hạn STAFF theo `staff_room_ids()` |
| SEC-006 | MEDIUM | `maintenance-photos` cho mọi người thuê (kể cả cũ) đọc | Thư mục theo phòng + `my_room_ids()` |
| SEC-007 | MEDIUM | Giới hạn gói chỉ kiểm khi INSERT | Trigger BEFORE UPDATE OF status |
| SEC-012 | MEDIUM | Không rate limit (bản build cũ) | Đã có trong mã nguồn — build lại + retest |

## 4. Chưa kiểm thử / bị giới hạn bởi môi trường

| Hạng mục | Trạng thái | Lý do / điều kiện mở khóa |
|---|---|---|
| GoTrue: session fixation, hết hạn & xoay vòng refresh token, reset mật khẩu, thu hồi phiên khi đăng xuất, brute-force đăng nhập thật, enumeration (SEC-020) | BLOCKED | Chưa có Supabase project (chủ dự án: task INFRA-001) |
| PostgREST qua HTTP: schema expose, column grant, RPC qua REST, phân trang lạm dụng, lỗi lộ thông tin | BLOCKED | như trên — suite DB mô phỏng đúng vai trò/claims nhưng không có tầng HTTP |
| Storage API: MIME giả, file lớn, SVG độc, ghi đè, path traversal, TTL signed URL | BLOCKED | như trên — chỉ kiểm được policy RLS |
| `/api/telemetry`, `/api/health`, rate limit mới, `getClaims` trong `proxy.ts` | NOT TESTED qua HTTP | Không có trong bản build 2026-12-07; Lead yêu cầu không build lại. Đã review mã (SEC-014, SEC-021) |
| Webhook SePay đúng khóa / payload thật / sandbox | BLOCKED | Chưa có `SEPAY_WEBHOOK_API_KEY`, chưa có sandbox |
| Race condition (thanh toán đồng thời, đặt phòng đồng thời) | NOT TESTED | PGlite chỉ một phiên; thiết kế dùng `SELECT … FOR UPDATE` + unique key |
| TLS, HSTS, CORS trên domain thật; CI/CD; container | NOT TESTED | Chưa triển khai |
| Semgrep, OWASP ZAP, Burp Suite, Trivy | NOT TESTED | Không có trong máy; không tự cài |
| Mobile trên thiết bị (deep link, camera, lưu trữ) | NOT TESTED | Chỉ review tĩnh |
| Chế độ `DATA_MODE=supabase` của web (đọc/ghi thật, cookie Supabase) | BLOCKED | Cần Supabase |

## 5. Rủi ro còn tồn tại sau giai đoạn 1
1. Hai lỗ hổng HIGH chưa sửa — **không nên đưa vào sử dụng thật** trước khi sửa và retest SEC-001/SEC-002.
2. Mọi kết luận về RLS dựa trên PGlite + shim; phải chạy lại `db-attacks.mjs` tương đương bằng PostgREST thật (JWT thật) trên staging.
3. Bề mặt mới (telemetry ẩn danh + khóa IP từ X-Forwarded-For) có thể bị lạm dụng để ghi nhiều sự kiện nếu proxy không ghi đè header (SEC-014).

## 6. Lệnh chạy lại

```powershell
node tests/security/db-attacks.mjs                       # exit 0 khi không còn VULN
cd frontend/web; $env:DATA_MODE="demo"; npx next start -p 3300   # (cửa sổ khác)
$env:BASE_URL="http://localhost:3300"; node tests/security/web-attacks.mjs
& "$env:LOCALAPPDATA\Programs\gitleaks\gitleaks.exe" dir . --config tests/security/gitleaks.toml --redact --no-banner
npm audit
```

---

## 7. Tổng kết cuối (sau giai đoạn 2 — khắc phục + kiểm thử lại vòng 2, 2026-12-08)

> Phần trên (giai đoạn 1) được giữ nguyên làm lịch sử. Chi tiết: [SECURITY_REMEDIATION_REPORT.md](SECURITY_REMEDIATION_REPORT.md),
> [SECURITY_RETEST_REPORT.md](SECURITY_RETEST_REPORT.md), [SECURITY_HARDENING_CHECKLIST.md](SECURITY_HARDENING_CHECKLIST.md).

| Chỉ số | Số lượng |
|---|---|
| Tổng lỗ hổng phát hiện | **21** |
| CRITICAL / HIGH / MEDIUM / LOW / INFO | 0 / 2 / 5 / 9 / 5 |
| Đã sửa (mã/DB) | **17** (SEC-001…016, 018 một phần, 020) — trong đó SEC-016, SEC-020 chưa retest được |
| Retest vòng 2 thành công (VERIFIED/RETESTED) | **15** (VERIFIED 13 · RETESTED 2: SEC-012, SEC-014) |
| ACCEPTED_RISK | 2 (SEC-017, SEC-019) + phần TRACE của SEC-018 |
| Chưa xử lý (OPEN) | **1** — SEC-021 (INFO, `/api/health`; ngoài phạm vi file của giai đoạn 2, chuyển Lead) |
| HIGH/MEDIUM còn mở | **0** |

**Suite sau sửa:** DB attack 74 chặn / 0 lọt; web attack 24 chặn / 0 lọt / 4 info; validator 40/40; unit web 91/91, packages 59/59;
QA Playwright 54/54 + smoke 10/10 (không hồi quy chức năng, CSP không gây lỗi console).

**Khu vực chưa kiểm thử / bị giới hạn bởi môi trường:** GoTrue (phiên, token, reset, brute-force thật), PostgREST qua HTTP, Storage API,
SePay thật, TLS/HSTS/CORS trên domain, race condition (PGlite một phiên), mobile trên thiết bị, các công cụ ZAP/Burp/Semgrep/Trivy (không có).

**Rủi ro còn tồn tại:** `script-src 'unsafe-inline'` (đánh đổi do Partial Prerendering); rate limit theo IP khi tự host không có proxy;
khóa tài khoản tạm thời có thể bị lạm dụng; kết luận RLS/Storage dựa trên PGlite (cần chạy lại trên Supabase thật); SEC-021 OPEN.
Báo cáo này **không** khẳng định hệ thống an toàn tuyệt đối — chỉ ghi nhận những gì đã kiểm chứng trong phạm vi và môi trường nêu trên.
