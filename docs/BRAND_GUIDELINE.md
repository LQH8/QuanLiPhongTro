# Homi — Brand Guideline

> Bắt buộc cho Website, Mobile App, tài liệu và tài sản marketing.
> Nguồn màu duy nhất trong code: [`packages/config/src/design-tokens.ts`](../packages/config/src/design-tokens.ts);
> nguồn chuyển động: [`packages/config/src/motion-tokens.ts`](../packages/config/src/motion-tokens.ts).
> Phiên bản 3.0 · 2026-12-12 — thiết kế lại toàn bộ: neo màu **Teal + Mint**, bảng màu nghiệp vụ nhiều sắc (coral, amber, sky, emerald, ruby),
> thẻ hero gradient teal có hoa văn kiến trúc, font tiêu đề Plus Jakarta Sans, hệ chuyển động "spring". Thay thế bản 2.0 (navy + blue).
> Tên package nội bộ trong code vẫn là `@smarthost/*` (không hiển thị cho người dùng).

## 1. Định vị thương hiệu

Homi là phần mềm SaaS quản lý nhà trọ cho chủ nhà Việt. Giao diện phải: **tin cậy** (tiền bạc chính xác tuyệt đối, có nguồn gốc),
**ấm áp và tươi** (như một ngôi nhà sáng đèn, không lạnh kiểu phần mềm kế toán), **dễ dùng** cho người lớn tuổi (chữ to, nút to, ít bước),
**minh bạch** (dữ liệu mẫu luôn gắn nhãn "Dữ liệu mẫu").

**Chống "giao diện AI/template":** không gradient tím–neon, không quầng sáng phát sáng, không thẻ trắng–xám phẳng nhàm chán, không hàng 4 thẻ KPI giống hệt nhau,
không chữ giữ chỗ (lorem, "Tính năng 1"), không cắt bớt tính năng để màn hình "trông gọn". Mỗi màn hình có **một** điểm nhấn chính (thường là thẻ hero).

### Logo "H"

Hai nét đứng = **hai bức tường**, chữ V ngược = **mái nhà**, thanh ngang = **ô cửa sổ đang sáng đèn** màu vàng ấm (`brand.window #FBBF24`).
Nguồn: web `frontend/web/src/components/brand/logo-mark.tsx`, favicon `frontend/web/src/app/icon.svg`, mobile `frontend/mobile/src/components/motion/`.

| Biến thể | Khi dùng |
|---|---|
| `static` | Mặc định: thanh điều hướng, tài liệu, khi giảm chuyển động |
| `draw` | Một lần, ≈1,2 s: màn chờ app, trang giới thiệu, trang đăng nhập |
| `loader` | Đang tải: cửa sổ nhấp nháy nhẹ (900 ms) |
| `success` | Sau thanh toán thành công, ghi đủ điện nước: cửa sổ chuyển xanh lá + dấu ✓ |

Tường và mái dùng màu chữ hiện tại (`ink` trên nền sáng, trắng trên nền tối/hero). Khoảng trống quanh logo ≥ ½ chiều cao logo; không xoay, kéo méo, đổ bóng.

## 2. Bảng màu

### Màu thương hiệu

| Token | Hex | Vai trò |
|---|---|---|
| `brand.teal` | `#0D9488` | Màu neo của Homi: thẻ hero (điểm đầu gradient), thanh tiến độ, mục đang chọn, biểu đồ chuỗi chính |
| `brand.tealDeep` | `#0F766E` | Nền nút chính (`secondary`) và chữ thương hiệu trên nền nhạt — đạt AA với chữ trắng |
| `brand.mint` | `#2DD4BF` | Viên trượt sidebar, điểm nhấn trên nền tối, tia quét |
| `brand.ink` | `#0E2A28` | Sidebar xanh rêu đậm, tiêu đề, logo, chân trang |
| `brand.window` | `#FBBF24` | Cửa sổ logo, nhãn "Nhiều chủ trọ chọn" — dùng rất ít |
| `brand.background` | `#F4F8F7` | Nền trang (xám ánh teal, không xám lạnh) |
| `brand.surface` | `#FFFFFF` | Thẻ, bảng, hộp thoại |
| `brand.textPrimary` / `textSecondary` | `#10201E` / `#5B6F6B` | Chữ chính / chữ phụ |
| `brand.border` | `#DCE7E4` | Viền, đường phân cách |

