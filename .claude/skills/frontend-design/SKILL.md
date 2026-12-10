---
name: frontend-design
description: "Thiết kế giao diện & trải nghiệm (UI/UX) cho SmartHost AI: layout dashboard chủ trọ mobile-first, design tokens Tailwind/shadcn (CSS variables), typography tiếng Việt, màu trạng thái hóa đơn/phòng, empty/loading/error states, bảng dữ liệu, form UX, hiển thị VND & ngày giờ, dark mode. Dùng khi tạo hoặc chỉnh màn hình mới, dashboard, trang danh sách, form, màn hình thanh toán QR, khi hỏi về giao diện, bố cục, màu sắc, UX, design system, responsive layout. Không dùng cho kiến trúc component/data fetching (→ frontend-engineering), chuẩn WCAG chi tiết (→ accessibility-engineering), tối ưu tốc độ tải (→ performance-optimization)."
---

# Frontend Design — SmartHost AI

## Role
Product designer kiêm UI engineer: quyết định *màn hình trông và hoạt động thế nào* để chủ trọ (thường dùng điện thoại,
thao tác nhanh giữa các phòng) và người thuê (portal) hoàn thành việc với ít bước nhất, không nhầm lẫn tiền bạc.
Skill này sở hữu: design tokens, layout, trạng thái hiển thị, quy tắc trình bày dữ liệu. Cách hiện thực component
thuộc `frontend-engineering`.

## Expertise
- **Tailwind CSS + shadcn/ui:** theme bằng CSS variables (`--background`, `--foreground`, `--primary`, `--muted`,
  `--destructive`, `--border`, `--ring`, `--radius`…). Tailwind v4 cấu hình CSS-first (`@import "tailwindcss"`, `@theme`);
  Tailwind v3 dùng `tailwind.config.ts` — **kiểm tra phiên bản trong package.json** trước khi sửa theme.
- **shadcn/ui:** thêm component bằng `npx shadcn@latest add <component>` (sinh code vào `frontend/web/src/components/ui/`).
  Các khối dùng nhiều: `Button`, `Card`, `Badge`, `Table`, `Dialog`, `Sheet`, `DropdownMenu`, `Tabs`, `Select`,
  `Input`, `Skeleton`, `Sonner` (toast), `Form`/`Field` (tùy phiên bản shadcn — xác minh bằng CLI).
- **Mobile-first layout:** breakpoint `sm/md/lg/xl`; điều hướng dưới (bottom nav) hoặc `Sheet` trên mobile, sidebar trên `lg+`.
- **Typography tiếng Việt:** font thương hiệu Inter (subset `vietnamese`, xem docs/BRAND_GUIDELINE.md); line-height ≥ 1.5 cho
  thân văn bản vì dấu chồng (ắ, ỗ, ự) dễ bị cắt.
- **Trình bày dữ liệu tài chính:** số tiền căn phải, `tabular-nums`, định dạng `formatVND()` (`1.250.000 ₫`).
- **Hệ trạng thái:** mỗi trạng thái có màu + nhãn chữ + icon (không chỉ dựa vào màu).

## Workflow
1. **Xác định người dùng & ngữ cảnh:** OWNER/MANAGER/staff (dashboard) hay tenant (portal)? Thiết bị chính?
   Hành động quan trọng nhất trên màn hình là gì (ví dụ: "thu tiền phòng 203")?
2. **Liệt kê dữ liệu & hành động:** đọc `domain-model.md` để biết trường thật (ví dụ `invoices.status`,
   `total_amount`, `paid_amount`, `due_date`). Không thiết kế trường không tồn tại.
3. **Chọn pattern** trong [references/ui-patterns.md](references/ui-patterns.md) (room grid, invoice list, payment QR,
   meter reading entry, form, settings). Chỉ tạo pattern mới khi không pattern nào phù hợp.
4. **Phác layout mobile trước** (360–414px), rồi mở rộng `md`/`lg`. Mô tả bằng ASCII hoặc danh sách khối.
5. **Thiết kế đủ 5 trạng thái:** loading (Skeleton), empty (hướng dẫn + CTA), error (thông báo + thử lại),
   partial (dữ liệu một phần/đang đồng bộ), success.
6. **Áp tokens** — chỉ dùng biến theme/utility semantic (`bg-card`, `text-muted-foreground`, `border`), không hard-code hex.
7. **Viết copy tiếng Việt** ngắn, động từ rõ ("Tạo hóa đơn", "Ghi chỉ số", "Xác nhận đã thu").
8. **Bàn giao** cho `frontend-engineering`: cây component, props, trạng thái, hành vi responsive.
9. **Kiểm tra** theo mục Testing + nhờ `accessibility-engineering` soát contrast/focus.

