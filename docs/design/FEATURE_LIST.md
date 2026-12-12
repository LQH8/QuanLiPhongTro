# Homi — Danh sách tính năng & màn hình (để thiết kế giao diện)

Homi: quản lý nhà trọ. **Web** cho chủ nhà, nhân viên, quản trị viên, và cổng người thuê. **App điện thoại** cho người thuê.
Màu chính: xanh ngọc `#0D9488`. Logo: chữ H (hai cột tường + mái nhà + ô cửa sổ). Chữ tiếng Việt, ít chữ, nút lớn.

Ký hiệu trạng thái: ✅ đã có trong code · 🟡 đã code, chưa chạy thật · ⬜ chưa làm (vẫn có thể thiết kế trước).

---

## 1. Màn hình chung (ai cũng thấy)

| Màn hình | Nội dung chính | |
|---|---|---|
| Trang giới thiệu (landing) | Tên + khẩu hiệu, 3–4 lợi ích (thu tiền QR tự động, quản lý phòng, app cho người thuê, trợ lý AI), bảng giá gói, nút "Dùng thử" / "Đăng nhập" | ✅ |
| Đăng nhập | Email, mật khẩu, "Quên mật khẩu", link đăng ký. Bản demo: chọn vai trò (Chủ nhà / Quản lý / Người thuê / Quản trị) | ✅ |
| Đăng ký chủ nhà | Họ tên, email, số điện thoại, mật khẩu, đồng ý điều khoản | ✅ |
| Quên mật khẩu | Nhập email → thông báo đã gửi link | ✅ |
| Khởi tạo lần đầu (onboarding) | Các bước: tạo khu trọ → thêm tòa/tầng/phòng → bảng giá điện nước, dịch vụ → tài khoản nhận tiền | ✅ |
| Trang phòng qua mã QR (`/r/...`) | Quét QR dán ở phòng → xem thông tin phòng / báo hỏng | ✅ |
| Banner "Dữ liệu mẫu" | Dải màu trên cùng khi chạy demo | ✅ |

---

## 2. Web — Chủ nhà / Quản lý / Nhân viên

Khung chung: thanh bên trái chia nhóm (**Hằng tháng · Nhà & khách · Quản lý**), góc phải có tên người dùng, nút sáng/tối.
Trên điện thoại: thanh tab dưới (Tổng quan, Hóa đơn, Phòng, Sửa chữa, Thêm).
Quyền: Quản lý không thấy Nhân viên và Gói dịch vụ; Nhân viên chỉ thấy tòa nhà được giao.

### Tổng quan ✅
- Thẻ số liệu: tổng phòng / đang thuê / trống, tiền đã thu tháng này, tiền còn nợ, tỷ lệ đã thu
- Sơ đồ phòng (ô màu theo trạng thái: trống, đang thuê, đã cọc, bảo trì)
- Việc cần làm: hóa đơn quá hạn, hợp đồng sắp hết hạn, yêu cầu sửa chữa mới
- Biểu đồ doanh thu 6–12 tháng; hoạt động gần đây
- Việc nhanh: Thêm phòng, Ghi điện nước, Lập hóa đơn

### Hằng tháng
| Màn hình | Nội dung chính | |
|---|---|---|
| **Điện nước** | Chọn kỳ (tháng), tab Điện / Nước; bảng phòng: chỉ số cũ → nhập chỉ số mới → số dùng; thanh tiến độ "đã ghi x/y phòng"; cảnh báo số bất thường | ✅ |
| Chụp đồng hồ (OCR) | Nút camera cạnh ô nhập → chụp → máy gợi ý số + độ tin cậy → người dùng xác nhận | ⬜ |
| **Hóa đơn – danh sách** | Thẻ Còn phải thu / Đã thu; lọc theo trạng thái (Nháp, Đã phát hành, Trả một phần, Đã thanh toán, Quá hạn, Đã hủy), theo kỳ, tìm phòng/tên; nút "Lập hóa đơn tháng" | ✅ |
| **Hóa đơn – chi tiết** | Số hóa đơn, phòng, người thuê, kỳ, hạn đóng; bảng khoản (tiền phòng, điện, nước, dịch vụ, giảm giá); tổng / đã trả / còn nợ; **mã VietQR**; lịch sử thanh toán; nút Phát hành, Ghi tiền mặt, Hủy (có lý do), In / Gửi | ✅ |
| **Thu tiền** | Danh sách khoản đã thu (chuyển khoản tự khớp qua SePay / tiền mặt), dấu "Đã xác minh ngân hàng"; giao dịch chưa khớp → ghép tay; đảo giao dịch (có lý do) | ✅ |

