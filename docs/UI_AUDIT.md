# UI AUDIT — SmartHost AI (Website)

> Lượt 1 · 2026-12-08 · Công cụ: skill `impeccable` (audit) + detector chạy trên **trang đã render** qua Chrome DevTools (đăng nhập
> demo từng vai trò), Playwright chụp 1280/768/390 px, review trực quan. Phạm vi: 19 trang đại diện (công khai, chủ nhà,
> người thuê, admin) + 6 trang ở 390 px. Mobile app (Expo) chưa audit lượt này.
> Skill `playwright-cli` **không có** trong môi trường → dùng Playwright qua `playwright-core` (đã cài).

## Audit Health Score

| # | Dimension | Score | Key Finding |
|---|-----------|-------|-------------|
| 1 | Accessibility | 3 | Chữ phụ `#64748B` trên nền `#F5F7FA`/`#F1F5F9` chỉ đạt 4.4:1 / 4.3:1 (cần 4.5:1) — lặp lại khắp trang |
| 2 | Performance | 3 | Không thấy layout thrash/animation đắt; chưa đo Web Vitals (để `optimize` sau load test) |
| 3 | Theming | 3 | Token tập trung, `brand:check` sạch, có dark mode; thiếu token "chữ phụ trên nền xám" |
| 4 | Responsive Design | 3 | Không tràn ngang ở mọi trang; thẻ bảng trên mobile dài và **thiếu tên người thuê** |
| 5 | Implementation Integrity | 3 | Hệ thống nhất quán; landing còn vài mẫu "template" (icon tile trên tiêu đề, card lồng card) |
| **Total** | | **15/20** | **Good** |

## Implementation Integrity Verdict
**Đạt.** Giao diện có hệ thống riêng của sản phẩm: navy làm nhận diện, blue chỉ cho hành động, trạng thái luôn có nhãn chữ, tiền tệ
`tabular-nums`, dữ liệu mẫu có banner. Detector: 0 phát hiện về màu ngoài hệ thống; các mẫu "slop" chỉ tập trung ở **landing**
(3× icon-tile-stack, 2× nested-cards). Dashboard/portal/admin chỉ có phát hiện contrast.

## Executive Summary
- Điểm: **15/20 (Good)** · Lỗi: **P0: 0 · P1: 4 · P2: 4 · P3: 2**
- Quan trọng nhất: (1) thẻ hóa đơn mobile thiếu người thuê; (2) chữ phụ dưới chuẩn AA trên nền xám; (3) chú thích biểu đồ 3.1:1;
  (4) admin duyệt hồ sơ mà không xem được giấy tờ.
- Hướng tiếp: sửa ở tầng design system (token + Table mobile + Chart legend) trước → mọi trang hưởng lợi; rồi tổng quan chủ nhà
  (mobile), danh sách hóa đơn, xác minh hồ sơ, landing.

## Detailed Findings by Severity

### P1
- **[P1] Thẻ hóa đơn trên mobile không có tên người thuê** — `app/dashboard/invoices/page.tsx` (cột `tenant` ẩn trên mobile) +
  `components/ui/table.tsx` (fallback dạng thẻ). *Responsive/Integrity.* Chủ nhà dùng điện thoại là chính nhưng không biết ai
  đang nợ. → `$impeccable adapt`.
- **[P1] Chữ phụ dưới chuẩn tương phản trên nền xám** — `#64748B` trên `#F5F7FA` = 4.4:1, trên `#F1F5F9` = 4.3:1 (45 vị trí:
  mô tả trang, nhãn KPI, ô lọc, hint form). Trên nền trắng đạt 4.76:1. *WCAG 1.4.3.* → giữ nguyên màu thương hiệu, thêm token
  `muted-foreground-on-subtle` = `palette.gray.600 #475569` (7.5:1) chỉ dùng trên nền xám. → `$impeccable colorize` (token).
- **[P1] Chú thích biểu đồ 3.1:1** — Recharts legend lấy màu series (`#7C95B3`) cho chữ; `components/charts/charts.tsx`.
  *WCAG 1.4.3.* → chữ legend dùng `muted-foreground`, ô màu giữ màu series. → `$impeccable polish`.
- **[P1] Duyệt xác minh chủ nhà mà không xem giấy tờ** — `app/admin/verifications/page.tsx`: nút "Duyệt" đứng cạnh hồ sơ nhưng
  không có cách mở tài liệu (signed URL). *Integrity/quy trình.* → thêm ngăn xem tài liệu (signed URL ngắn hạn, cần Supabase
  Storage) và chỉ bật "Duyệt" sau khi đã mở. → `$impeccable harden`.

