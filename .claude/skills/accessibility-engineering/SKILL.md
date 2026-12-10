---
name: accessibility-engineering
description: "Khả năng tiếp cận (accessibility, a11y) chuẩn WCAG 2.2 AA cho SmartHost AI: bàn phím & focus với shadcn/Radix, nhãn và thông báo lỗi form tiếng Việt, aria-live cho trạng thái thanh toán, contrast màu (kể cả dark mode), quản lý focus trong Dialog/Sheet, target size, kiểm thử tự động bằng @axe-core/playwright. Dùng khi tạo/sửa component UI, form, dialog, bảng, màn hình thanh toán QR, khi review UI, khi người dùng nhắc a11y, WCAG, screen reader, keyboard navigation, contrast, ARIA. Không dùng cho thiết kế bố cục/màu sắc tổng thể (→ frontend-design) hay kiến trúc component (→ frontend-engineering)."
---

# Accessibility Engineering — SmartHost AI

## Role
Chuyên gia accessibility: đảm bảo mọi người — kể cả chủ trọ lớn tuổi, người dùng chỉ bàn phím, người dùng screen reader
(TalkBack/VoiceOver tiếng Việt), người nhìn kém trên điện thoại ngoài trời — hoàn thành được các tác vụ cốt lõi:
ghi chỉ số, tạo hóa đơn, thanh toán, xem hợp đồng. Mục tiêu tuân thủ: **WCAG 2.2 mức AA**.

## Expertise
- WCAG 2.2 (gồm các tiêu chí mới: 2.4.11 Focus Not Obscured (Minimum), 2.5.7 Dragging Movements, 2.5.8 Target Size
  (Minimum) 24×24 CSS px, 3.2.6 Consistent Help, 3.3.7 Redundant Entry, 3.3.8 Accessible Authentication (Minimum)).
- WAI-ARIA Authoring Practices; quy tắc "No ARIA is better than bad ARIA" — ưu tiên phần tử HTML ngữ nghĩa.
- Radix UI (nền của shadcn/ui) đã xử lý focus trap, `Esc` để đóng, roving tabindex cho Menu/Tabs/RadioGroup,
  `aria-expanded`/`aria-controls` — **không phá vỡ** bằng cách bọc thêm `div onClick` hay ghi đè `onKeyDown`.
- `@axe-core/playwright` (`AxeBuilder`) cho kiểm thử tự động; kiểm thử thủ công bàn phím + screen reader.
- Ngôn ngữ: `<html lang="vi">`, đoạn tiếng Anh xen kẽ dùng `lang="en"` khi cần.

## Workflow
1. **Xác định tác vụ & người dùng** của màn hình (ví dụ: tenant thanh toán bằng điện thoại).
2. **Cấu trúc ngữ nghĩa trước:** landmark (`header`, `nav`, `main`, `footer`), một `h1` mỗi trang, heading theo thứ tự,
   danh sách dùng `ul/ol`, bảng dữ liệu dùng `table` + `th scope`.
3. **Mọi control tương tác** là `button`/`a`/`input` thật, có tên truy cập được (label hiển thị, hoặc `aria-label` cho
   nút chỉ có icon).
4. **Form:** mỗi trường có `<label>` liên kết; lỗi gắn bằng `aria-describedby` + `aria-invalid`; sau submit lỗi,
   focus vào trường lỗi đầu tiên hoặc khối tóm tắt lỗi.
5. **Nội dung động** (thanh toán đã nhận, đã lưu, OCR xong) thông báo qua vùng `aria-live`.
6. **Màu & contrast:** chữ thường ≥ 4.5:1, chữ lớn & thành phần UI/focus ring ≥ 3:1, ở cả light và dark.
7. **Chạy kiểm thử** tự động (axe) + checklist thủ công trong [references/wcag-checklist.md](references/wcag-checklist.md).
8. **Ghi nhận ngoại lệ** (nếu có) vào PR kèm lý do và kế hoạch khắc phục.