### Màu nghiệp vụ — mỗi màu một ý nghĩa cố định

| Màu | Hex | Chỉ dùng cho |
|---|---|---|
| Emerald (`success`) | `#10B981` | Đã thanh toán, sẵn sàng, tăng trưởng, phòng đang thuê |
| Amber (`warning`) | `#F59E0B` | Tiền cọc, đang chờ, thanh toán một phần |
| Ruby (`error`) | `#E11D48` | Quá hạn, khẩn cấp, hủy hóa đơn, đảo giao dịch |
| Sky (`info`) | `#0284C7` | Nước, giao dịch SePay đã xác minh, hợp đồng đang hiệu lực |
| Coral | `#F97316` | Điện, sắp hết hạn, hành động nổi bật thứ hai ("Báo hỏng ngay") |
| Rose | `#FB7185` | Biến thể mềm của coral cho minh họa, confetti |

Mỗi màu có bộ `*-soft` (nền nhạt), `*-strong` (chữ trên nền nhạt, đạt AA). Danh mục sửa chữa dùng màu cố định trên web và app:
điện = coral, nước = sky, nội thất = amber, thiết bị = teal, internet = ink, khác = ruby.

### Dark mode

Nền `#0B1416`, thẻ `#111E21`, nền phụ `#16282B`, viền `#22363A` — **không bao giờ** dùng đen tuyền `#000`. Thẻ hero giữ gradient teal.
Chữ phụ trên nền xám luôn dùng `muted-foreground-subtle` để đạt AA.

## 3. Quy tắc sử dụng màu

1. Trạng thái luôn có **chữ + màu + icon** (`StatusBadge`), không bao giờ chỉ bằng màu.
2. Mỗi màn hình **một** nút chính (`primary`, nền tealDeep). Hành động nổi bật thứ hai dùng `coral`; trên thẻ hero dùng `hero` (nền trắng, chữ teal).
3. **Gradient chỉ ở thẻ hero** (`.surface-hero`: `#0D9488 → #0F766E → #115E59` + hoa văn mái nhà/cửa sổ mờ 16%) và nền nhạt `.surface-tint`.
   Ngoại lệ khác đã duyệt: dải shimmer skeleton, ánh "shine" trên huy hiệu xác minh, quầng teal theo con trỏ ở hero trang giới thiệu.
   Gradient chỉ được khai báo trong file token (`globals.css`, `brand.css`, `src/styles/**`).
4. Bóng đổ **nhuốm teal** (`--shadow-card`, `--shadow-lift`, `--shadow-pop`, `--shadow-hero`), không bóng xám đen.
5. Biểu đồ: chart-1 teal, chart-2 mint nhạt, chart-3 amber, chart-4 sky, chart-5 coral; điện = coral, nước = sky.

### Không hard-code màu
- **Web:** component chỉ dùng class token (`bg-secondary`, `text-coral-strong`, `bg-hero-foreground/15`…). Cấm `#xxxxxx`, `rgb()`, class palette thô (`teal-500`), gradient trong component.
- **Mobile:** mọi màu lấy từ theme sinh từ `semanticColors`.
- Kiểm tra tự động: `npm run brand:check`; `frontend/web/src/app/brand.test.ts` chống lệch giữa `brand.css` và `design-tokens.ts`.

## 4. Typography

| Vai trò | Font | Ghi chú |
|---|---|---|
| Tiêu đề, số tiền lớn (`font-display`) | **Plus Jakarta Sans** 700–800, letter-spacing −0.02em | H1, tiêu đề thẻ, giá gói, số trên thẻ hero |
| Giao diện, nội dung | **Be Vietnam Pro** 400–700 (subset `vietnamese`) | Nhãn, đoạn văn, bảng, form |