### P2
- **[P2] "Cần chú ý" nằm cuối trang tổng quan trên mobile** — `app/dashboard/page.tsx`: hóa đơn quá hạn / hợp đồng sắp hết /
  sửa chữa mở bị đẩy dưới 2 biểu đồ cao. Mode *Operate*: việc cần làm phải lên trước. → `$impeccable layout`.
- **[P2] Thẻ danh sách mobile dài, lặp nhãn** — fallback thẻ lặp "Kỳ/Phòng/Tổng tiền/Còn nợ/Trạng thái" cho mỗi dòng (20 hóa đơn
  ≈ 4.400 px). → mẫu 2 dòng: *số HĐ + trạng thái* / *phòng · người thuê* + *còn nợ* nổi bật. → `$impeccable adapt`.
- **[P2] Mã hóa đơn và kỳ bị ngắt dòng trong bảng desktop** — "HD2612-↵0004", "Tháng↵12/2026". → `whitespace-nowrap` cho cột mã/kỳ/tiền.
- **[P2] KPI 3 thẻ xếp dọc toàn chiều rộng trên mobile** (trang hóa đơn) — đẩy danh sách xuống ~600 px. → hàng gọn 3 cột/cuộn ngang.

### P3
- **[P3] Landing: icon tile 44 px đặt trên tiêu đề ở 3 thẻ tính năng** — `components/marketing/sections.tsx` (mẫu "AI template").
  → icon cùng hàng với tiêu đề hoặc bỏ. → `$impeccable distill`.
- **[P3] Landing: chữ 10 px trong hình minh họa sản phẩm** ("Đang thuê", "Còn trống"…) + card lồng card. → tối thiểu 11–12 px, làm phẳng.

### Bỏ qua có chủ đích / dương tính giả
- `overused-font` (Inter, 25 trang): **font do brand guideline chỉ định** → giữ (brief thắng).
- Tương phản `#FFFFFF` trên `#D17408` (11 trang): là **Next.js dev-tools indicator**, chỉ có ở `next dev` → không phải lỗi sản phẩm.

## Patterns & Systemic Issues
- Một màu chữ phụ dùng cho mọi nền → thiếu token chữ phụ cho nền xám (gốc của 45 phát hiện).
- Fallback mobile của `DataTable` là danh sách nhãn–giá trị chung cho mọi bảng → mọi danh sách dài trên mobile đều kém quét nhanh.

## Positive Findings
- 0 tràn ngang ở 1280/768/390 px trên cả 25 lần quét; drawer điều hướng mobile hoạt động (QA trước).
- Màu chỉ đến từ token (brand:check 0 vi phạm); trạng thái luôn có nhãn chữ; số tiền căn phải, `tabular-nums`.
- Banner dữ liệu mẫu luôn hiển thị; không có nút giả (ghi ở demo trả thông báo trung thực).
- Admin/portal sạch phát hiện "slop".

## Danh sách trang & module (đánh giá theo yêu cầu UI/UX mới)

| Khu vực | Trang | Hiện trạng | Việc cần làm |
|---|---|---|---|
| Public | Landing | Có | P3 landing (icon tile, preview) |
| Public | Đăng nhập / đăng ký | Có | Giữ; chỉnh contrast hint |
| Public | **Tìm kiếm phòng, bộ lọc, kết quả, bản đồ, chi tiết phòng công khai, trang chủ nhà** | **Chưa có** | Module mới **"Tin đăng / Marketplace"** — cần bảng `listings`, RLS đọc công khai, kiểm duyệt, nhà cung cấp bản đồ → **cần quyết định phạm vi** |
| Owner | Tổng quan | Có | P2 thứ tự mobile, P1 legend |
| Owner | Tòa nhà, Phòng, Người thuê, Hợp đồng, Điện nước, Hóa đơn, Nhân viên, Báo cáo, AI | Có | P1/P2 bảng mobile, nowrap |
| Owner | **Công nợ** | Gián tiếp (cột "Còn nợ") | Trang tổng hợp công nợ theo người thuê/phòng |
| Owner | **Quản lý tin đăng** | **Chưa có** | Thuộc module Marketplace |
| Tenant | Phòng, Hợp đồng, Hóa đơn, Thanh toán, Lịch sử, Sửa chữa, Thông báo | Có | Đồng bộ mẫu danh sách mobile |
| Admin | Tổng quan, Tài khoản, Xác minh, Gói, Giao dịch, Nhật ký | Có | P1 xem tài liệu xác minh |
| Admin | **Kiểm duyệt tin đăng, Xử lý báo cáo** | **Chưa có** | Thuộc module Marketplace |

