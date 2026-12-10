# UI Patterns — SmartHost AI

Mỗi pattern: mục tiêu, bố cục mobile → desktop, trạng thái, lưu ý. Trường dữ liệu theo `domain-model.md`.

## 1. Room Grid (Sơ đồ phòng) — `/rooms`
**Mục tiêu:** nhìn nhanh tình trạng mọi phòng theo tòa/tầng, nhảy vào hành động (ghi chỉ số, xem hóa đơn).
```
Mobile                              Desktop (lg+)
┌───────────────────────────┐       ┌─ Tòa A ▾ ─ [Tầng: Tất cả ▾] ─ [Tìm phòng…] ─ [+ Thêm phòng] ┐
│ Tòa A ▾        [Lọc]      │       │ Tầng 1                                                      │
│ [Tất cả][Trống][Nợ tiền]  │       │ ┌─101─┐ ┌─102─┐ ┌─103─┐ ┌─104─┐ ┌─105─┐ ┌─106─┐              │
│ Tầng 1                    │       │ │Đang │ │Trống│ │Đang │ │Bảo  │ │Đang │ │Đang │              │
│ ┌──101──┐ ┌──102──┐       │       │ │thuê │ │     │ │thuê │ │trì  │ │thuê │ │thuê │              │
│ │●Đang  │ │○Trống │       │       │ │Nợ 1,2tr│     │ │     │ │     │ │     │ │     │              │
│ │ thuê  │ │       │       │       │ └─────┘ └─────┘ └─────┘ └─────┘ └─────┘ └─────┘              │
│ │Nợ 1,2tr│ │       │       │       └─────────────────────────────────────────────────────────────┘
│ └───────┘ └───────┘       │
```
- Ô phòng: `rooms.code`, badge `rooms.status` (chữ + icon), dòng phụ: tên người thuê chính / số nợ còn lại.
- Grid: `grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6`; ô là `<a>`/`<button>` toàn khối.
- Chạm ô → trang chi tiết phòng (tab: Hợp đồng, Chỉ số, Hóa đơn, Người ở).
- Empty: "Tòa này chưa có phòng" + CTA "Thêm phòng" + "Nhập từ Excel" (nếu có).
- > 100 phòng: nhóm theo tầng, có thể thu gọn; tìm kiếm theo mã phòng.

## 2. Invoice List (Danh sách hóa đơn) — `/invoices`
**Mục tiêu:** biết kỳ này đã thu bao nhiêu, ai còn nợ, thao tác hàng loạt (phát hành, gửi nhắc).
- Header: chọn kỳ (`period`, mặc định tháng hiện tại) + nút "Tạo hóa đơn tháng".
- Thanh tóm tắt 3 số: **Tổng phải thu · Đã thu · Còn lại** (+ thanh tiến độ, có nhãn %).
- Chip lọc: Tất cả · Nháp · Chờ thanh toán · Một phần · Quá hạn · Đã thanh toán.
- Desktop cột: Số HĐ (`invoice_no`) · Phòng · Người thuê · Tổng · Đã thu · Còn lại · Hạn (`due_date`) · Trạng thái · ⋯
- Mobile card: dòng 1 `Phòng 203 · HĐ-2026-12-0042`; dòng 2 tên người thuê; dòng 3 `Còn 850.000 ₫` đậm + badge; dòng 4 hạn.
- Chọn nhiều (checkbox) → thanh hành động dính đáy: "Phát hành (n)", "Gửi nhắc (n)". Không cho chọn `void` để phát hành.
- Quá hạn sắp lên đầu khi lọc "Chưa thu".

## 3. Invoice Detail — `/invoices/[id]`
- Khối đầu: badge trạng thái, kỳ, phòng, người thuê, hạn.
- Bảng `invoice_items`: Mô tả · SL · Đơn giá · Thành tiền; dòng điện/nước ghi `Chỉ số 1.230 → 1.315 (85 kWh)`.
- Tổng kết căn phải: Tạm tính, Giảm trừ, **Tổng**, Đã thu, **Còn lại** (lớn nhất).
- Lịch sử thanh toán (`payments`): thời gian, phương thức, số tiền, người ghi nhận, liên kết giao dịch ngân hàng.
- Hành động: "Hiện QR thu tiền", "Ghi nhận tiền mặt", "Gửi cho người thuê", "In/PDF", ⋯ "Hủy hóa đơn" (destructive,
  chỉ khi `paid_amount = 0`; khi đã có tiền → nút disabled + giải thích "Cần đảo các khoản đã thu trước").

