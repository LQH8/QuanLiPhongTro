# COMPONENT GUIDELINE — Homi

> Phiên bản 3.0 · 2026-12-12 — khớp hệ thiết kế v3 (teal/mint) đang chạy trong code. Thay bản 1.0 (navy/blue).
> Quy tắc chung: [UI_UX_GUIDELINE.md](UI_UX_GUIDELINE.md), [BRAND_GUIDELINE.md](BRAND_GUIDELINE.md). Web: `frontend/web/src/components/{ui,motion,layout,charts,brand}`;
> Mobile: `frontend/mobile/src/components` (+ `components/motion`).
> Trạng thái bắt buộc cho mọi thành phần tương tác: default · hover (nâng 1–3 px) · focus-visible (ring 2 px) · pressed (scale 0.96) · disabled · loading (giữ kích thước).

## Button — biến thể thật trong `ui/button.tsx`

| Variant | Màu | Khi dùng |
|---|---|---|
| `primary` (mặc định) | nền tealDeep (`secondary`), bóng teal | **1 hành động chính / màn hình** |
| `coral` | nền coral-strong | hành động nổi bật thứ hai: "Báo hỏng ngay", "Chụp đồng hồ", nhắc nợ |
| `hero` | nền trắng, chữ teal | nút đặt trên thẻ hero |
| `secondary` | thẻ trắng có viền | hành động phụ |
| `soft` | nền teal nhạt | hành động phụ có màu (trong thẻ trống, gợi ý) |
| `outline` / `ghost` / `link` | trung tính | thao tác trong bảng, điều hướng nội tuyến |
| `success` | nền emerald-strong | xác nhận một việc đã đúng (hiếm) |
| `destructive` | nền ruby | hủy, đảo, khóa — **luôn** qua `ConfirmDialog` |
| `navy` | nền deep pine (`primary`) | giữ để tương thích; không dùng cho màn mới |

Size: `sm` 36 · `md` 44 (40 trên desktop) · `lg` 48 · `xl` 56 · `icon`. `loading` biến nhãn thành spinner, `success` hiện dấu ✓ — chiều rộng không đổi.
Mobile: `button.tsx` có `primary`, `secondary`, `outline`, `ghost`, `danger`, `coral`, `hero`, kèm `haptic`.

## Danh mục