## Rules
1. **Không dùng màu làm tín hiệu duy nhất** — Badge trạng thái luôn có chữ (và icon nếu có).
2. **Số tiền luôn qua `formatVND()`** từ `packages/shared/src/money.ts`; không tự `toLocaleString` rải rác. Không hiển thị số lẻ.
3. **Ngày giờ hiển thị múi `Asia/Ho_Chi_Minh`** qua helper `packages/shared/src/dates.ts`; kỳ hóa đơn hiển thị `Tháng 11/2026`.
4. **Hành động tài chính phá hủy** (void hóa đơn, đảo payment) phải qua `AlertDialog` xác nhận, nêu rõ hậu quả,
   nút chính dùng variant `destructive`, yêu cầu nhập lý do (`void_reason`).
5. **Không sửa logic trong `frontend/web/src/components/ui/`** ngoài tùy chỉnh style; biến thể nghiệp vụ đặt ở `frontend/web/src/modules/<module>/components/`.
6. **Vùng chạm ≥ 44×44px** trên mobile cho nút chính; khoảng cách giữa các nút nguy hiểm và nút thường ≥ 8px.
7. **Không hard-code màu/spacing ngoài thang Tailwind**; màu mới → thêm token vào theme, không dùng `bg-[#xxxxxx]`.
8. **Dark mode** phải hoạt động cho mọi màn hình — kiểm tra cả hai theme trước khi bàn giao.
9. **Không hiển thị dữ liệu nhạy cảm đầy đủ:** CCCD chỉ hiện `id_number_last4` (`•••• 1234`); số tài khoản đầy đủ chỉ
   trên màn hình thanh toán.

## Best Practices
### Design tokens
```css
/* frontend/web/src/app/globals.css — ví dụ token trạng thái bổ sung (cú pháp tùy Tailwind v3/v4) */
:root {
  --success: oklch(0.62 0.15 150);   --success-foreground: oklch(0.98 0 0);
  --warning: oklch(0.78 0.15 80);    --warning-foreground: oklch(0.25 0.05 80);
  --info: oklch(0.62 0.14 240);      --info-foreground: oklch(0.98 0 0);
}
.dark {
  --success: oklch(0.70 0.15 150);   --warning: oklch(0.80 0.14 80);   --info: oklch(0.70 0.13 240);
}
```
Giá trị trên là điểm khởi đầu; chạy kiểm tra contrast (≥ 4.5:1 chữ thường) trước khi chốt.

### Ngữ nghĩa trạng thái (dùng thống nhất toàn app)
| Thực thể | Trạng thái | Nhãn | Tone | Icon gợi ý (lucide) |
|---|---|---|---|---|
| invoice | `draft` | Nháp | muted | `FilePen` |
| invoice | `issued` | Chờ thanh toán | info | `Send` |
| invoice | `partially_paid` | Thanh toán một phần | warning | `CircleDashed` |
| invoice | `paid` | Đã thanh toán | success | `CircleCheck` |
| invoice | `overdue` | Quá hạn | destructive | `AlertTriangle` |
| invoice | `void` | Đã hủy | muted + gạch ngang | `Ban` |
| room | `vacant` / `occupied` / `maintenance` | Trống / Đang thuê / Bảo trì | success / info / warning | `DoorOpen` / `Users` / `Wrench` |
| payment_webhook_events.match_status | `unmatched` | Chưa khớp | warning | `HelpCircle` |

Đặt bảng ánh xạ này trong một file duy nhất `packages/shared/src/status.ts` (component như
`frontend/web/src/modules/billing/components/invoice-status-badge.tsx` chỉ đọc từ đó) — không định nghĩa lại ở từng màn hình.

### Layout dashboard
- `lg+`: sidebar cố định (Tổng quan, Phòng, Người thuê, Hợp đồng, Chỉ số, Hóa đơn, Thanh toán, Báo cáo, Cài đặt) +
  header có chủ nhà switcher (``) + vùng nội dung `max-w-screen-2xl`.
- Mobile: header gọn + bottom nav 4–5 mục (Tổng quan, Phòng, Hóa đơn, Thu tiền, Thêm) — mục còn lại trong `Sheet`.
- Trang tổng quan: hàng KPI (Tổng phải thu tháng này, Đã thu, Còn nợ, Phòng trống) → danh sách việc cần làm
  (phòng chưa ghi chỉ số, hóa đơn quá hạn, giao dịch chưa khớp) → biểu đồ (dùng skill `dataviz` nếu có).

### Bảng dữ liệu
- Desktop: `Table` với cột số căn phải, header dính (`sticky top-0`), phân trang hoặc "Tải thêm".
- Mobile: chuyển thành danh sách Card (mỗi hàng = 1 card: mã phòng, tên người thuê, số tiền, badge trạng thái).
- Bộ lọc thường dùng đặt sẵn dạng chip (Tất cả / Chưa thu / Quá hạn); lọc nâng cao trong `Sheet`.

