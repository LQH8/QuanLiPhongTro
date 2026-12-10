# SmartHost AI — QA Report

> Báo cáo kiểm thử thực tế. Chỉ ghi kết quả đã chạy; **FIXED** chỉ dùng sau khi đã tái hiện lại và xác minh.
> Lượt kiểm thử #1 · 2026-12-07 · Người kiểm thử: Claude Code (QA tự động + thao tác trình duyệt)

## 1. Định nghĩa trạng thái

| Trạng thái | Ý nghĩa |
|---|---|
| **Implemented** | Code đã viết, chưa có bằng chứng chạy |
| **Tested** | Có test tự động (unit/integration/e2e) chạy PASS |
| **Verified** | Đã thao tác trực tiếp trên trình duyệt / bản build và xác nhận đúng |
| **Not tested** | Chưa kiểm thử |
| **Blocked** | Không thể kiểm thử do thiếu điều kiện (ghi rõ lý do) |

Mức độ lỗi: **CRITICAL** (mất/rò rỉ dữ liệu, sai tiền, chặn toàn bộ luồng) · **HIGH** (chức năng chính hỏng) ·
**MEDIUM** (lỗi có cách né, sai hiển thị quan trọng) · **LOW** (thẩm mỹ, khả năng khám phá, chính tả).

## 2. Môi trường kiểm thử

| Thành phần | Giá trị |
|---|---|
| OS / Node | Windows 11 · Node 22.17.0 |
| Web | `next build` + `next start` (production), `DATA_MODE=demo`, cổng 3100 |
| Mobile | `expo export` Android (Hermes) + bản web export phục vụ bằng `expo serve`, viewport 390×844 cảm ứng |
| Trình duyệt | Playwright Chromium headless (chromium-headless-shell 1255) |
| Database | Không có Docker/Supabase → migration + RLS kiểm bằng PGlite + shim Supabase (`npm run db:validate`) |

**Giới hạn (Blocked):** các thao tác **ghi vào database thật** (tạo khu nhà, phòng, hợp đồng, hóa đơn, ghi nhận thanh toán,
"kiểm tra dữ liệu được lưu", "tạo phòng trùng mã") cần một Supabase project. Ở chế độ demo, server action trả về
`DEMO_READ_ONLY` — đã xác minh thông báo này hiển thị trung thực. Kiểm tra trùng mã phòng được chứng minh ở tầng DB
(unique constraint, PGlite), chưa qua giao diện. Mở khóa: cấu hình `NEXT_PUBLIC_SUPABASE_URL` + khóa, áp migration, chạy lại bộ QA.

## 3. Tổng hợp kết quả (lượt cuối)

| Bộ kiểm thử | Lệnh | Kết quả |
|---|---|---|
| Unit — packages (billing, VietQR CRC, payment code, schemas, permissions, demo data, SePay, error map) | `npx vitest run` (root, PowerShell) | **44/44 pass** |
| Unit — web (component, env, guard, brand drift 45 case) | `npx vitest run` (frontend/web) | **59/59 pass** |
| Database (RLS, cách ly, idempotency, constraint) | `npm run db:validate` | **34/34 pass** (PGlite) |
| E2E theo vai trò + bảo mật + responsive | `npx playwright test tests/e2e --project=desktop` | **59/59 pass** |
| E2E smoke trên thiết bị mobile (Pixel 7) | `npx playwright test tests/e2e/smoke.spec.ts --project=mobile` | **5/5 pass** |
| Mobile — luồng người thuê trên bản build | script Playwright (onboarding → demo → trang chủ → thanh toán → sửa chữa) | **6/6 bước pass**, 0 lỗi console, 0px tràn ngang |
| Typecheck / lint / build web | `npm run typecheck|lint|build -w @smarthost/web` | **pass** (47 trang) |
| Typecheck mobile + bundle Android | `npx tsc --noEmit`, `npx expo export --platform android` | **pass** (Hermes 8.3 MB, 4 file Inter) |
| Brand consistency | `npm run brand:check` | **pass** — 0 màu hard-code ngoài file token |

## 4. Ma trận kiểm thử theo vai trò

