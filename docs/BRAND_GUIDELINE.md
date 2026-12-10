# Homi — Brand Guideline

> Bắt buộc cho Website, Mobile App, tài liệu và tài sản marketing.
> Nguồn màu duy nhất trong code: [`packages/config/src/design-tokens.ts`](../packages/config/src/design-tokens.ts).
> Phiên bản 2.0 · 2026-12-09 — đổi tên SmartHost AI → **Homi**, logo chữ "H", thêm màu teal nhận diện và hệ chuyển động (§10).
> Tên package nội bộ trong code vẫn là `@smarthost/*` (không hiển thị cho người dùng).

## 1. Định vị thương hiệu

Homi là phần mềm SaaS quản lý nhà trọ dành cho chủ nhà chuyên nghiệp. Giao diện phải truyền tải:

| Giá trị | Thể hiện trong sản phẩm |
|---|---|
| **Tin cậy** | Số liệu tài chính rõ ràng, có nguồn gốc; không hiệu ứng phô trương; trạng thái thanh toán chính xác tuyệt đối |
| **Hiện đại** | Bố cục thoáng, typography sắc nét, component nhất quán |
| **Chuyên nghiệp** | Ngôn ngữ chuẩn mực, không emoji trong UI nghiệp vụ, không màu ngẫu nhiên |
| **Minh bạch** | Mọi khoản tiền hiển thị chi tiết; dữ liệu mẫu luôn được gắn nhãn "Chế độ demo" |
| **Đơn giản / dễ dùng** | Thao tác thường dùng trong tầm tay, ít bước, nhãn tiếng Việt dễ hiểu |

Sản phẩm **không** được trông như template dashboard miễn phí hay bản thử nghiệm AI: không gradient trang trí, không icon minh họa vô nghĩa, không "AI sparkle".

### Logo "H"

Hai nét đứng = **hai bức tường**, chữ V ngược phía trên = **mái nhà**, thanh ngang = **ô cửa sổ đang sáng** (teal).
Nguồn: web `frontend/web/src/components/brand/logo-mark.tsx` (SVG, `viewBox 0 0 40 40`), favicon `frontend/web/src/app/icon.svg`,
mobile `frontend/mobile/src/components/motion/` (react-native-svg) và `frontend/mobile/assets/images/*`.

| Biến thể | Khi dùng |
|---|---|
| `static` | Mặc định: thanh điều hướng, tài liệu, khi giảm chuyển động |
| `draw` | Một lần, ≈1,2 s: màn chờ app, hero trang giới thiệu, trang đăng nhập — tường vẽ từ dưới lên, mái rơi xuống, cửa sổ sáng dần |
| `loader` | Đang tải trang / kéo để làm mới: cửa sổ nhấp nháy nhẹ 0,4 → 1 (900 ms) |
| `success` | Sau thanh toán thành công, ghi đủ điện nước: cửa sổ chuyển xanh lá + dấu ✓ |

Nét tường và mái dùng màu chữ hiện tại (navy trên nền sáng, trắng trên nền tối); cửa sổ luôn teal. Khoảng trống quanh logo ≥ ½ chiều cao logo; không xoay, kéo méo, thêm bóng hay đổi màu cửa sổ (trừ biến thể `success`).

## 2. Bảng màu chính thức

| Token | Hex | Vai trò |
|---|---|---|
| `brand.navy` | `#142B4A` | Màu nhận diện chính: sidebar, logo, tiêu đề lớn, nền khu vực thương hiệu |
| `brand.blue` | `#2563EB` | **Chỉ** cho hành động & điểm nhấn: nút chính, link, focus ring, mục đang chọn |
| `brand.teal` | `#0D9488` | **Màu nhận diện Homi**: ô "cửa sổ" của logo, khoảnh khắc thương hiệu (trang giới thiệu, màn thành công), ngưỡng "tốt" (lấp đầy > 90%), dải sáng làm nổi dòng mới. **Không** dùng cho nút bấm (nút vẫn là blue). Chữ trên nền teal nhạt dùng `brandStrong` = teal.700 `#0F766E` (AA) |
| `brand.background` | `#F5F7FA` | Nền trang |
| `brand.surface` | `#FFFFFF` | Card, bảng, modal, form |
| `brand.textPrimary` | `#1E293B` | Văn bản chính, số liệu |
| `brand.textSecondary` | `#64748B` | Nhãn phụ, mô tả, placeholder |
| `brand.border` | `#E2E8F0` | Viền, đường phân cách |

