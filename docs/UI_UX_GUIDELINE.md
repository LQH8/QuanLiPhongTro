# UI/UX GUIDELINE — Homi

> Phiên bản 3.1 · 2026-12-16 — thêm nền **Lofi Chill v3** (canvas toàn màn hình, kính mờ, thẻ 92 %) và nút tactile.
> Bản 3.0 (2026-12-12) khớp hệ thiết kế v3 (teal/mint); thay bản 1.0 (navy/blue, "trang tạp chí").
> Nguồn sự thật: màu & bo góc `packages/config/src/design-tokens.ts`, chuyển động `packages/config/src/motion-tokens.ts`,
> quy tắc thương hiệu [BRAND_GUIDELINE.md](BRAND_GUIDELINE.md) (v3), danh mục component [COMPONENT_GUIDELINE.md](COMPONENT_GUIDELINE.md).
> Khi tài liệu này và BRAND_GUIDELINE khác nhau, BRAND_GUIDELINE thắng.

## 1. Định hướng
App quản lý quen thuộc với người Việt: **ấm, rõ, chữ to, nút to**, ít bước. Mỗi màn hình có **một** điểm nhấn (thường là thẻ hero teal),
ưu tiên "việc cần làm hôm nay" hơn biểu đồ trang trí. Tiền bạc phải chính xác và có nguồn gốc; dữ liệu mẫu luôn có nhãn "Dữ liệu mẫu".
**Không:** gradient tím–neon, quầng phát sáng, hàng 4 thẻ KPI giống hệt nhau, chữ in hoa giãn cách, font mono, chữ giữ chỗ.

## 2. Màu sắc
Giá trị chi tiết, dark mode và tỷ lệ dùng: [BRAND_GUIDELINE.md](BRAND_GUIDELINE.md) §2–§3. Component **chỉ** dùng class/token ngữ nghĩa
(`bg-secondary`, `text-coral-strong`, `bg-hero`…); không hex, không class palette thô — `npm run brand:check` chặn tự động.

| Vai trò | Màu | Dùng cho |
|---|---|---|
| Thương hiệu (`brand`) | teal `#0D9488` | thẻ hero, thanh tiến độ, mục đang chọn, chuỗi biểu đồ chính, logo |
| Hành động (`secondary`/`accent`) | tealDeep `#0F766E` | nút chính, link, focus ring (chữ trắng trên teal `#0D9488` chỉ 3,7:1 nên nút dùng tealDeep) |
| Nhấn trên nền tối | mint `#2DD4BF` | viên trượt sidebar, tia quét |
| Chữ nhận diện (`primary`) | deep pine `#0E2A28` | sidebar, tiêu đề, nét logo |
| Cửa sổ logo | amber ấm `#FBBF24` | ô cửa sổ chữ H — dùng rất ít |
| Thành công | emerald | đã thanh toán, phòng đang thuê, tăng trưởng |
| Cảnh báo | amber | tiền cọc, đang chờ, thanh toán một phần |
| Nguy hiểm | ruby | quá hạn, khẩn cấp, hủy, đảo giao dịch |
| Thông tin | sky | nước, giao dịch SePay đã xác minh |
| Nhấn thứ hai | coral | điện, sắp hết hạn, nút "Báo hỏng ngay" |

Mỗi màu nghiệp vụ có bộ `*-soft` (nền nhạt) + `*-strong` (chữ trên nền nhạt, đạt AA 4.5:1).
**Điện luôn coral, nước luôn sky** — trên mọi màn hình web và app.

### Trạng thái = chữ + màu + icon
Nhãn và tone lấy từ một nguồn duy nhất `packages/shared/src/status.ts` (`ROOM_STATUS`, `INVOICE_STATUS`, `CONTRACT_STATUS`,
`MAINTENANCE_STATUS`…); hiển thị qua `StatusBadge` (web `components/ui/badge.tsx`, mobile `components/status-badge.tsx`).
Không định nghĩa lại nhãn ở từng màn hình, không bao giờ chỉ dùng màu.

| Tone | Nền / chữ | Icon |
|---|---|---|
| neutral | `surface-muted` / `muted-foreground-subtle` | vòng nét đứt |
| info | sky soft / strong | chữ i |
| success | emerald soft / strong | dấu ✓ trong vòng |
| warning | amber soft / strong | đồng hồ |
| danger | ruby soft / strong | dấu ! trong vòng |

**Trạng thái phòng (một bộ duy nhất `ROOM_STATUS` → `components/owner/room-kind.ts`):** Trống = xám, ô nét đứt · Đang thuê = emerald ·
Đã cọc = **sky** (tách hẳn coral "Còn nợ" khi chiếu máy chiếu — v3.2) · Bảo trì = **ruby** + icon cờ lê, viền đậm · Còn nợ (chỉ trên sơ đồ) = coral + icon tiền · Trống = xám, viền nét đứt (tối: viền đậm hơn).