| Vai trò | Kịch bản | Trạng thái | Bằng chứng |
|---|---|---|---|
| OWNER | Đăng nhập (demo) → 15 mục sidebar, không lỗi console | **Verified** | `qa/owner.spec.ts` |
| OWNER | KPI tổng quan, biểu đồ, hoạt động gần đây | **Verified** | owner.spec + ảnh chụp 1440px |
| OWNER | Tạo khu nhà: thiếu dữ liệu → lỗi trường; hợp lệ → server action → thông báo demo; Esc đóng modal | **Verified** | owner.spec |
| OWNER | Tạo phòng: thiếu mã + giá âm bị từ chối | **Verified** | owner.spec |
| OWNER | Tạo phòng trùng mã / lưu vào DB | **Blocked** (cần Supabase; unique constraint đã kiểm ở PGlite) | db:validate |
| OWNER | Thêm người thuê: SĐT sai + CCCD chưa đồng ý bị từ chối | **Verified** | owner.spec |
| OWNER | Tạo hợp đồng: ngày kết thúc trước ngày bắt đầu bị từ chối | **Verified** | owner.spec |
| OWNER | Ghi chỉ số: chỉ số giảm bị từ chối; hợp lệ → thông báo demo | **Verified** | owner.spec |
| OWNER | Lập hóa đơn tháng; chi tiết hóa đơn có VietQR + mã SH; tiền mặt = 0 bị từ chối | **Verified** | owner.spec |
| OWNER | Báo cáo doanh thu | **Verified** | owner.spec |
| OWNER | Ghi nhận thanh toán vào DB thật | **Blocked** (cần Supabase) | — |
| TENANT | 9 mục portal, không lỗi console | **Verified** | `qa/tenant.spec.ts` |
| TENANT | Hóa đơn có QR số tiền còn nợ, **không** có nút tự xác nhận đã thanh toán | **Verified** | tenant.spec + mobile QA |
| TENANT | Yêu cầu sửa chữa: thiếu dữ liệu bị từ chối; hợp lệ → thông báo demo | **Verified** | tenant.spec + mobile QA |
| TENANT | Thông báo | **Verified** | tenant.spec |
| SUPER_ADMIN | 9 mục admin, không lỗi console | **Verified** | `qa/admin.spec.ts` |
| SUPER_ADMIN | Từ chối xác minh bắt buộc lý do (nút khóa đến khi nhập) | **Verified** | admin.spec |
| SUPER_ADMIN | 3 gói dịch vụ hiển thị | **Verified** | admin.spec |
| MANAGER | Không thấy & không vào được Nhân viên / Gói dịch vụ / Cài đặt | **Verified** | security.spec |
| STAFF | Giới hạn theo tòa nhà được gán | **Tested** ở tầng DB (PGlite); **Not tested** trên UI — chế độ demo chưa có danh tính STAFF | db:validate |

## 5. Kiểm thử bảo mật

| Kiểm tra | Kết quả |
|---|---|
| Khách vãng lai vào /dashboard, /portal, /admin → chuyển về đăng nhập | **Verified** |
| TENANT vào khu chủ nhà/admin; OWNER vào admin → bị chuyển về khu của mình | **Verified** |
| TENANT mở hóa đơn của người thuê khác (IDOR) → giao diện 404, `noindex`, **không** có dữ liệu hóa đơn trong HTML/RSC | **Verified** (xem BUG-003 về mã HTTP) |
| Chủ nhà A đọc dữ liệu chủ nhà B; người thuê đọc dữ liệu người thuê khác (RLS) | **Tested** (PGlite) |
| Client tự ghi `payments` / tự xác nhận thanh toán | **Tested** — bị từ chối ở DB (không grant, không policy) |
| Webhook SePay không có / sai `Authorization` → 401/503; cron không có secret → 401/503 | **Verified** |
| HTML/RSC không chứa secret (`sb_secret_`, `service_role`, khóa HMAC, khóa SePay) và không chứa `id_number_hash` | **Verified** (3 trang) |
| Tài liệu xác minh riêng tư (Storage) của người khác | **Blocked** — cần Supabase Storage thật; policy đã viết, chưa chạy |

## 6. Kiểm thử responsive

1440 · 1366 · 768 · 390 · 360 px × 16 trang (công khai, chủ nhà, người thuê, admin): **không tràn ngang** (31/31 test).
Sidebar hiển thị ở ≥ 1024px; < 1024px dùng drawer "Mở menu" — mở, điều hướng, tự đóng (**Verified**).
Bảng dữ liệu chuyển sang dạng thẻ trên mobile; nút "Lập hóa đơn tháng" luôn trong khung nhìn.

## 7. Brand consistency audit