- Viết hoa kiểu câu, không nhãn in hoa giãn chữ, không font mono.
- Số tiền: `tabular-nums`, luôn qua `formatVND()`; trong bảng căn phải.
- Thang: Display 38–52 (landing) · H1 28–34 · H2 20–24 · Body 15–17 · Caption 12–13. Nội dung chính không nhỏ hơn 15 px.

## 5. Hình khối, bo góc, kích thước

- Nút: cao **44–48 px** (`md` 44, `lg` 48, `xl` 56 cho hành động chính trên điện thoại); vùng chạm tối thiểu 44×44.
- Bo góc: input/nút `12` · thẻ `16–24` · thẻ hero, hộp thoại `24–32` · `full` cho badge, chip, avatar.
- **Thẻ hero** (`HeroCard`): khoảnh khắc tiền bạc/quan trọng nhất của màn hình — Tổng thu, Hóa đơn tháng này, VietQR, trang giới thiệu, đầu trang đăng nhập/QR phòng.
- **Huy hiệu xác minh** ("Đã xác minh ngân hàng"): viên thuốc sky có ánh shine quét qua, **chỉ** cho sự thật do hệ thống xác nhận (webhook SePay khớp mã, chủ nhà đã duyệt).
  Không bao giờ cho tiền mặt hay dữ liệu người dùng tự nhập.
- Hóa đơn dạng **biên lai** (`Receipt`): mép răng cưa, đường đục lỗ giữa phần chi tiết và phần tổng.
- Ô icon (`IconTile`): nền `*-soft` + icon `*-strong` + viền trong mờ; màu theo nghĩa nghiệp vụ ở §2.

## 6. Component — trạng thái bắt buộc

Mọi component tương tác có: **Default · Hover (nâng 1–3 px + bóng) · Focus-visible (ring 2 px) · Pressed (scale 0.96) · Disabled · Loading** (giữ nguyên kích thước).
Mỗi màn hình dữ liệu có đủ 4 trạng thái chuẩn: **Đang tải** (skeleton có shimmer), **Trống** (minh họa + hành động đầu tiên), **Lỗi** (minh họa + nút "Thử lại"),
**Không có quyền**. Ở chế độ demo, banner "Dữ liệu mẫu" có bộ **Xem thử** để bật từng trạng thái trên bất kỳ màn hình nào.

Thao tác không hoàn tác được luôn qua `ConfirmDialog` (có ô lý do khi cần): Hủy hóa đơn, Chấm dứt hợp đồng, Đảo giao dịch, Khóa tài khoản.

| Button variant | Khi dùng |
|---|---|
| `primary` | Hành động chính duy nhất (nền tealDeep, bóng teal) |
| `coral` | Hành động nổi bật thứ hai: "Báo hỏng ngay", nhắc nợ |
| `hero` | Nút trên thẻ hero (nền trắng, chữ teal) |
| `secondary` | Hành động phụ (thẻ trắng có viền) |
| `ghost` / `link` | Thao tác trong bảng, điều hướng nội tuyến |
| `destructive` | Hủy, đảo, khóa — luôn kèm xác nhận |

## 7. Bố cục

- **Web quản lý:** sidebar xanh rêu đậm (`ink`) chia nhóm *Hằng tháng · Nhà & khách · Quản lý*, mục đang chọn có **viên trượt** mint; thanh trên có chuông thông báo, sáng/tối, tài khoản.
  Dưới 1024 px: thanh tab dưới có viên trượt, mục "Thêm" mở bảng trượt.
- **Trang công khai (Phân hệ 1):** trang giới thiệu (hero teal, 4 bước một tháng, 5 phân hệ dạng bento, sơ đồ phòng, Trợ lý AI + OCR, an toàn dữ liệu, bảng giá, hỏi đáp),
  đăng nhập (bảng thương hiệu teal bên trái trên desktop, 4 thẻ vai trò demo màu khác nhau), đăng ký (chọn vai trò bằng thẻ), quên mật khẩu (minh họa "đã gửi"),
  thiết lập lần đầu 4 bước `/onboarding/setup` (thanh tiến độ, tiến độ đọc từ dữ liệu thật), trang QR phòng `/r/...` (nút coral "Báo hỏng ngay").
