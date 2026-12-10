# WCAG 2.2 AA Checklist — SmartHost AI

Đánh dấu cho mỗi màn hình mới/đổi lớn. Số trong ngoặc là mã tiêu chí WCAG.

## Toàn cục
- [ ] `<html lang="vi">` (3.1.1); đoạn ngôn ngữ khác có `lang` (3.1.2)
- [ ] `<title>` mô tả trang, dạng "Hóa đơn T12/2026 · Nhà trọ An Bình · SmartHost" (2.4.2)
- [ ] Skip link tới `<main>` (2.4.1); landmark `header/nav/main` đầy đủ (1.3.1)
- [ ] Đúng một `h1`, heading không nhảy cấp (1.3.1, 2.4.6)
- [ ] Điều hướng & vị trí "Trợ giúp" nhất quán giữa các trang (3.2.3, 3.2.6)
- [ ] Reflow ở 320px, zoom 200% không mất chức năng (1.4.4, 1.4.10)
- [ ] Text spacing tăng (line-height 1.5, letter-spacing 0.12em) không cắt chữ có dấu (1.4.12)

## Bàn phím & focus
- [ ] Mọi chức năng dùng được bằng bàn phím (2.1.1), không bẫy focus ngoài dialog (2.1.2)
- [ ] Thứ tự focus hợp lý (2.4.3); focus luôn nhìn thấy (2.4.7)
- [ ] Phần tử đang focus không bị header/bottom nav dính che (2.4.11)
- [ ] Không phím tắt một ký tự gây hành động ngoài ý muốn (2.1.4)

## Màu & hiển thị
- [ ] Contrast chữ ≥ 4.5:1, chữ lớn ≥ 3:1 (1.4.3) — light & dark
- [ ] Viền input, focus ring, icon trạng thái ≥ 3:1 (1.4.11)
- [ ] Không dùng màu là cách duy nhất truyền thông tin (1.4.1) — badge trạng thái có chữ
- [ ] Nội dung hover/focus (tooltip) có thể đóng bằng Esc, không biến mất khi rê chuột vào (1.4.13)

## Form
- [ ] Mỗi trường có label hiển thị, liên kết đúng (1.3.1, 3.3.2, 2.5.3 tên truy cập chứa chữ hiển thị)
- [ ] `autocomplete` phù hợp cho tên, SĐT, email, OTP (1.3.5)
- [ ] Lỗi được nhận diện bằng chữ, gắn với trường, có gợi ý sửa (3.3.1, 3.3.3)
- [ ] Hành động tài chính (void hóa đơn, đảo thanh toán, xóa thành viên) có bước xác nhận/có thể đảo ngược (3.3.4)
- [ ] Không bắt nhập lại thông tin đã cung cấp trong cùng quy trình (3.3.7)
- [ ] Đăng nhập không yêu cầu giải đố nhận thức; cho phép dán mật khẩu/OTP (3.3.8)

## Nội dung động
- [ ] Cập nhật trạng thái (đã lưu, đã thanh toán, OCR xong, đã sao chép) đọc qua `aria-live`/`role="status"` (4.1.3)
- [ ] Lỗi chặn thao tác dùng `role="alert"` (4.1.3)
- [ ] Giới hạn thời gian (phiên, QR) có cảnh báo và cho gia hạn (2.2.1)
- [ ] Không có nội dung nhấp nháy > 3 lần/giây (2.3.1); animation tôn trọng `prefers-reduced-motion`

## Thành phần cụ thể
- [ ] Dialog/AlertDialog/Sheet có tiêu đề + mô tả; focus đầu tiên hợp lý; trả focus khi đóng
- [ ] Nút icon có `aria-label` tiếng Việt (4.1.2)
- [ ] Target ≥ 24×24 CSS px hoặc đủ khoảng cách (2.5.8); hành động chính mobile ≥ 44×44
- [ ] Kéo-thả có phương án thay thế bằng nút (2.5.7)
- [ ] Bảng có `caption`, `th scope`, cột sắp xếp có `aria-sort`
- [ ] Ảnh có `alt` mô tả; ảnh trang trí `alt=""` (1.1.1)
- [ ] QR thanh toán: thông tin chuyển khoản có dạng chữ, sao chép được (1.1.1)
- [ ] Biểu đồ có bảng dữ liệu hoặc tóm tắt bằng chữ (1.1.1)
- [ ] Ảnh đồng hồ/CCCD tải lên: input file có label, thông báo kết quả upload/OCR bằng chữ

## Màn hình ưu tiên kiểm tra
Đăng nhập · Dashboard tổng quan · Sơ đồ phòng · Ghi chỉ số · Danh sách hóa đơn · Chi tiết hóa đơn ·
Thanh toán QR · Portal tenant · Cài đặt thành viên & quyền.