| # | Kiểm tra | Kết quả |
|---|---|---|
| 1 | Đúng bảng màu, không màu ngoài hệ thống | ✅ `brand:check` 0 vi phạm (web + mobile); test drift: `brand.css` khớp `design-tokens.ts` |
| 2 | Typography Inter | ✅ computed style web: `Inter`; mobile: `Inter_500Medium` |
| 3 | Navy nhận diện / blue chỉ cho hành động | ✅ kiểm tra trực quan dashboard, landing, portal; link đo được `rgb(37,99,235)` = `#2563EB` |
| 4 | Không gradient, không icon trang trí | ✅ sau BUG-004 |
| 5 | Web và Mobile cùng nhận diện | ✅ cùng token, cùng font, cùng cách hiển thị trạng thái/tiền |
| 6 | Contrast chữ trạng thái trên nền nhạt | ⚠️ màu trạng thái gốc trên nền soft ~3:1 → đã thêm token `*Strong` (green-700/amber-700/red-600) vào `design-tokens.ts` |

## 8. Danh sách lỗi

| Bug ID | Tên lỗi | Module | Mức độ | Trạng thái |
|---|---|---|---|---|
| BUG-001 | Nút "Tạo hợp đồng" biến mất khi chưa đủ điều kiện | Hợp đồng (web) | LOW | FIXED (xác minh một phần) |
| BUG-002 | Header landing tràn ngang ở màn hình 360px | Landing (web) | MEDIUM | FIXED |
| BUG-003 | Trang hóa đơn không thuộc quyền trả HTTP 200 thay vì 404 | Tenant portal | LOW | WONTFIX (hành vi framework) |
| BUG-004 | Icon "sparkle" trang trí ở hero landing (vi phạm brand) | Landing (web) | LOW | FIXED |
| BUG-005 | Logo "SmartHost AI" xuống dòng ở 360px (hồi quy từ BUG-002) | Layout (web) | LOW | FIXED |

### BUG-001 — Nút "Tạo hợp đồng" biến mất khi chưa đủ điều kiện
- **Module / Mức độ:** Hợp đồng · LOW (khả năng khám phá)
- **Tái hiện:** Đăng nhập OWNER → Hợp đồng, khi mọi người thuê đều đã có hợp đồng → không có nút "Tạo hợp đồng".
- **Nguyên nhân:** `frontend/web/src/app/dashboard/contracts/page.tsx` render `null` khi thiếu phòng trống hoặc người thuê tự do.
- **File đã sửa:** `frontend/web/src/app/dashboard/contracts/page.tsx`, `frontend/web/src/components/ui/page-header.tsx` (cho phép `description` là ReactNode).
  Dữ liệu mẫu: `backend/api/src/demo/dataset.ts` thêm 1 người thuê chờ chuyển vào (phản ánh thực tế).
- **Khắc phục:** luôn hiển thị nút; khi thiếu điều kiện → nút `disabled` + `aria-describedby` trỏ tới lý do cụ thể.
- **Kiểm thử lại:** `owner.spec` — nút **enabled** và form hợp đồng chạy validation (pass). Nhánh `disabled` chỉ được typecheck/lint,
  **chưa** thao tác trên trình duyệt vì dữ liệu mẫu hiện luôn thỏa điều kiện.
- **Trạng thái:** FIXED (nhánh enabled Verified; nhánh disabled Implemented).

### BUG-002 — Header landing tràn ngang ở 360px
- **Module / Mức độ:** Landing · MEDIUM (thanh cuộn ngang ngay màn hình đầu tiên trên điện thoại nhỏ)
- **Tái hiện:** mở `/` ở viewport 360×780 → `scrollWidth` 379 > 360; phần tử tràn: nhóm nút "Đăng nhập" + "Dùng miễn phí" (right = 379px).
- **Nguyên nhân:** `gap-6` (24px) sau logo + 2 nút `whitespace-nowrap` vượt bề rộng 328px khả dụng.
- **File đã sửa:** `frontend/web/src/components/marketing/sections.tsx`
- **Khắc phục:** `gap-3 sm:gap-6`, nhóm nút `gap-1 sm:gap-2`, nhãn rút gọn "Đăng ký" dưới 400px.
- **Kiểm thử lại:** `responsive.spec` mobile-360 public pages **pass**; đo lại `scrollWidth = 360`; ảnh chụp kiểm tra trực quan.
- **Trạng thái:** FIXED