### Màu trạng thái

| Token | Hex | Chỉ dùng cho |
|---|---|---|
| `brand.success` | `#16A34A` | Đã thanh toán, đang thuê, thao tác thành công |
| `brand.warning` | `#D97706` | Thanh toán một phần, sắp hết hạn, cần chú ý |
| `brand.error` | `#DC2626` | Quá hạn, lỗi, thao tác phá hủy |
| `brand.info` | `#2563EB` | Thông tin, trạng thái chờ xử lý |

Thang màu phụ (`palette.navy`, `palette.royal`, `palette.gray`, `green/amber/red` 50–100) chỉ dùng để tạo nền nhạt, hover, active **của chính màu đó**. Không thêm màu thương hiệu mới.

**Chữ phụ trên nền xám:** `#64748B` đạt 4.76:1 trên trắng nhưng chỉ 4.4:1 trên `#F5F7FA` và 4.3:1 trên `#F1F5F9` (dưới WCAG AA).
Trên nền xám dùng token `muted-foreground-subtle` = `palette.gray.600 #475569` (7.5:1). Màu thương hiệu `#64748B` không đổi.
Chữ trạng thái trên nền nhạt dùng `*-strong` (green-700 / amber-700 / red-600) — xem `DESIGN_SYSTEM.md` §2.

## 3. Quy tắc sử dụng màu

1. **Tỷ lệ diện tích:** trắng + xám nhạt chiếm phần lớn (~85%); navy ~10% (sidebar/header); xanh blue ≤ 5% (nút, link); teal ≤ 3% (logo, điểm nhấn thương hiệu). Teal ≤ 3% (logo, điểm nhấn thương hiệu).
2. Mỗi màn hình có **tối đa một nút chính** màu blue; các nút còn lại dùng outline/ghost.
3. Màu trạng thái **chỉ** biểu thị trạng thái nghiệp vụ — không dùng làm màu trang trí cho icon hay card.
4. Trạng thái **không bao giờ chỉ thể hiện bằng màu**: luôn kèm nhãn chữ (`StatusBadge` lấy nhãn từ `@smarthost/shared/status.ts`).
5. Không gradient trang trí. Ngoại lệ đã duyệt (2026-12-09): dải sáng skeleton và quầng sáng teal theo con trỏ ở hero trang giới thiệu — chỉ khai báo trong `globals.css` / `src/styles/`. Không bóng đổ đậm; dùng viền `border` + bóng rất nhẹ cho lớp nổi (modal, dropdown).
6. Biểu đồ: chuỗi chính dùng navy, chuỗi so sánh dùng blue; tối đa 2 màu dữ liệu/biểu đồ, lưới màu `border`.
7. Dark mode dùng `semanticColors.dark` — giữ đúng vai trò màu, không đảo ngược tùy tiện.

### Không hard-code màu
- **Web:** CSS variables khai báo **một lần** (khối `@theme` / file brand CSS của `frontend/web`) với giá trị trùng `design-tokens.ts`. Component chỉ dùng class token (`bg-primary`, `text-muted-foreground`, `border-border`…). Cấm `blue-500`, `#xxxxxx`, `rgb()` trong component.
- **Mobile:** mọi màu lấy từ theme sinh từ `semanticColors`. Cấm chuỗi hex trong `src/app/**` và `src/components/**`.
- Kiểm tra tự động: `npm run brand:check` (xem §9).

## 4. Typography

- **Font (cập nhật 2026-12-08, UI v3 "quen như app Việt"):** **Be Vietnam Pro** cho toàn bộ giao diện (subset `vietnamese`), dùng chung Web và Mobile; viết hoa kiểu câu, **không** dùng nhãn in hoa giãn chữ, **không** dùng font mono. Đây là "font sans tương đương Inter" mà brief cho phép. Fallback: `system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`.
- Tối đa **2 độ đậm** trong một khối nội dung (thường 400 + 600). 700 chỉ cho tiêu đề trang và số KPI.
- Số liệu tài chính: `font-variant-numeric: tabular-nums`, căn phải trong bảng, luôn qua `formatVND()`.

| Cấp | Size / line-height | Weight | Dùng cho |
|---|---|---|---|
| Display | 36–48 / 1.2 | 700 | Hero landing page |
| H1 | 24–30 / 1.25 | 700 | Tiêu đề trang |
| H2 | 20 / 1.35 | 600 | Tiêu đề section, card |
| H3 | 16–18 / 1.4 | 600 | Tiêu đề nhóm, bảng |
| Body | 14–16 / 1.5 | 400 | Nội dung |
| Caption | 12 / 1.4 | 500 | Nhãn phụ, badge |
| KPI | 24–30 / 1.2 | 700 tabular | Số liệu thống kê |