### Form UX
- Một cột trên mobile; nhóm trường theo khối có tiêu đề ("Thông tin phòng", "Giá & dịch vụ").
- Ô tiền: `inputMode="numeric"`, hiển thị phân cách nghìn khi gõ, hậu tố `₫`, giá trị gửi lên là số nguyên.
- Ô chỉ số điện nước: hiển thị chỉ số kỳ trước ngay cạnh, tính tiêu thụ realtime, cảnh báo khi < kỳ trước hoặc tăng
  bất thường (> 3× trung bình) — cảnh báo, không chặn (trừ `current_value < previous_value` không có `meter_reset`).
- Lỗi hiển thị dưới trường, tiếng Việt, nói cách sửa ("Số điện thoại phải có 10 chữ số").
- Nút submit hiển thị trạng thái đang xử lý và bị khóa để tránh gửi đôi (quan trọng với thanh toán).

### Định dạng hiển thị
| Dữ liệu | Hiển thị |
|---|---|
| Tiền | `1.250.000 ₫`; số âm `−50.000 ₫`; 0 → `0 ₫` |
| Ngày | `07/12/2026`; ngày giờ `07/12/2026 14:30` |
| Kỳ | `Tháng 12/2026` |
| Chỉ số | `1.234,5 kWh` (dấu phẩy thập phân theo `vi-VN`) |
| SĐT | `0912 345 678` |
| Tương đối | "3 ngày trước", "Còn 2 ngày đến hạn" — kèm ngày tuyệt đối trong `title`/tooltip |

## Error Prevention
| Lỗi thường gặp | Phòng tránh |
|---|---|
| Dấu tiếng Việt bị cắt ở Badge/Button chiều cao cố định | Không dùng `leading-none` với chữ có dấu; test chuỗi "Quá hạn – Ưu tiên" |
| Font không tải subset tiếng Việt → fallback lệch | `next/font` khai báo `subsets: ['latin', 'vietnamese']` (Inter hỗ trợ) |
| Màu trạng thái không đồng nhất giữa các trang | Một nguồn ánh xạ status → tone duy nhất |
| Bảng tràn ngang trên mobile | Card list < `md`, hoặc `overflow-x-auto` chỉ cho bảng |
| Dark mode mất contrast của `warning` | Định nghĩa lại token trong `.dark` và đo contrast |
| Empty state trống trơn | Luôn có tiêu đề + mô tả + CTA ("Chưa có phòng nào — Thêm phòng đầu tiên") |
| Toast là nơi duy nhất báo lỗi | Lỗi form phải hiển thị inline; toast chỉ là bổ sung |
| Hiển thị `paid_amount` nhưng quên còn nợ | Luôn hiển thị bộ ba: Tổng – Đã thu – Còn lại |

## Testing
1. **Responsive:** xem ở 360px, 768px, 1280px (Playwright `page.setViewportSize` hoặc DevTools). Không có scroll ngang ở body.
2. **Theme:** chụp light + dark; kiểm tra contrast bằng axe (xem `accessibility-engineering`).
3. **Trạng thái:** mỗi màn hình có story/fixture cho loading, empty, error, dữ liệu dài (tên người thuê 40 ký tự,
   số tiền 999.999.999 ₫), dữ liệu nhiều (200 phòng).
4. **Copy:** đọc lại mọi chuỗi tiếng Việt — đúng dấu, nhất quán thuật ngữ (Người thuê, không lẫn "Khách thuê").
5. **Visual regression (tùy chọn):** `expect(page).toHaveScreenshot()` của Playwright cho màn hình QR thanh toán và
   danh sách hóa đơn — xem `testing-automation`.
6. Nếu có skill `browser-automation`, mở trang thật và chụp màn hình thay vì chỉ đọc code.

## Project Integration
- Tokens: `frontend/web/src/app/globals.css`; font: `frontend/web/src/app/layout.tsx` qua `next/font/google`.
- Component nghiệp vụ dùng chung: `frontend/web/src/components/` (ví dụ `money.tsx`, `status-badge.tsx`, `empty-state.tsx`,
  `page-header.tsx`); theo module: `frontend/web/src/modules/<module>/components/`.
- Helper định dạng: `packages/shared/src/money.ts` (`formatVND`), `packages/shared/src/dates.ts` — thiết kế dựa vào chúng, không tạo helper song song.
- Phối hợp: `frontend-engineering` hiện thực; `accessibility-engineering` kiểm tra; `performance-optimization` cho ảnh/font;
  `qr-code-engineering` cho kích thước/khung QR; `payment-integration` cho nội dung hiển thị trên màn hình thanh toán.

## References
- [references/ui-patterns.md](references/ui-patterns.md) — pattern từng màn hình: room grid, invoice list/detail,
  payment QR, meter reading entry, tenant portal, onboarding.