### Nhà & khách
| Màn hình | Nội dung chính | |
|---|---|---|
| **Phòng – danh sách** | Chuyển kiểu xem lưới / bảng; lọc trạng thái, tòa, tầng; mỗi phòng: mã, giá, người ở, tiền nợ, ngày hết hợp đồng | ✅ |
| **Phòng – chi tiết** | Thông tin, tiện nghi, giá thuê/cọc, người đang ở, hợp đồng hiện tại, lịch sử hóa đơn, chỉ số điện nước, sửa chữa; in mã QR phòng | ✅ |
| **Khách thuê** | Danh sách (tên, phòng, SĐT, còn nợ); thêm/sửa khách; CCCD chỉ hiện 4 số cuối, ảnh CCCD lưu kín, cần đồng ý lưu thông tin | ✅ |
| **Hợp đồng** | Lọc Nháp / Hiệu lực / Hết hạn / Đã chấm dứt; tạo hợp đồng (phòng, người thuê chính + người ở cùng, ngày bắt đầu/kết thúc, giá, cọc, ngày chốt tiền); dòng thời gian hợp đồng; gia hạn, chấm dứt | ✅ |
| **Sửa chữa** | Danh sách yêu cầu (tiêu đề, phòng, mức ưu tiên, trạng thái, người xử lý, ảnh); giao việc cho nhân viên, đổi trạng thái, ghi chi phí | ✅ |

### Quản lý
| Màn hình | Nội dung chính | |
|---|---|---|
| **Khu nhà trọ** | Danh sách khu (địa chỉ, số tòa/phòng, tỷ lệ lấp đầy); thêm/sửa/lưu trữ | ✅ |
| **Tòa nhà** | Lọc theo khu; tòa → tầng → phòng | ✅ |
| **Nhân viên** | Mời qua email (vai trò Quản lý / Nhân viên), giao tòa nhà, khóa tài khoản | ✅ |
| **Báo cáo** | Doanh thu đã thu, tổng phát sinh, tỷ lệ thu, tỷ lệ lấp đầy; biểu đồ theo tháng; công nợ theo phòng; xuất file | ✅ |
| **Trợ lý AI** | Khung chat; câu gợi ý (Tóm tắt tháng này, Ai còn nợ tiền, Phòng nào trống, Hợp đồng sắp hết hạn, Soạn tin nhắc đóng tiền, Doanh thu 6 tháng); trạng thái "Đang xem hóa đơn…"; nút sao chép câu trả lời; dòng nhắc "chỉ đọc dữ liệu" | 🟡 |
| **Gói dịch vụ** | Gói hiện tại, hạn dùng; hạn mức đã dùng (khu trọ, phòng, nhân viên, lượt AI); so sánh và nâng cấp gói | ✅ |
| **Cài đặt** | Bảng giá điện nước (giá cố định / bậc thang), dịch vụ (wifi, rác, gửi xe…), tài khoản ngân hàng nhận tiền, cài đặt SePay, hồ sơ xác minh chủ nhà, bật/tắt "Giảm hiệu ứng chuyển động" | ✅ |
| Thông báo | Chuông thông báo: hóa đơn đã thanh toán, yêu cầu sửa chữa mới, hợp đồng sắp hết hạn | ✅ |

---

## 3. Web — Cổng người thuê (`/portal`)

| Màn hình | Nội dung chính | |
|---|---|---|
| **Tổng quan** | Hóa đơn tháng này (số tiền lớn, hạn đóng, nút "Thanh toán QR"); lối tắt; điện nước gần nhất; yêu cầu sửa chữa đang mở | ✅ |
| **Hóa đơn** + chi tiết | Danh sách theo tháng; chi tiết từng khoản; **mã VietQR** + nội dung chuyển khoản; trạng thái tự cập nhật khi tiền về | ✅ |
| **Sửa chữa** | Danh sách đã gửi + trạng thái; form gửi mới (loại sự cố, mô tả, ảnh, mức độ) | ✅ |
| **Thông báo** | Danh sách, đánh dấu đã đọc | ✅ |
| **Trợ lý Homi** | Chat; câu gợi ý (Tháng này đóng bao nhiêu, Giải thích hóa đơn, Hạn đóng tiền, Trả QR thế nào, Viết yêu cầu sửa) | 🟡 |
| Phòng của tôi · Hợp đồng · Lịch sử trả tiền · Điện nước · Tài khoản | Xem thông tin; đổi mật khẩu, hồ sơ | ✅ |

