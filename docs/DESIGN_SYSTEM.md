# DESIGN SYSTEM — SmartHost AI

> **Cập nhật 2026-12-08 — UI v3 "quen như app Việt":** hệ thiết kế hiện hành ở [DESIGN.md](../DESIGN.md) và [design/UI_V3_BRIEF.md](design/UI_V3_BRIEF.md). Các mục dưới đây mô tả phong cách cũ ("trang tạp chí": nhãn mono in hoa, con dấu tròn, dấu góc, góc vuông); khi mâu thuẫn, DESIGN.md thắng.

> Phiên bản 1.0 · 2026-12-08. Màu & nhận diện: [BRAND_GUIDELINE.md](BRAND_GUIDELINE.md) (nguồn duy nhất về giá trị màu).
> Thành phần: [COMPONENT_GUIDELINE.md](COMPONENT_GUIDELINE.md). Hiện trạng chất lượng: [UI_AUDIT.md](UI_AUDIT.md).

## 1. Kiến trúc token (3 lớp, một nguồn)

```
packages/config/src/design-tokens.ts          ← NGUỒN DUY NHẤT (TypeScript)
  brand        11 màu thương hiệu đã duyệt (không tự ý đổi)
  palette      thang màu nguyên thủy (navy/royal/gray/green/amber/red) — chỉ để sinh nền nhạt/hover/active
  semanticColors.light / .dark   vai trò: background, surface, text, textMuted, primary, secondary, success…, *Soft, *Strong
  spacing · radius (0–2) · typography (Be Vietnam Pro + JetBrains Mono, thang cỡ, line-height, tabular-nums)
        │
        ├─ Web:    frontend/web/src/app/brand.css   (CSS variables, sao chép đúng giá trị — kiểm bằng brand.test.ts)
        │          frontend/web/src/app/globals.css (@theme: map biến → class Tailwind bg-primary, text-muted-foreground…;
        │                                        `--color-*: initial` tắt bảng màu mặc định của Tailwind)
        │          components dùng class token, không dùng hex
        └─ Mobile: frontend/mobile/src/theme/*      (theme RN dựng từ semanticColors; fonts.ts là nơi duy nhất biết tên font)
```

Kiểm soát tự động: `npm run brand:check` (cấm hex/rgb/class màu Tailwind thô ngoài file token) · `frontend/web/src/app/brand.test.ts`
(brand.css phải khớp design-tokens.ts) · `docs/UI_AUDIT.md` (detector impeccable trên trang render).

Đổi màu: sửa `design-tokens.ts` → sửa `brand.css` cho khớp → chạy test. Thêm token mới phải lấy từ thang `palette` sẵn có.

## 2. Màu theo vai trò (tóm tắt — giá trị ở BRAND_GUIDELINE)
| Vai trò | Dùng cho | Không dùng cho |
|---|---|---|
| `primary` (navy) | sidebar, logo, tiêu đề, chuỗi dữ liệu chính của biểu đồ | nút hành động |
| `secondary`/`accent` (blue) | nút chính, link, focus ring, mục đang chọn | trang trí, nền lớn |
| `background` / `surface` / `surface-muted` | nền trang / thẻ, bảng, modal / vùng phụ, thanh lọc | — |
| `foreground` / `muted-foreground` | chữ chính / chữ phụ **trên nền trắng** | chữ phụ trên nền xám (dùng `muted-foreground-subtle`) |
| `success / warning / danger / info` + `*-soft` + `*-strong` | trạng thái nghiệp vụ: nền nhạt `*-soft` + chữ `*-strong` (đạt AA) | màu trang trí |

**Quy tắc tương phản:** chữ thường ≥ 4.5:1, chữ lớn/biểu tượng ≥ 3:1. Chữ phụ trên nền `background`/`surface-muted` dùng
`muted-foreground-subtle` (`palette.gray.600`, 7.5:1) — xem UI_AUDIT P1.