**Hóa đơn quá hạn:** trạng thái hiển thị lấy từ `displayInvoiceStatus()` (`packages/shared/src/invoice-display.ts`) — hóa đơn chưa trả đủ
đã qua hạn (ngày Việt Nam) hiện **"Quá hạn"** ngay, kể cả khi job đêm `mark_overdue_invoices()` chưa chạy. Không đọc thẳng `invoice.status` để vẽ badge.

### Nền & bề mặt — Lofi Chill v3
Nền là **một lớp duy nhất** `<AppCanvas />` gắn ở `app/layout.tsx`: `position: fixed; inset: 0; z-index: -1; pointer-events: none` —
đứng yên khi cuộn, lộ ra sau sidebar, topbar, hai bên lề và khe giữa các thẻ. **Không** đặt nền đặc (`bg-white`, `bg-background`…) cho
wrapper ngoài hay `main`; `body` trong suốt, `html` mang màu nền phẳng. Token: `surfaces` trong `design-tokens.ts` ↔ `brand.css`.

| Lớp | Sáng — "Nắng sớm qua rèm cửa" | Tối — "Đêm mưa bàn học" |
|---|---|---|
| Nền | kem `#F4EFE6` → xô thơm `#EEF3F0` | than ngọc ấm `#101A1D` (không `#000`) |
| Vùng sáng | trà bạc hà `#CCFBF1` 38 % trái trên · mật ong `#FDE68A` 24 % phải trên · đào phấn `#FED7AA` 20 % dưới | trăng teal `#0D9488` 13 % trái trên · đèn bàn hổ phách `#F59E0B` 8 % phải trên |
| Chất liệu | film grain 3 % + nét kiến trúc (mặt bằng, ô cửa, mái) 4 % | như sáng |
| Thời tiết | hạt bụi nắng bay trong vệt nắng | mưa lất phất |
| Kính (sidebar, topbar, tab bar mobile) | `--glass #FFFDF9` 74 %, blur 12 px, viền mảnh | `#142226` 76 % |
| Thẻ (`surface-card`) | `#FFFDF9` 92 %, viền teal 8 %, bóng nhuộm | `#18272B` 90 % |
| VietQR | **luôn** `bg-qr-paper` trắng 100 %, điểm QR đen thuần `brand.qrInk` `#000000`, không vẽ gì đè trong ô QR | như sáng |

- **Nền rực** (landing, auth, onboarding, lời mời, `/r/[token]`): trang render `<VividCanvas />` (marker `data-canvas="vivid"`, CSS bắt bằng
  `html:has(...)`) → vùng sáng 100 %, họa tiết phủ kín, 3 khối nét trôi chậm, dãy nhà phố có ô cửa sổ sáng đèn ấm. Khu làm việc (chủ nhà,
  cổng người thuê, admin) dùng bản dịu: vùng sáng 90 %, họa tiết chỉ ở mép phải trên, một lớp hạt.
- **Hiệu năng:** hạt bụi/mưa và khối trôi chạy **theo bậc** (~10–12 lần/giây, đúng nhịp hoạt hình lofi) chứ không 60 fps — đo trên Chromium
  không GPU: trang tổng quan 28 → 57–60 fps. Blur chỉ đặt trên phần tử cố định kích thước, không trên danh sách cuộn.
- **Giảm chuyển động** (OS hoặc công tắc app): tắt hẳn bụi/mưa, đèn cửa sổ, khối trôi, sheen.

## 3. Typography
- Web: **Plus Jakarta Sans** 700–800 cho tiêu đề và số tiền lớn (`font-display`) + **Be Vietnam Pro** cho nội dung (`next/font/google`, subset `vietnamese`).
- Mobile: **Be Vietnam Pro** (400–800) cho mọi vai trò, khai báo duy nhất ở `frontend/mobile/src/theme/fonts.ts`.
- Thang: H1 28–34 · H2 20–24 · nội dung 15–17 (không nhỏ hơn 15 px cho nội dung chính) · chú thích 12–13. Viết hoa kiểu câu.
- Tiền và cột số: `tabular-nums`, luôn qua `formatVND()`; ngày `formatDate()` (`dd/MM/yyyy`); kỳ `formatPeriod()` (`Tháng 12/2026`).

## 4. Spacing, bo góc, bố cục
- Spacing bước 4 px; khoảng cách nhóm dùng `gap`.
- Bo góc: input/nút 12 · thẻ 16–24 · thẻ hero, hộp thoại 24–32 · `full` cho badge/chip/avatar.
- Nút cao 44–48 px (`xl` 56 cho hành động chính trên điện thoại); vùng chạm ≥ 44×44.
- Web quản lý: sidebar deep pine chia nhóm *Hằng tháng · Nhà & khách · Quản lý* (viên trượt mint ở mục đang chọn); dưới 1024 px chuyển thành
  thanh tab dưới + mục "Thêm". Bảng dài chuyển thành thẻ 2 dòng trên điện thoại.