## 5. Spacing, bo góc, đổ bóng

- Thang spacing 4px: `4, 8, 12, 16, 20, 24, 32, 40, 48, 64`. Padding card 16–24; khoảng cách section 24–32.
- Bo góc (cập nhật 2026-12-08, UI v3): input/nút `8` · thẻ `12` (mobile `16`) · ô icon và ô việc nhanh `16–20` · `full` cho badge, avatar, chấm trạng thái. Thẻ trắng có viền 1 px + một mức đổ bóng nhẹ (`--shadow-card`); lớp nổi (dropdown, dialog, sheet) dùng `--shadow-pop`.
- **Huy hiệu xác minh (thay con dấu tròn từ UI v3):** viên thuốc xanh có dấu ✓, chỉ dùng cho sự thật do hệ thống tự xác nhận — chuyển khoản đã khớp ngân hàng (`webhook_event_id`), chủ nhà đã được duyệt, hợp đồng đang hiệu lực đã ký (`signed_at`). Không bao giờ dùng cho tiền mặt hay dữ liệu người dùng tự nhập.
- **Ô icon:** mỗi loại việc một màu cố định từ bảng màu đã duyệt — điện nước = amber, tiền = green, phòng/hóa đơn = blue, sửa chữa = red, người/hợp đồng = navy (nền `*-soft`, icon `*-strong`).
- Vùng chạm tối thiểu 44×44 (mobile và nút icon trên web).

## 6. Component — trạng thái bắt buộc

Mọi component tương tác có đủ: **Default · Hover · Focus-visible (ring blue 2px) · Active/Pressed · Disabled (opacity 50%, không con trỏ) · Loading** (khi có tác vụ bất đồng bộ — giữ nguyên kích thước, khóa thao tác lặp).

Danh mục dùng chung (Web `frontend/web/src/components/ui`, Mobile `frontend/mobile/src/components`): Button, Input, Select, Checkbox, Radio, Modal/Dialog, Drawer/Sheet, Dropdown, Data Table (fallback dạng thẻ trên mobile), Pagination, Tabs, Badge/StatusBadge, Toast, Alert, Card, Statistic (KPI), Chart, Sidebar, Navigation (bottom tabs trên mobile), Empty State, Error State, Loading Skeleton.

| Button variant | Nền | Chữ | Khi dùng |
|---|---|---|---|
| primary | blue | trắng | Hành động chính duy nhất của màn hình |
| secondary | navy | trắng | Hành động thương hiệu (ít dùng) |
| outline | surface + viền border | textPrimary | Hành động phụ |
| ghost | trong suốt | textPrimary | Thao tác trong bảng/toolbar |
| destructive | error | trắng | Hủy hóa đơn, xóa, thanh lý (luôn có xác nhận) |
| link | trong suốt | blue | Điều hướng nội tuyến |

## 7. Quy tắc dashboard

**Ưu tiên:** số liệu quan trọng ở hàng đầu (≤ 4–6 KPI), thao tác thường dùng (lập hóa đơn, ghi chỉ số, ghi nhận thanh toán) truy cập trong 1 bước, bảng quản lý có bộ lọc rõ ràng, trạng thái nghiệp vụ nhận biết ngay.

**Không:** nhồi nhiều biểu đồ (tối đa 2 trên trang tổng quan), card thống kê lặp lại, icon trang trí, màu ngẫu nhiên, animation không mục đích (xem §10 Motion), bảng dữ liệu chỉ để trang trí.

## 8. Giọng văn

- Tiếng Việt chuẩn, ngắn gọn, xưng "bạn". Nút ghi đúng hành động: "Lập hóa đơn", "Ghi nhận thanh toán" — không "OK", "Submit".
- Thông báo lỗi nói rõ chuyện gì xảy ra và cách xử lý, không xin lỗi chung chung, không lộ thông tin kỹ thuật.
- Dữ liệu mẫu luôn có nhãn **"Chế độ demo — dữ liệu mẫu"**.

## 9. Brand consistency audit

Chạy sau mỗi khu vực giao diện hoàn thành; ghi kết quả vào [`QA_REPORT.md`](QA_REPORT.md).