---

## 4. App điện thoại — Người thuê

Thanh tab dưới: **Trang chủ · Hóa đơn · Quét QR · Sửa chữa · Tài khoản**.

| Màn hình | Nội dung chính | |
|---|---|---|
| Mở app / giới thiệu | Logo chạy hiệu ứng; 3 trang giới thiệu (trả tiền QR, báo hỏng, theo dõi điện nước) | ✅ |
| Đăng nhập / Đăng ký | Email + mật khẩu; bản demo vào thẳng | ✅ |
| **Trang chủ** | Lời chào; thẻ hóa đơn tháng (số tiền lớn, hạn đóng, nút "Thanh toán bằng QR"); thẻ **"Hỏi Trợ lý Homi"**; 6 lối tắt (Hóa đơn, Báo sửa, Hợp đồng, Điện nước, Thông báo, Lịch sử trả) có chấm đỏ đếm số mới; điện nước tháng này | ✅ |
| **Hóa đơn** | Danh sách theo tháng + trạng thái | ✅ |
| Chi tiết hóa đơn | Từng khoản, tổng, đã trả, còn nợ | ✅ |
| **Thanh toán** | Mã VietQR lớn, số tiền, nội dung chuyển khoản (nút chép), lưu ảnh QR; màn "Đã thanh toán" có hiệu ứng mừng + rung | ✅ |
| **Quét QR** | Camera quét QR ở phòng; xin quyền camera; kết quả quét | ✅ |
| **Sửa chữa** | Danh sách yêu cầu + trạng thái | ✅ |
| Gửi yêu cầu sửa chữa | 6 ô loại sự cố (Điện, Nước, Thiết bị, Nội thất, Wi-Fi, Khác), tiêu đề, mô tả, tối đa 3 ảnh, mức độ | ✅ |
| **Trợ lý Homi** | Chat; câu gợi ý; "Đang xem dữ liệu…"; dòng nhắc "chỉ đọc dữ liệu" | 🟡 |
| Phòng · Hợp đồng · Điện nước · Lịch sử giao dịch · Thông báo | Xem thông tin | ✅ |
| **Tài khoản** + Hồ sơ | Thông tin cá nhân, giao diện sáng/tối, giảm hiệu ứng, đăng xuất | ✅ |
| Nhận thông báo đẩy | Hóa đơn mới, nhắc hạn đóng, đã nhận tiền, sửa chữa xong | ⬜ |

---

## 5. Web — Quản trị nền tảng (Super Admin)

| Màn hình | Nội dung chính | |
|---|---|---|
| **Tổng quan** | Số chủ nhà, khu trọ/phòng, người thuê, tiền phòng tháng này; biểu đồ tăng trưởng | ✅ |
| **Chủ nhà** · **Tài khoản** | Danh sách, gói đang dùng, tạm khóa / mở khóa | ✅ |
| **Xác minh** | Hồ sơ chờ duyệt (giấy tờ ở kho riêng tư), Duyệt / Từ chối có lý do | ✅ |
| **Gói dịch vụ** | Tạo/sửa gói: giá, hạn mức khu/phòng/nhân viên/lượt AI | ✅ |
| **Giao dịch** · **Báo cáo** | Giao dịch toàn hệ thống, doanh thu nền tảng | ✅ |
| **Nhật ký hệ thống** | Ai làm gì, lúc nào (không hiện dữ liệu nhạy cảm) | ✅ |
| **Cài đặt** | Cấu hình chung, trạng thái AI | ✅ |

---

## 6. Trạng thái cần thiết kế cho mọi màn hình

- **Đang tải** (khung xương), **trống** (hình minh họa + 1 nút hành động), **lỗi** (thông báo + "Thử lại"), **không có quyền**
- Thông báo nhỏ (toast) khi lưu thành công / thất bại; hộp xác nhận trước khi hủy hóa đơn, chấm dứt hợp đồng, đảo giao dịch
- Nhãn trạng thái luôn có **chữ + màu** (không chỉ màu): phòng, hóa đơn, hợp đồng, sửa chữa
- Chế độ sáng / tối; giao diện điện thoại cho web (thanh tab dưới)
- Hiệu ứng: số tiền chạy, dấu "Đã xác minh", chuyển màn nhẹ; tắt được bằng "Giảm hiệu ứng chuyển động"
