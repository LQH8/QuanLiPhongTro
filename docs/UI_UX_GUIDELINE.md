# UI/UX GUIDELINE — SmartHost AI

> **Cập nhật 2026-12-08 — UI v3 "quen như app Việt":** hệ thiết kế hiện hành ở [DESIGN.md](../DESIGN.md) và [design/UI_V3_BRIEF.md](design/UI_V3_BRIEF.md). Các mục dưới đây mô tả phong cách cũ ("trang tạp chí": nhãn mono in hoa, con dấu tròn, dấu góc, góc vuông); khi mâu thuẫn, DESIGN.md thắng.

> Phiên bản 1.0 · 2026-12-07. Nguồn token: `packages/config/src/design-tokens.ts` (dùng chung web + mobile).

## 1. Định hướng
Modern SaaS, tối giản, chuyên nghiệp, cao cấp. Dashboard sạch, nhất quán, dễ dùng cho chủ nhà trên điện thoại lẫn máy tính.
**Không:** quá nhiều màu, gradient trang trí, phong cách hoạt hình, component mặc định để nguyên không tinh chỉnh.

## 2. Màu sắc
Bảng màu chính thức, tỷ lệ sử dụng và quy tắc nằm **duy nhất** ở [BRAND_GUIDELINE.md](BRAND_GUIDELINE.md) §2–§3
(navy `#142B4A` nhận diện · blue `#2563EB` chỉ cho hành động · nền `#F5F7FA` · surface `#FFFFFF` · chữ `#1E293B`/`#64748B` ·
viền `#E2E8F0` · success `#16A34A` · warning `#D97706` · error `#DC2626` · info `#2563EB`). Không lặp lại giá trị màu ở tài liệu khác.
Mỗi màu semantic có bản `*Soft` (nền badge) và `*Strong` (chữ trên nền soft — đạt contrast 4.5:1, WCAG AA).

### Quy tắc trạng thái
Mỗi trạng thái hiển thị **nhãn tiếng Việt + tone** từ `packages/shared/src/status.ts` (`ROOM_STATUS`, `INVOICE_STATUS`,
`CONTRACT_STATUS`, `MAINTENANCE_STATUS`…). Không bao giờ dùng màu một mình; không định nghĩa lại nhãn ở từng màn hình.
| Tone | Màu |
|---|---|
| neutral | gray | 
| info | royal |
| success | green |
| warning | amber |
| danger | red |

## 3. Typography
- Font: **Be Vietnam Pro** + **JetBrains Mono** (nhãn) trên cả Web và Mobile. Web: `next/font/google`; mobile: `@expo-google-fonts/be-vietnam-pro`, `@expo-google-fonts/jetbrains-mono`
  (khai báo duy nhất ở `frontend/mobile/src/theme/fonts.ts`). Chi tiết: [BRAND_GUIDELINE.md](BRAND_GUIDELINE.md) §4.
- Thang chữ (px): 12 · 14 · 16 · 18 · 20 · 24 · 30 · 36 · 48. Body 14–16, line-height 1.5; tiêu đề 1.2–1.35.
- Trọng lượng: 400 thường, 500 nhãn, 600 tiêu đề phụ, 700 tiêu đề chính/KPI.
- Số tiền và cột số dùng `tabular-nums`; tiền luôn qua `formatVND()` (`1.500.000 ₫`), ngày qua `formatDate()` (`07/12/2026`).

## 4. Spacing, radius, layout
- Spacing bước 4px: 4, 8, 12, 16, 20, 24, 32, 40, 48, 64. Khoảng cách nhóm dùng `gap`, không margin lẻ.
- Radius: sm 6 · md 8 (input, nút) · lg 12 (card) · xl 16 (modal, sheet mobile).
- Web dashboard: sidebar 256px (thu gọn 72px), header 64px, nội dung max 1440px, lưới KPI 4 cột → 2 → 1.
- Breakpoint web: < 640 mobile, 640–1024 tablet, ≥ 1024 desktop. Bảng dài chuyển thành danh sách card trên mobile.

## 5. Bộ component
| Component | Web (frontend/web/src/components/ui) | Mobile (frontend/mobile/src/components) | Ghi chú |
|---|---|---|---|
| Button | variants: primary, secondary, outline, ghost, danger, link; size sm/md/lg/icon; trạng thái loading | Pressable có feedback, min 44×44 | Nút phá hủy luôn có xác nhận |
| Input / Textarea / Select | label + mô tả + lỗi, prefix/suffix (₫, kWh) | TextInput có label, lỗi dưới trường | Lỗi tiếng Việt từ Zod |
| Card | header/content/footer | Card bo 12, đổ bóng nhẹ | |
| Table | sort, phân trang, hàng rỗng, sticky header | List + item card | |
| Modal / Dialog / Sheet | Radix Dialog, focus trap | Bottom sheet / modal screen | |
| Dropdown menu | Radix Dropdown | Action sheet | |
| Toast | Sonner | Toast/Snackbar | Kết quả `ActionResult` |
| Skeleton | theo hình dạng nội dung | Skeleton block | |
| Empty state | icon + tiêu đề + mô tả + hành động chính | như web | |
| Error state | thông báo + nút thử lại | như web | |
| Badge / StatusBadge | label + tone | như web | |
| KPI tile, Chart | Recharts (đường doanh thu, cột lấp đầy) | thẻ số liệu | |
| Demo banner | luôn hiện khi `DATA_MODE=demo` | như web | "Dữ liệu mẫu — không lưu thay đổi" |

## 6. Trạng thái màn hình
Mọi màn hình dữ liệu phải có đủ: **loading** (skeleton), **empty** (giải thích + hành động), **error** (lý do + thử lại),
**success**. Thao tác ghi: nút loading, chặn bấm lặp, toast kết quả, cập nhật lại dữ liệu.

## 7. Mobile App (native, không thu nhỏ web)
- Bottom tab: Trang chủ · Hóa đơn · Quét QR · Sửa chữa · Tài khoản.
- Vùng chạm ≥ 44pt, tôn trọng safe area, hỗ trợ dark mode, pull-to-refresh, haptics nhẹ khi thành công.
- Màn thanh toán: QR lớn, số tiền còn lại, nội dung chuyển khoản có nút sao chép, trạng thái cập nhật.
- Không có nút giả: chức năng chưa kết nối phải ẩn hoặc báo rõ "chưa cấu hình".

## 8. Accessibility
WCAG 2.2 AA: điều hướng bàn phím, focus ring `focusRing`, `aria-live` cho trạng thái thanh toán, nhãn cho mọi input/icon button,
không truyền đạt thông tin chỉ bằng màu. Chi tiết: skill `accessibility-engineering`.

## 9. Văn phong tiếng Việt
- Ngắn, rõ, xưng "bạn"; động từ chỉ hành động: "Tạo hóa đơn", "Ghi nhận thanh toán", "Gửi yêu cầu".
- Thông báo lỗi nói rõ chuyện gì và cách sửa: "Chỉ số mới phải lớn hơn hoặc bằng chỉ số cũ".
- Dùng đúng thuật ngữ: khu nhà trọ, tòa nhà, phòng, người thuê, hợp đồng, hóa đơn, công nợ, tiền cọc.
- Định dạng: tiền `1.500.000 ₫`, ngày `dd/MM/yyyy`, kỳ `Tháng 12/2026`.