### BUG-003 — Hóa đơn không thuộc quyền trả HTTP 200
- **Module / Mức độ:** Tenant portal · LOW (không rò rỉ dữ liệu)
- **Tái hiện:** TENANT mở `/portal/invoices/<id hóa đơn người khác>` → giao diện "404 Không tìm thấy trang" nhưng mã HTTP 200.
- **Nguyên nhân:** Next.js 16 với Cache Components gửi shell prerender trước nên mã trạng thái cố định 200; `notFound()` chạy
  lúc request sẽ stream giao diện 404 và chèn `<meta name="robots" content="noindex">` (tài liệu Next.js đi kèm:
  `api-reference/file-conventions/loading.md` — "Status codes").
- **Xác minh an toàn:** HTML/RSC **không** chứa số hóa đơn, số tiền hay tên người thuê của hóa đơn đó; chỉ có id (từ chính URL).
- **File đã sửa:** không sửa sản phẩm; test bảo mật kiểm đúng điều quan trọng (không lộ dữ liệu + UI 404 + noindex).
- **Trạng thái:** WONTFIX — hành vi được framework thiết kế. Có thể xem lại nếu cần 404 thật cho API/SEO.

### BUG-004 — Icon trang trí ở hero landing
- **Module / Mức độ:** Landing · LOW (vi phạm BRAND_GUIDELINE §1, §7: không icon trang trí / "AI sparkle")
- **Tái hiện:** mở `/` → nhãn "Smart Rental Management System" có icon Sparkles.
- **File đã sửa:** `frontend/web/src/components/marketing/sections.tsx` (bỏ icon + import).
- **Kiểm thử lại:** kiểm tra DOM: nhãn không còn `svg`; lint pass; ảnh chụp 360px.
- **Trạng thái:** FIXED

### BUG-005 — Logo xuống dòng ở 360px (hồi quy từ BUG-002)
- **Module / Mức độ:** Layout · LOW (thẩm mỹ nhận diện thương hiệu)
- **Tái hiện:** sau khi sửa BUG-002, ảnh chụp `/` ở 360px cho thấy chữ "SmartHost AI" bị ngắt hai dòng.
- **Nguyên nhân:** chữ logo co lại khi nhóm nút chiếm chỗ; thiếu `whitespace-nowrap`/`shrink-0`.
- **File đã sửa:** `frontend/web/src/components/layout/logo.tsx`
- **Kiểm thử lại:** ảnh chụp 360px — logo một dòng, `scrollWidth = 360`; `responsive.spec` 31/31 pass (hồi quy mọi kích thước).
- **Trạng thái:** FIXED

### Lỗi thuộc bộ test (không phải lỗi sản phẩm) — đã sửa test
| Test | Nguyên nhân | Sửa |
|---|---|---|
| `smoke.spec` "demo refuses writes" | Điều hướng trước khi action đăng nhập đặt cookie xong | Chờ URL `/dashboard` |
| `security.spec` IDOR | Đọc danh sách trước khi nội dung stream (PPR) xong | Chờ link đầu tiên hiển thị |
| `owner.spec` chỉ số điện nước | Thông báo lỗi xuất hiện 2 nơi (tóm tắt + trường) | Chọn `role=alert` đầu tiên |
| `admin.spec` từ chối hồ sơ | Thiết kế khóa nút đến khi có lý do (đúng) | Kiểm tra trạng thái disabled/enabled |

## 9. Chưa kiểm thử / cần làm tiếp
1. Toàn bộ luồng ghi trên **Supabase thật** (Blocked) và `supabase test db` (pgTAP) — cần Docker hoặc Supabase project.
2. **STAFF** trên giao diện — thêm danh tính STAFF vào chế độ demo hoặc kiểm trên Supabase.
3. Mobile trên **thiết bị thật** (Hermes `Intl` time zone, camera quét QR, chọn ảnh) — mới kiểm bản build + web export.
4. Webhook SePay với payload thật (định dạng cần xác minh với tài liệu SePay).
5. Hiệu năng (Lighthouse/Web Vitals) và kiểm thử khả năng truy cập tự động (axe) — chưa chạy.

## 10. Cách chạy lại
```powershell
# Web (PowerShell — Git Bash làm hỏng runner của vitest trên máy này)
cd frontend/web; $env:DATA_MODE="demo"; $env:ALLOW_DEMO_IN_PRODUCTION="1"; npm run build; npx next start -p 3100   # cửa sổ 1 (SEC-011: bản production chỉ chạy demo khi bật cờ này)
cd frontend/web; $env:E2E_BASE_URL="http://localhost:3100"; npx playwright test tests/e2e --project=desktop   # cửa sổ 2
npx vitest run                     # tại root (packages) và tại frontend/web
npm run db:validate; npm run brand:check
```
