# COMPONENT GUIDELINE — SmartHost AI

> **Cập nhật 2026-12-08 — UI v3 "quen như app Việt":** hệ thiết kế hiện hành ở [DESIGN.md](../DESIGN.md) và [design/UI_V3_BRIEF.md](design/UI_V3_BRIEF.md). Các mục dưới đây mô tả phong cách cũ ("trang tạp chí": nhãn mono in hoa, con dấu tròn, dấu góc, góc vuông); khi mâu thuẫn, DESIGN.md thắng.

> Phiên bản 1.0 · 2026-12-08. Token & quy tắc chung: [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md). Web: `frontend/web/src/components/ui/*`,
> `components/layout/*`, `components/charts/*`. Mobile: `frontend/mobile/src/components/*`.
> Trạng thái bắt buộc cho mọi thành phần tương tác: default · hover · focus-visible · active · disabled · loading (khi có tác vụ).

| Thành phần | Web | Mobile | Biến thể | Quy tắc dùng | A11y |
|---|---|---|---|---|---|
| **Button** | `ui/button.tsx` (`Button`, `buttonVariants`) | `button.tsx` | primary (blue) · secondary (navy) · outline · ghost · destructive · link; size sm/md/lg/icon | **1 nút primary/màn hình**; destructive luôn có xác nhận; nhãn là động từ ("Lập hóa đơn") | `loading` giữ kích thước + `aria-busy`; nút icon cần `aria-label` |
| **Input / Textarea / Select** | `ui/input.tsx` | `text-field.tsx` | default · invalid · disabled | luôn đi kèm `FormField` (label + hint + lỗi) | label gắn `htmlFor`; lỗi `role="alert"`, `aria-invalid`, `aria-describedby` |
| **FormField** | `ui/form-field.tsx` | trong `text-field.tsx` | required · hint · error | lỗi tiếng Việt, nói cách sửa | — |
| **Checkbox** | `ui/input.tsx` (`Checkbox`) | — | — | đồng ý/ bật tắt | label bấm được |
| **Radio** | ⚠️ **chưa có** | ⚠️ chưa có | — | dùng Select khi ≥ 5 lựa chọn; Radio khi 2–4 lựa chọn cần thấy hết | nhóm `role="radiogroup"` |
| **Card** | `ui/card.tsx` | `card.tsx` | — | 1 lớp; **không lồng card** | tiêu đề là heading |
| **Statistic / KPI** | `ui/stat-card.tsx` | `kpi-tile.tsx` | tone neutral/success/warning/danger | ≤ 4–6 KPI/trang; số `tabular-nums`; tone chỉ khi có ý nghĩa nghiệp vụ | — |
| **Badge / StatusBadge** | `ui/badge.tsx` | `status-badge.tsx` | tone từ `packages/shared/src/status.ts` | luôn có chữ, không chỉ màu; nền `*-soft` + chữ `*-strong` | — |
| **Data Table** | `ui/table.tsx` (`DataTable`) | `list-item.tsx` | cột `primary`, `align`, `hideOnMobile` | desktop: bảng; < 768 px: **thẻ 2 dòng** (định danh + trạng thái / bối cảnh + số tiền chính) — không lặp nhãn mọi dòng (UI_AUDIT P2); cột mã/kỳ/tiền `nowrap` | `caption` (ẩn), `th scope` |
| **Pagination** | `ui/pagination.tsx` | (cuộn vô hạn/"Tải thêm") | — | hiện "Trang x/y · n bản ghi" | nút có nhãn |
| **Tabs** | `ui/tabs.tsx` | — | — | chuyển góc nhìn cùng dữ liệu | Radix: phím mũi tên |
| **Dialog / Modal** | `ui/dialog.tsx`, `forms/form-dialog.tsx` | màn hình riêng | sm/md/lg | form ngắn; Esc đóng; nút Hủy luôn có | focus trap, trả focus khi đóng |
| **Drawer / Sheet** | trong `layout/app-shell.tsx` (menu mobile) | — | — | ⚠️ cần tách thành `ui/sheet.tsx` khi dùng lần 2 | như Dialog |
| **Dropdown** | `ui/dropdown-menu.tsx` | Action sheet | — | menu tài khoản, hành động phụ | Radix: phím |
| **Toast** | `ui/toaster.tsx` (Sonner) | (thông báo inline) | success/error | kết quả thao tác; không chứa thông tin cần giữ lâu | `aria-live` |
| **Alert / Banner** | `DemoBanner` (layout), `shared/config-notice.tsx` | `demo-banner.tsx` | ⚠️ chưa có `ui/alert.tsx` chung | trạng thái trang (demo, chưa cấu hình, lỗi tải) | `role="status"`/`alert` |
| **Empty / Error state** | `ui/states.tsx` | `states.tsx` | — | nói điều gì đang thiếu + hành động tiếp theo; lỗi có "Thử lại" | — |
| **Loading skeleton** | `ui/skeleton.tsx` (`Skeleton`, `PageSkeleton`) | `query-view.tsx` | — | giữ bố cục thật, không spinner toàn trang | `aria-busy` |
| **Sidebar / Navigation** | `layout/app-shell.tsx`, `layout/nav.ts` | bottom tabs (`src/app/(tabs)`) | theo vai trò, gating `can()` | mục ẩn theo quyền **chỉ là UX** — server vẫn kiểm tra | `nav aria-label`, mục hiện tại `aria-current` |
| **Chart** | `charts/charts.tsx` (Recharts) | — | Revenue (cột), Occupancy (đường) | ≤ 2 chuỗi; chữ trục/chú thích = `muted-foreground` | có số liệu tóm tắt dạng chữ |
| **Page header** | `ui/page-header.tsx` | `section-header.tsx` | eyebrow · title · description · actions | 1 `h1`/trang | — |
| **Money** | `formatVND()` | `money-text.tsx` | — | luôn qua formatter, `tabular-nums` | — |

## Bổ sung cần làm (từ UI_AUDIT)
1. `ui/table.tsx` — mẫu thẻ 2 dòng cho mobile (+ cấu hình cột nào là "định danh", "trạng thái", "số chính").
2. `ui/alert.tsx`, `ui/radio-group.tsx`, `ui/sheet.tsx` — khi có màn hình đầu tiên cần dùng (không tạo trước khi cần).
3. Token chữ phụ trên nền xám — áp dụng trong `page-header`, `stat-card`, `form-field` hint, thanh lọc.