## 3. Typography
Be Vietnam Pro (tiêu đề 400 / -0.02em, nội dung 16 px) + JetBrains Mono cho nhãn in hoa 12 px +0.12em (subset vietnamese) · thang 12/14/16/18/20/24/32/44/64 px · tối đa 2 weight trong một khối (400 + 600; 700 cho tiêu đề trang/KPI)
· số tiền `tabular-nums`, căn phải trong bảng · `text-wrap: balance` cho tiêu đề, `pretty` cho đoạn văn · chữ chức năng ≥ 12 px
(không dùng < 11 px cho nhãn/trạng thái).

## 4. Spacing, layout, bo góc, độ nổi
- Thang 4 px: 4·8·12·16·20·24·32·40·48·64. Padding thẻ 16 (mobile) / 20–24 (desktop); khoảng cách section 24–32.
- Layout dashboard: sidebar 256 px cố định ≥ 1024 px; < 1024 px dùng drawer "Mở menu". Nội dung `max-w-7xl`, gutter 16/24/32.
- Lưới: KPI tối đa 4 cột desktop, 2 cột tablet, 2 cột gọn trên mobile; danh sách = bảng desktop / thẻ 2 dòng mobile.
- Bo góc: 0 (button) · 2 (input, plate, modal) · full chỉ cho con dấu, avatar, chấm trạng thái. Plate = khối trắng viền 1 px; plate cấp cao nhất có dấu chữ thập (+) ở 4 góc. Hướng thiết kế đầy đủ: `frontend/web/.impeccable/surfaces/src-app-dashboard-page-tsx.md`.
- Độ nổi: viền `border` là mặc định; bóng nhẹ chỉ cho lớp nổi (dropdown, dialog, drawer). **Không** card lồng card.

## 5. Breakpoints & responsive
| Tên | Min width | Ghi chú |
|---|---|---|
| base | 0 | thiết kế mobile trước (360–430 px) |
| `sm` | 640 | 2 cột form |
| `md` | 768 | tablet: KPI 2 cột |
| `lg` | 1024 | sidebar cố định, bảng đầy đủ |
| `xl` | 1280 | 4 KPI/hàng |
Kiểm thử bắt buộc: 1440 · 1366 · 768 · 390 · 360 (`frontend/web/tests/e2e/qa/responsive.spec.ts`). Vùng chạm ≥ 44 px trên mobile.

## 6. Trạng thái & phản hồi
Mọi component tương tác: default · hover · focus-visible (ring blue 2 px, offset 2) · active · disabled (50 %, không con trỏ) · loading
(giữ kích thước, khóa thao tác lặp). Mọi màn hình dữ liệu có: skeleton khi tải, empty state có hành động tiếp theo, error state có
"Thử lại". Thông báo: toast cho kết quả thao tác; banner (`Alert`) cho trạng thái trang (demo, chưa cấu hình).

## 7. Chuyển động
Chỉ transition ≤ 200 ms cho hover/mở menu/drawer; không animation trang trí; `prefers-reduced-motion` → bỏ chuyển động nhưng giữ thay đổi trạng thái.

## 8. Biểu đồ
Tối đa 2 biểu đồ trên trang tổng quan; tối đa 2 chuỗi màu (navy + navy nhạt); lưới màu `border`; trục/chú thích chữ `muted-foreground`
(không dùng màu series cho chữ); luôn có tiêu đề + mô tả; số liệu tóm tắt có ở dạng chữ bên cạnh (không chỉ trong biểu đồ).

## 9. Web ↔ Mobile
Cùng token, cùng font, cùng nhãn/tone trạng thái (`packages/shared/src/status.ts`), cùng định dạng tiền/ngày (`formatVND`, `formatDate`).
Mobile không thu nhỏ web: bottom tabs, danh sách thẻ, nút hành động chính cố định cuối màn hình khi cần.
