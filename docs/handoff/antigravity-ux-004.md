# Prompt giao việc cho Antigravity — UX-004 (dán nguyên khối bên dưới vào Antigravity)

---

Bạn là Frontend Developer của dự án SmartHost AI (quản lý nhà trọ: website cho chủ nhà + app mobile Expo cho người thuê).
Repo dùng quy tắc phối hợp nhiều AI trong `AGENTS.md`. Bạn phụ trách UI web và mobile theo §2.2; Claude Code phụ trách
backend và sẽ review việc của bạn.

**Nhiệm vụ: TASK UX-004, thiết kế lại giao diện cả web và app mobile.** Đọc theo thứ tự:
1. `AGENTS.md` (ranh giới file, quy trình, mẫu báo cáo)
2. `docs/design/UI_V3_BRIEF.md` (brief chính: lý do, hướng thiết kế, wireframe web §3.1–3.3 và mobile §3.4,
   danh sách cấm §2.3, ranh giới file §4, test §5)
3. `PRODUCT.md` (người dùng, 4 việc chính)
4. `frontend/web/AGENTS.md` và `frontend/mobile/AGENTS.md` (Next.js 16 và Expo SDK 58 có breaking changes; đọc docs đi kèm
   trước khi dùng API)

Chủ dự án đã chê giao diện hiện tại "quá AI": chữ in hoa giãn cách, con dấu và trang trí lạ, trống trải xám nhạt,
bố cục như template. Họ muốn giao diện **quen như app Việt** (KiotViet, Sapo, MoMo): icon có chữ, màu ấm hơn, chữ to,
nút rõ; web có sơ đồ phòng theo tầng; app người thuê thấy ngay tiền tháng này và nút trả bằng QR.

Yêu cầu bắt buộc:
- Lần này chỉ làm **giai đoạn 1**, để chốt hướng cho cả hai:
  - **Web:** nền tảng (`globals.css`, `components/ui/*`, app shell) + **trang chủ chủ nhà** (`app/dashboard/page.tsx`).
  - **Mobile:** theme + `components/*` + **trang chủ người thuê** (`app/(tabs)/home.tsx`) + màn **Thanh toán** (`app/pay/[id].tsx`).
  - Chụp ảnh bằng trình duyệt của bạn:
    - web ở 1440×900 và 390×844, ẩn thanh dev của Next.js, lưu vào `frontend/web/.impeccable/review/v3/`;
    - mobile ở 390×844 qua `npx expo start --web`, lưu vào `frontend/mobile/.impeccable/review/v3/`.
  - Sau đó **dừng lại** và gửi ảnh cho chủ dự án duyệt.
- Ghi lock vào `docs/DEVELOPMENT_STATUS.md` trước khi sửa; gỡ lock khi xong.
- Chỉ dùng màu từ `packages/config/src/design-tokens.ts` (không thêm màu, không viết mã hex). Được đổi thang radius và
  typography trong file đó (báo trong báo cáo).
- Không sửa file ngoài ranh giới ở brief §4. Cần dữ liệu hoặc action mới thì ghi yêu cầu cho Claude Code, không tự viết.
- Giữ banner "Dữ liệu mẫu" của chế độ demo (web và mobile). Badge "Đã khớp ngân hàng" chỉ hiện khi thanh toán có
  `webhook_event_id` (web: `isBankMatched()`).
- Chạy app:
  - Web: `npm run dev:web` ở root (demo; đăng nhập bằng nút "Chủ nhà").
  - Mobile: `npx expo start --web` trong `frontend/mobile` (đăng nhập bằng nút "Dùng bản demo").
- Trước khi báo xong, chạy ở root:
  - `npm run typecheck`
  - `npm run lint -w frontend/web`
  - `npm test`
  - `npm run brand:check`
  - `npm run build:web`
  - Playwright `frontend/web/tests/e2e`
  - trong `frontend/mobile`: `npx expo export -p android --output-dir <thư mục tạm>`
- Báo cáo theo mẫu AGENTS.md §7: file đã sửa, kết quả từng lệnh (kể cả lệnh fail), đường dẫn ảnh chụp.

---

## Các giai đoạn sau (dán khi chủ dự án đã duyệt giai đoạn trước)
- **Giai đoạn 2 — web chủ nhà:** "Tiếp tục TASK UX-004 giai đoạn 2 theo `docs/design/UI_V3_BRIEF.md` §3.3: Phòng (sơ đồ theo tầng
  + chi tiết phòng), Điện nước, Hóa đơn + chi tiết hóa đơn, Khách thuê, Hợp đồng, Sửa chữa, Thu tiền, Báo cáo, Cài đặt.
  Giữ đúng hệ đã duyệt ở giai đoạn 1. Chụp ảnh mỗi trang vào `frontend/web/.impeccable/review/v3/`, chạy đủ test, báo cáo theo AGENTS.md §7."
- **Giai đoạn 3 — web còn lại:** "Tiếp tục TASK UX-004 giai đoạn 3: cổng người thuê `app/portal/**`, admin `app/admin/**`,
  đăng nhập/đăng ký, landing `(marketing)`. Chụp ảnh, chạy đủ test, báo cáo."
- **Giai đoạn 4 — mobile còn lại:** "Tiếp tục TASK UX-004 giai đoạn 4: mọi màn mobile còn lại ở brief §3.4 (hóa đơn, chi tiết hóa đơn,
  báo sửa chữa, hợp đồng, điện nước, thông báo, lịch sử giao dịch, tài khoản, đăng nhập, onboarding, quét QR).
  Chụp ảnh vào `frontend/mobile/.impeccable/review/v3/`, thử trên điện thoại thật qua Expo Go (safe area, cỡ chữ lớn, dark mode).
  Cuối cùng cập nhật `DESIGN.md`, `docs/BRAND_GUIDELINE.md`, `docs/DESIGN_SYSTEM.md` theo brief §5."