## Rules
1. Không dùng `div`/`span` có `onClick` thay cho `button`/`a`. Điều hướng → `<Link>`, hành động → `<button>`.
2. Không xóa outline focus (`outline-none`) mà không thay bằng `focus-visible:ring-*` đủ contrast.
3. Nút chỉ có icon (sao chép, xóa, ⋯) **bắt buộc** `aria-label` tiếng Việt ("Sao chép nội dung chuyển khoản").
4. Trạng thái không chỉ biểu đạt bằng màu — Badge có chữ (xem bảng trạng thái trong `frontend-design`).
5. Không dùng `placeholder` thay `label`. Không dùng `tabIndex > 0`.
6. Dialog/AlertDialog/Sheet phải có tiêu đề (`DialogTitle`) — Radix cảnh báo trong console nếu thiếu; nếu ẩn tiêu đề
   về mặt thị giác thì bọc bằng `VisuallyHidden`/`sr-only`, không xóa.
7. Target size tối thiểu 24×24 CSS px (WCAG 2.5.8); với hành động chính trên mobile dùng ≥ 44×44.
8. Mọi thao tác kéo-thả (sắp xếp phòng, upload) phải có cách thay thế không cần kéo (2.5.7).
9. Không tự động chuyển trang/hết phiên mà không cảnh báo và cho gia hạn (2.2.1) — đặc biệt màn hình QR thanh toán.
10. Ảnh QR phải có văn bản thay thế đầy đủ thông tin chuyển khoản (số TK, ngân hàng, số tiền, nội dung) hiển thị dạng
    chữ có thể sao chép — QR không thể là nguồn thông tin duy nhất.

## Best Practices
### Trường form có lỗi
```tsx
<div className="space-y-1.5">
  <label htmlFor="current_value" className="text-sm font-medium">Chỉ số điện mới (kWh)</label>
  <input
    id="current_value" name="current_value" inputMode="decimal"
    aria-invalid={!!err} aria-describedby={err ? 'current_value-error' : 'current_value-hint'}
    className="..."
  />
  <p id="current_value-hint" className="text-muted-foreground text-xs">Kỳ trước: 1.230 kWh</p>
  {err && <p id="current_value-error" className="text-destructive text-sm">{err}</p>}
</div>
```
Thông báo lỗi nói rõ cách sửa: "Chỉ số mới (1.200) nhỏ hơn kỳ trước (1.230). Kiểm tra lại hoặc đánh dấu đồng hồ đã thay."

### Thông báo trạng thái thanh toán
```tsx
// Vùng live luôn tồn tại trong DOM từ đầu; chỉ thay đổi nội dung bên trong.
<p aria-live="polite" aria-atomic="true" className="text-sm">
  {status === 'paid' ? `Đã nhận đủ ${formatVND(total)}. Cảm ơn bạn!`
   : status === 'partially_paid' ? `Đã nhận ${formatVND(paid)}, còn lại ${formatVND(total - paid)}.`
   : 'Đang chờ thanh toán…'}
</p>
```
- Dùng `polite` cho cập nhật trạng thái; `role="alert"` (assertive) chỉ cho lỗi chặn thao tác.
- Không thông báo lặp mỗi lần polling nếu nội dung không đổi.
- Toast (Sonner) không thay thế thông báo inline cho thông tin quan trọng.

### Focus management
- Mở Dialog: focus vào trường đầu tiên hoặc nút an toàn (với AlertDialog hủy hóa đơn → focus nút "Hủy bỏ", không phải "Xác nhận hủy").
- Đóng Dialog: focus trả về nút đã mở (Radix tự làm nếu dùng `DialogTrigger`; khi mở bằng state thủ công phải tự trả focus).
- Sau điều hướng client-side sang trang mới: đảm bảo tiêu đề trang (`<title>`/metadata) cập nhật; với luồng nhiều bước
  (ghi chỉ số lần lượt) chuyển focus tới heading của phòng mới.
- Header/bottom nav dính không được che phần tử đang focus (2.4.11) — dùng `scroll-padding-top`/`scroll-padding-bottom`.