| Thành phần | Web | Mobile | Quy tắc dùng | A11y |
|---|---|---|---|---|
| **Thẻ hero** | `ui/hero-card.tsx` (`HeroCard`, `HeroChip` tone default/danger/warning) | `hero-card.tsx` | khoảnh khắc tiền bạc chính của màn hình; **một** thẻ/màn hình; gradient teal + hoa văn mái nhà | tiêu đề là heading |
| **Card** | `ui/card.tsx` | `card.tsx` (`Plate`) | một lớp, không lồng card | tiêu đề là heading |
| **Badge / StatusBadge** | `ui/badge.tsx` (+ `motion/animated-status-badge.tsx`) | `status-badge.tsx` | tone từ `packages/shared/src/status.ts`; luôn chữ + màu + icon; hóa đơn dùng `displayInvoiceStatus()` | badge mobile có `accessibilityLabel` |
| **Ô icon** | `ui/icon-tile.tsx` | `icon-tile.tsx` | nền `*-soft` + icon `*-strong`; màu theo nghĩa (điện coral, nước sky…) | icon `aria-hidden` |
| **Input / Select / Textarea** | `ui/input.tsx` + `ui/form-field.tsx` | `text-field.tsx` | luôn có label + hint + lỗi tiếng Việt từ Zod | `htmlFor`, `aria-invalid`, lỗi `role="alert"` |
| **Segmented** | `ui/segmented.tsx` (viên trượt) | — | chuyển góc nhìn: Sơ đồ/Lưới/Bảng, Điện/Nước; icon từ server truyền dạng element | `role="group"` + `aria-label` |
| **Tabs** | `ui/tabs.tsx` | — | chuyển nhóm nội dung | Radix: phím mũi tên |
| **Data table** | `ui/table.tsx` (`DataTable`) | `list-item.tsx` | desktop: bảng; < 768 px: thẻ 2 dòng (định danh + trạng thái / bối cảnh + số tiền) | `caption` ẩn, `th scope` |
| **Pagination** | `ui/pagination.tsx` | "Tải thêm"/cuộn | "Trang x/y · n bản ghi" | nút có nhãn |
| **Dialog / Confirm** | `ui/dialog.tsx`, `ui/confirm-dialog.tsx`, `forms/form-dialog.tsx` | màn hình riêng | Esc đóng, luôn có "Hủy"; ConfirmDialog có ô lý do khi cần | focus trap, trả focus |
| **Dropdown** | `ui/dropdown-menu.tsx` | action sheet | menu tài khoản, hành động phụ | Radix: phím |
| **Toast** | `ui/toaster.tsx` (Sonner) | thông báo inline / `push-banner.tsx` | kết quả `ActionResult`; không chứa thông tin cần giữ lâu | `aria-live` |
| **Copy value** | `ui/copy-value.tsx` | trong `pay/[id]` | số tài khoản, nội dung chuyển khoản | thông báo "Đã chép" |
| **Biên lai hóa đơn** | `ui/receipt.tsx`, `shared/invoice-detail.tsx` | `receipt.tsx` | mép răng cưa, đường đục lỗ trước phần tổng; QR trên nền trắng (`bg-qr-paper`) | bảng khoản có tiêu đề |
| **Huy hiệu xác minh** | `ui/seal.tsx` (`VerifiedBadge`) | `seal.tsx` | **chỉ** cho sự thật hệ thống xác nhận (SePay khớp mã, admin đã duyệt); không cho tiền mặt | nhãn đầy đủ |
| **KPI / số liệu** | `ui/stat-card.tsx` | `kpi-tile.tsx` | ít, có ý nghĩa nghiệp vụ; không hàng 4 thẻ giống nhau | — |
| **Empty / Error / Forbidden** | `ui/states.tsx` (+ `ui/illustrations.tsx`) | `states.tsx` | nói điều gì thiếu + hành động tiếp theo; lỗi có "Thử lại" | — |
| **Skeleton** | `ui/skeleton.tsx` (`Skeleton`, `PageSkeleton`) | `query-view.tsx` | giữ bố cục thật, shimmer (tắt khi giảm chuyển động) | `aria-busy` |
| **Điều hướng** | `layout/app-shell.tsx`, `layout/nav.ts` | tab dưới `src/app/(tabs)` | theo vai trò bằng `can()` — **chỉ là UX**, server vẫn kiểm tra | `aria-current` |
| **Biểu đồ** | `charts/charts.tsx` (Recharts) | — | ≤ 2 biểu đồ trên tổng quan; chart-1 teal, điện coral, nước sky; có tóm tắt bằng chữ | — |
| **Page header** | `ui/page-header.tsx` | `section-header.tsx` | một `h1`/trang | — |
| **Tiền** | `formatVND()` | `money-text.tsx` | luôn qua formatter, `tabular-nums` | — |
| **Logo** | `brand/logo-mark.tsx` | `motion/logo-mark.tsx` | biến thể static · draw · loader · success | nhãn khi đứng một mình |
| **Chuyển động** | `components/motion/*` (`AnimatedNumber`, `Stagger`, `PillIndicator`, `ProgressFill`, `Confetti`/`SuccessTick`) | `components/motion/*` (confetti, scan-beam, shine, thinking-dots) | token `motion-tokens.ts`; tôn trọng "Giảm hiệu ứng chuyển động" | trạng thái không chỉ bằng chuyển động |
| **Banner demo** | `DemoBanner` trong `layout/app-shell.tsx` | `demo-banner.tsx` | luôn hiện khi `DATA_MODE=demo`; web có bộ "Xem thử" trạng thái | `role="status"` |

## Còn thiếu (tạo khi có màn hình đầu tiên cần)
`ui/radio-group.tsx`, `ui/sheet.tsx` (bảng trượt "Thêm" đang nằm trong `app-shell.tsx`), `ui/alert.tsx` chung.