## 4. Payment QR Screen — `/invoices/[id]/pay` và portal `/(portal)/invoices/[id]`
**Mục tiêu:** người thuê quét QR trả đúng số tiền, đúng nội dung; chủ trọ thấy trạng thái cập nhật.
```
┌──────────────────────────────┐
│  Thanh toán hóa đơn T12/2026 │
│  Phòng 203                   │
│  ┌────────────────────────┐  │
│  │        [ QR ]          │  │  ← tối thiểu 240×240 CSS px, nền trắng, quiet zone (kể cả dark mode)
│  └────────────────────────┘  │
│  Số tiền     850.000 ₫  [Sao chép] │
│  Nội dung    SH7K2Q9MXA     [Sao chép] │  ← font mono, chữ lớn, không xuống dòng
│  Ngân hàng   Vietcombank         │
│  Số TK       0123456789  [Sao chép] │
│  Chủ TK      NGUYEN VAN A        │
│  ⏳ Đang chờ thanh toán…         │  ← vùng aria-live (xem accessibility-engineering)
│  [Tải ảnh QR]                    │
└──────────────────────────────┘
```
- Số tiền mặc định = phần còn lại (`total_amount - paid_amount`); ghi chú rõ "Chuyển đúng nội dung để tự động xác nhận".
- Trạng thái chuyển: Đang chờ → "Đã nhận 850.000 ₫ lúc 14:32" (success) hoặc "Đã nhận 500.000 ₫ — còn 350.000 ₫" (warning)
  và QR tự cập nhật số tiền còn lại.
- QR luôn trên nền trắng + viền quiet zone kể cả dark mode (chi tiết render: `qr-code-engineering`).
- Không hiển thị trang này cho hóa đơn `draft`/`void`/`paid` — hiển thị thông báo tương ứng.

## 5. Meter Reading Entry (Ghi chỉ số) — `/meter-readings?period=2026-12`
**Mục tiêu:** đi từng phòng ghi điện nước thật nhanh trên điện thoại, có thể chụp ảnh để OCR.
- Danh sách phòng của tòa, mỗi hàng: mã phòng · ô Điện · ô Nước · trạng thái (✓ đã ghi / chưa ghi).
- Chế độ "Ghi lần lượt": một phòng một màn hình, nút "Lưu & phòng tiếp" lớn ở đáy, bàn phím số tự mở.
- Mỗi ô hiển thị kỳ trước (`previous_value`) và tiêu thụ tính ngay; cảnh báo vàng nếu bất thường, lỗi đỏ nếu nhỏ hơn kỳ trước.
- Nút 📷 "Chụp đồng hồ": sau OCR, điền giá trị vào ô kèm nhãn "Từ ảnh — độ tin cậy 92%" và yêu cầu người dùng
  xác nhận (`confirmed_by`); độ tin cậy thấp → ô viền vàng, bắt buộc kiểm tra (luồng OCR: `ocr-engineering`).
- Thanh tiến độ "18/24 phòng đã ghi"; lưu nháp được, không mất dữ liệu khi mất mạng ngắn (giữ state trong form).

## 6. Tenant Portal — `/(portal)`
- Trang chủ: hóa đơn cần thanh toán (card lớn với nút "Thanh toán"), hợp đồng hiện tại, thông báo.
- Chỉ hiển thị dữ liệu của chính tenant; không có điều hướng sang dữ liệu khác.
- Ngôn ngữ thân thiện, không dùng thuật ngữ nội bộ (`partially_paid` → "Đã trả một phần").

## 7. Onboarding chủ trọ (lần đầu)
Checklist 4 bước có tiến độ: Tạo tòa nhà → Thêm phòng → Thiết lập dịch vụ & giá điện nước → Thêm tài khoản ngân hàng nhận tiền.
Mỗi bước có thể bỏ qua và quay lại; dashboard hiển thị checklist cho tới khi xong (logic gói/onboarding: `saas-architecture`).

## 8. Settings
Tabs: Tổ chức · Thành viên & quyền · Dịch vụ & đơn giá · Tài khoản ngân hàng · Gói dịch vụ · Nhật ký hoạt động.
Mỗi form lưu riêng, nút "Lưu" chỉ bật khi có thay đổi, thông báo "Đã lưu" inline.