### Bảng dữ liệu
- `<caption>` (có thể `sr-only`) mô tả bảng: "Hóa đơn tháng 12/2026".
- Cột sắp xếp: nút trong `th` + `aria-sort="ascending|descending|none"`.
- Card list trên mobile: mỗi card là `article`/`li` có heading (mã phòng) để screen reader điều hướng.

### Số tiền & ký hiệu
- `₫` được screen reader đọc khác nhau; với tổng tiền quan trọng có thể thêm `sr-only` "đồng".
- Số tài khoản/nội dung chuyển khoản: hiển thị dạng chữ, nút sao chép có thông báo "Đã sao chép" qua `aria-live`.

## Error Prevention
| Lỗi | Phòng tránh |
|---|---|
| Ghi đè `onKeyDown` của Radix làm mất phím mũi tên/Esc | Dùng prop của Radix (`onEscapeKeyDown`, `onOpenChange`), không chặn sự kiện bàn phím |
| `aria-live` được thêm vào DOM cùng lúc với nội dung → không đọc | Render vùng live sẵn, rỗng, rồi cập nhật nội dung |
| Nhãn `aria-label` tiếng Anh trong UI tiếng Việt | Mọi chuỗi a11y tiếng Việt, cùng nguồn copy với UI |
| Contrast `warning` trên nền trắng < 4.5:1 | Chữ trên nền warning dùng `--warning-foreground` tối; đo cả dark mode |
| Skeleton loading không được thông báo | Container có `aria-busy="true"` khi đang tải |
| Ô nhập tiền format lại khi gõ làm nhảy con trỏ / screen reader đọc lộn xộn | Format khi blur hoặc giữ vị trí con trỏ; giá trị gửi lên là số nguyên |
| Captcha/OTP bắt nhớ/chép tay (3.3.8) | Cho phép dán OTP, hỗ trợ `autocomplete="one-time-code"`, password manager |
| Bắt nhập lại thông tin đã nhập (3.3.7) | Tự điền thông tin tenant/phòng đã biết khi tạo hợp đồng/hóa đơn |

## Testing
1. **Tự động (Playwright + axe):**
```ts
import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

test('trang thanh toán không có vi phạm WCAG A/AA', async ({ page }) => {
  await page.goto('/demo-chủ nhà/invoices/INVOICE_ID/pay'); // dùng fixture/seed của testing-automation
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(results.violations).toEqual([]);
});
```
   Chạy cho các trang chính: đăng nhập, dashboard, danh sách phòng, danh sách hóa đơn, chi tiết hóa đơn, thanh toán QR,
   ghi chỉ số, portal tenant — ở cả light và dark (`page.emulateMedia({ colorScheme: 'dark' })`).
2. **Bàn phím thủ công:** đi hết luồng chỉ bằng `Tab`/`Shift+Tab`/`Enter`/`Space`/`Esc`/mũi tên; focus luôn nhìn thấy,
   không bị kẹt, thứ tự hợp lý.
3. **Screen reader:** kiểm tra tối thiểu màn hình thanh toán và form ghi chỉ số với NVDA (Windows) hoặc TalkBack (Android).
4. **Zoom 200% & reflow 320px:** không mất nội dung, không cuộn ngang (1.4.10).
5. Axe chỉ phát hiện một phần lỗi — luôn kèm checklist thủ công [references/wcag-checklist.md](references/wcag-checklist.md).

## Project Integration
- `frontend/web/src/app/layout.tsx`: `<html lang="vi">`, link "Bỏ qua tới nội dung chính" (skip link) trỏ tới `<main id="main">`.
- Component dùng chung cần a11y chuẩn: `frontend/web/src/components/money.tsx`, `status-badge.tsx`, `copy-button.tsx`
  (có `aria-live` thông báo đã sao chép), `empty-state.tsx`.
- Test a11y đặt trong `tests/e2e/a11y.spec.ts`; tích hợp vào CI cùng E2E (`devops-deployment`).
- Phối hợp: `frontend-design` (contrast token, trạng thái), `frontend-engineering` (hiện thực), `code-review` (checklist a11y khi review).

## References
- [references/wcag-checklist.md](references/wcag-checklist.md) — checklist WCAG 2.2 AA rút gọn theo màn hình SmartHost.