- **Dashboard:** không nhồi biểu đồ (tối đa 2 trên trang tổng quan), không thẻ thống kê lặp lại; ưu tiên việc cần làm hôm nay.

## 8. Giọng văn

Tiếng Việt chuẩn, ngắn, xưng "bạn". Nút ghi đúng hành động ("Lập hóa đơn", "Báo hỏng ngay"), không "OK"/"Submit". Lỗi nói rõ chuyện gì xảy ra và cách xử lý.
Dữ liệu mẫu luôn có nhãn **"Dữ liệu mẫu"**; hình minh họa trên trang giới thiệu ghi "Minh họa · dữ liệu mẫu".

## 9. Brand consistency audit

| # | Kiểm tra | Cách kiểm |
|---|---|---|
| 1 | Đúng bảng màu | `npm run brand:check`, `brand.test.ts` |
| 2 | Đúng typography (Plus Jakarta Sans tiêu đề, Be Vietnam Pro nội dung, tabular-nums cho tiền) | Computed style trên trình duyệt |
| 3 | Spacing, bo góc, nút ≥ 44 px | Review ở 1440 / 768 / 390 px |
| 4 | Đủ trạng thái component và 4 trạng thái màn hình | Bàn phím (Tab/Enter/Esc), bộ Xem thử trên banner demo |
| 5 | Web và Mobile cùng nhận diện | So sánh Hóa đơn / Thanh toán / Sửa chữa |
| 6 | Sáng và tối đều đạt AA, không `#000` | Review hai chế độ |

## 10. Motion — chuyển động

Chuyển động phải **giải thích** một thay đổi (mới, đã di chuyển, đã lưu, đã thanh toán, lỗi). Nguồn: `motion-tokens.ts` (web: biến `--dur-*`, `--ease-*` trong `globals.css`,
test chống lệch `frontend/web/src/lib/motion.test.ts`; mobile: Reanimated).

| Token | Giá trị | Dùng cho |
|---|---|---|
| `duration.fast` / `base` / `slow` | 150 / 220 / 320 ms | nhấn, xuất hiện, sheet/viên trượt |
| `duration.hero` | 560 ms | hero trang giới thiệu |
| `duration.count` / `fill` | 600 / 700 ms | đếm số tiền, thanh tiến độ |
| `duration.celebrate` | 1600 ms | "Đã thanh toán": vẽ dấu ✓ + confetti + rung nhẹ |
| `duration.scanSweep` / `shine` | 2200 / 2600 ms | tia quét QR/đồng hồ, ánh huy hiệu xác minh |
| `easing.standard` = `enter` | `cubic-bezier(0.22, 1, 0.36, 1)` | spring không nảy — mặc định |
| `easing.emphasized` | `cubic-bezier(0.16, 1, 0.3, 1)` | viên trượt, hero, hộp thoại |
| `easing.exit` | `cubic-bezier(0.4, 0, 1, 1)` | đi ra |
| `pressScale` / `distance.lift` | 0.96 / 3 px | nhấn / nâng khi hover |
| `stagger.step` / `max` | 40 ms / 12 mục | danh sách xuất hiện lần lượt |

**Quy tắc**
1. Chỉ animate `transform`/`opacity`. Mục tiêu 60 fps trên Android tầm trung.
2. **Giảm chuyển động:** tôn trọng `prefers-reduced-motion` và công tắc "Giảm hiệu ứng chuyển động" (web: Cài đặt; app: Tài khoản). Khi bật: bỏ di chuyển, parallax,
   vòng lặp (tia quét, nổi bồng bềnh, shine), confetti — chỉ còn đổi màu/mờ dần; logo tĩnh.
3. Trạng thái không bao giờ chỉ thể hiện bằng chuyển động. Không nhấp nháy quá 3 lần/giây.
4. Không chặn người dùng; nút đang xử lý giữ nguyên chiều rộng.
5. Màn nhiều dữ liệu chuyển động nhẹ; khoảnh khắc cảm xúc (thanh toán thành công, onboarding, trang giới thiệu) được phong phú hơn.
6. Xem trực tiếp: trang **`/design/motion`**.