| # | Kiểm tra | Cách kiểm |
|---|---|---|
| 1 | Đúng bảng màu, không màu ngoài hệ thống | `npm run brand:check` (quét hex/rgb và class màu Tailwind thô ngoài file token) |
| 2 | Đúng typography (Be Vietnam Pro, viết hoa kiểu câu, không mono/in hoa giãn chữ, thang size, ≤ 2 weight/khối) | Kiểm tra computed style trên trình duyệt |
| 3 | Đúng spacing & bo góc | Review trực quan ở 1440 / 768 / 390px |
| 4 | Component đồng nhất, đủ trạng thái | Duyệt bằng bàn phím (Tab, Enter, Esc), hover, disabled |
| 5 | Web và Mobile cùng nhận diện | So sánh màn hình Hóa đơn / Thanh toán trên hai nền tảng |
| 6 | Không gradient, không icon trang trí | Review trực quan |

## 10. Motion — chuyển động

Chuyển động phải **giải thích** một thay đổi (mới, đã di chuyển, đã lưu, đã thanh toán, lỗi) — không bao giờ để trang trí.
Nguồn duy nhất: [`packages/config/src/motion-tokens.ts`](../packages/config/src/motion-tokens.ts) (web: biến CSS `--dur-*`, `--ease-*` trong
`globals.css`, có test chống lệch `frontend/web/src/lib/motion.test.ts`; mobile: dùng trực tiếp với Reanimated). Không có "số ma thuật" trong component.

| Token | Giá trị | Dùng cho |
|---|---|---|
| `duration.instant` | 90 ms | hover dòng bảng |
| `duration.fast` | 150 ms | nhấn nút, focus ring, chuyển ô nhập điện nước (thao tác lặp lại **không quá 150 ms**) |
| `duration.base` | 220 ms | xuất hiện/biến mất, đổi trang (mờ + nâng 8 px) |
| `duration.slow` | 320 ms | drawer, sheet, morph phần tử chung, đổi giao diện sáng/tối |
| `duration.hero` | 560 ms | hero trang giới thiệu |
| `duration.count` / `fill` | 600 / 700 ms | số tiền đếm lên, thanh tiến độ / vòng lấp đầy |
| `easing.standard` | `cubic-bezier(0.2, 0, 0, 1)` | thay đổi trạng thái tại chỗ |
| `easing.enter` | `cubic-bezier(0, 0, 0.2, 1)` | đi vào (ease-out) |
| `easing.exit` | `cubic-bezier(0.4, 0, 1, 1)` | đi ra (ease-in) |
| `easing.emphasized` | `cubic-bezier(0.3, 0, 0, 1)` | khoảnh khắc nhấn mạnh |
| `spring.snappy` / `gentle` | 420/34 · 220/26 | kéo thả, sheet, chỉ báo tab |
| `stagger.step` / `max` | 40 ms / 12 mục | danh sách xuất hiện lần lượt; từ mục 13 hiện ngay |

**Quy tắc**
1. Chỉ animate `transform` và `opacity` (hạn chế `clip-path`/`filter`). Không animate width/height/top/left. Mục tiêu 60 fps trên Android tầm trung.
2. Đi vào dùng ease-out, đi ra dùng ease-in, kéo/sheet dùng spring — không nảy kiểu hoạt hình.
3. **Giảm chuyển động:** tôn trọng `prefers-reduced-motion` và công tắc trong app "Giảm hiệu ứng chuyển động" (web: Cài đặt › Giao diện; app: Tài khoản › Giao diện; 3 lựa chọn Theo máy / Bật / Tắt). Khi bật: bỏ di chuyển, parallax, vòng lặp, confetti — chỉ còn đổi màu/mờ dần; logo hiện tĩnh.
4. Trạng thái **không bao giờ** chỉ thể hiện bằng chuyển động: luôn có màu + icon + chữ. Không nhấp nháy quá 3 lần/giây (chấm quá hạn "thở" chu kỳ 2 s).
5. Không chặn người dùng: mọi chuyển động có thể ngắt, không làm chậm thao tác; nút đang xử lý giữ nguyên chiều rộng.
6. Màn nhiều dữ liệu (bảng, báo cáo) chuyển động nhẹ; khoảnh khắc cảm xúc (thanh toán thành công, onboarding, trang giới thiệu) được phong phú hơn. Không để hai chuyển động tranh chú ý cùng lúc. Không parallax/vòng lặp/confetti trong khu quản trị.
7. Xem trực tiếp mọi token và component: trang **`/design/motion`** (có công tắc giảm chuyển động để so sánh).