- Bóng đổ nhuốm teal (`shadow-card`, `shadow-lift`, `shadow-hero`); gradient **chỉ** ở thẻ hero và nền `surface-tint`.

## 5. Component
Danh mục, biến thể và quy tắc dùng: [COMPONENT_GUIDELINE.md](COMPONENT_GUIDELINE.md). Một nút `primary` mỗi màn hình; hành động nổi bật thứ hai dùng `coral`;
nút trên thẻ hero dùng `hero`. Thao tác không hoàn tác được luôn qua `ConfirmDialog`.

## 6. Trạng thái màn hình
Mọi màn hình dữ liệu có đủ: **Đang tải** (skeleton có shimmer, `loading.tsx`/`Suspense`), **Trống** (minh họa + hành động đầu tiên),
**Lỗi** (lý do + "Thử lại"), **Không có quyền**. Ở chế độ demo, banner "Dữ liệu mẫu" có bộ **Xem thử** để bật từng trạng thái.
Thao tác ghi: nút loading giữ nguyên chiều rộng, chặn bấm lặp, toast kết quả (`ActionResult`), làm mới dữ liệu.

## 7. Mobile App (native, không thu nhỏ web)
- Thanh tab dưới: Trang chủ · Hóa đơn · Quét QR · Sửa chữa · Tài khoản.
- Trang chủ: thẻ hero hóa đơn tháng (số tiền, hạn, trạng thái, nút "Thanh toán bằng QR") → 6 lối tắt → Trợ lý Homi (hàng gọn) → điện nước.
- Màn thanh toán: QR lớn trên nền trắng, số tiền còn lại, nội dung chuyển khoản có nút sao chép; "Đã thanh toán" có hiệu ứng mừng + rung nhẹ.
- Safe area, pull-to-refresh, dark mode; không có nút giả — chức năng chưa kết nối phải ẩn hoặc báo rõ "chưa bật".

## 8. Dark mode & chuyển động
- Dark mode: nền than ngọc ấm `#101A1D` (Lofi Chill v3), **không** đen tuyền `#000`; thẻ hero giữ gradient teal; chữ phụ trên nền xám dùng `muted-foreground-subtle`.
- Chuyển động giải thích một thay đổi (mới, đã lưu, đã thanh toán, lỗi); chỉ animate `transform`/`opacity`. Tôn trọng `prefers-reduced-motion` và công tắc
  **"Giảm hiệu ứng chuyển động"** (web: Cài đặt · app: Tài khoản) — khi bật chỉ còn đổi màu/mờ dần. Chi tiết: BRAND_GUIDELINE §10, trang `/design/motion`.

## 9. Accessibility
WCAG 2.2 AA: điều hướng bàn phím, focus ring 2 px, `aria-live` cho trạng thái thanh toán, nhãn cho mọi input/nút icon,
không truyền đạt thông tin chỉ bằng màu hay chỉ bằng chuyển động. Chi tiết: skill `accessibility-engineering`.

## 10. Văn phong tiếng Việt
- Ngắn, rõ, xưng "bạn"; nút là động từ: "Lập hóa đơn", "Thu tiền", "Báo hỏng ngay" (không "OK"/"Submit").
- Lỗi nói rõ chuyện gì và cách sửa: "Chỉ số mới phải lớn hơn hoặc bằng chỉ số cũ".
- Thuật ngữ: khu nhà trọ, tòa nhà, phòng, người thuê, hợp đồng, hóa đơn, công nợ, tiền cọc.
- Định dạng: tiền `1.500.000 ₫`, ngày `dd/MM/yyyy`, kỳ `Tháng 12/2026`.

## Đọc rõ khi chiếu máy chiếu (v3.2, 2026-12-18)

- Chữ phụ mang thông tin ≥ 13px; dùng `text-muted-foreground-subtle` (đậm hơn: sáng `#445753` ≈ 7,7:1, tối `#A9BDBA`) cho chữ
  phụ cần đọc; `text-muted-foreground` chỉ cho chú thích thật sự phụ.
- Không viết HOA toàn bộ nhãn mục (ví dụ "Các khoản", không "CÁC KHOẢN").
- Biểu đồ tối: mọi chuỗi ≥ 3:1 so với nền thẻ (`--chart-2` tối = `#0D9488`).
- Nút hành động của tiêu đề trang (`PageHeader`) luôn cùng hàng với tiêu đề trên mọi trang.
- Số tỷ lệ thu luôn ghi rõ phạm vi: "tháng 12/2026" hay "tất cả hóa đơn".