## Recommended Actions
1. **[P1] `$impeccable colorize`** — thêm token chữ phụ cho nền xám (giữ nguyên màu brand), áp dụng toàn cục.
2. **[P1] `$impeccable adapt`** — `DataTable` mobile dạng 2 dòng có người thuê/khoản nợ; KPI hàng gọn.
3. **[P1] `$impeccable polish`** — legend biểu đồ đúng contrast.
4. **[P1] `$impeccable harden`** — xem tài liệu trước khi duyệt xác minh (khi có Supabase Storage).
5. **[P2] `$impeccable layout`** — tổng quan chủ nhà mobile: "Cần chú ý" lên đầu; nowrap cột mã/kỳ/tiền.
6. **[P3] `$impeccable distill`** — landing: bỏ icon tile, làm phẳng preview, chữ ≥ 11 px.
7. **`$impeccable polish`** — lượt cuối sau khi sửa.

Sau khi sửa: chạy lại `$impeccable audit` để đo lại điểm.

---

## Lượt 2 — sau khi sửa (2026-12-08)

Cùng phương pháp (25 lần quét trang render, 19 trang × desktop + 6 trang × 390 px).

| | Lượt 1 | Lượt 2 |
|---|---|---|
| Tổng phát hiện detector | 102 | 38 |
| Bỏ qua có chủ đích (Inter do brand chỉ định) + dương tính giả (Next dev indicator) | 36 | 36 |
| **Phát hiện thật** | **66** | **2 → 0** (footer landing sửa ở lượt quét cuối, quét lại URL: chỉ còn `overused-font`) |
| Tràn ngang (px, lớn nhất) | 0 | 0 |
| Unit test web / E2E QA (desktop) | — | 89/89 · 59/59 pass |

| Mục | Trạng thái | Cách sửa | File |
|---|---|---|---|
| P1 Thẻ hóa đơn mobile thiếu người thuê | **Verified** (ảnh 390 px) | `DataTable` thêm vai trò cột mobile (`title/badge/subtitle/value`) → thẻ 2 dòng | `components/ui/table.tsx`, `app/dashboard/invoices/page.tsx` |
| P1 Chữ phụ trên nền xám < 4.5:1 | **Verified** (detector) | token mới `muted-foreground-subtle` = `palette.gray.600` (giữ nguyên `#64748B` của brand) cho chữ phụ trên nền xám: page header, link quay lại, badge neutral, form hint, auth, landing | `design-tokens.ts`, `brand.css`, `globals.css`, `brand.test.ts` + component |
| P1 Legend biểu đồ 3.1:1 | **Verified** | chữ legend dùng `muted-foreground`, ô màu giữ màu series | `components/charts/charts.tsx` |
| P1 Duyệt xác minh không xem giấy tờ | **Open — BLOCKED** | cần Supabase Storage (signed URL) | `app/admin/verifications/page.tsx` |
| P2 "Cần chú ý" cuối trang mobile | **Verified** | 1 lưới, "Cần chú ý" đứng đầu DOM; desktop giữ bố cục bằng `lg:order-*` | `app/dashboard/page.tsx` |
| P2 Thẻ mobile lặp nhãn (≈4.400 px) | **Verified** — trang ngắn ~40 % | như P1 | `components/ui/table.tsx` |
| P2 Mã HĐ/kỳ ngắt dòng | **Verified** | cột `nowrap` | `app/dashboard/invoices/page.tsx` |
| P2 3 KPI xếp dọc trên mobile | **Verified** | 1 thẻ tóm tắt gọn < 640 px | `app/dashboard/invoices/page.tsx` |
| P3 Landing icon tile, card lồng card, chữ 10 px | **Verified** | icon cùng dòng tiêu đề, preview phẳng, chữ ≥ 12 px | `components/marketing/sections.tsx` |
| Craft floor: eyebrow trên tiêu đề (bị cấm) | **Verified** | `PageHeader.eyebrow` hiển thị thành dòng meta dưới tiêu đề; xóa 6 eyebrow landing/bảng giá | `components/ui/page-header.tsx`, `sections.tsx`, `(marketing)/page.tsx` |
| Bề mặt trình duyệt | **Implemented** | `::selection`, `caret-color`, `accent-color` theo brand; `text-wrap: balance/pretty` toàn cục | `app/globals.css` |

**Chưa làm lượt này:** các bảng khác (thanh toán, người thuê, hợp đồng…) chưa khai báo vai trò cột mobile (vẫn dùng dạng cũ);
Mobile app (Expo) chưa audit; module Marketplace (tìm phòng, bản đồ, tin đăng, kiểm duyệt, báo cáo) chưa tồn tại.
