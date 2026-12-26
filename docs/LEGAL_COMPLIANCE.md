# Đối chiếu pháp luật của Homi

Cập nhật: 26/12/2026. Tài liệu hỗ trợ nghiên cứu cho đồ án, **không phải tư vấn pháp lý**. Các hằng số luật nằm ở
`packages/shared/src/legal.ts`; khi luật đổi thì sửa ở đó và cập nhật bảng này.

## 1. Quy định và chỗ thực hiện trong Homi

| Quy định | Homi làm gì | Ở đâu |
|---|---|---|
| Luật Nhà ở 27/2023 Đ.163 (nội dung hợp đồng) | Văn bản 12 điều; không cho phát hành khi thiếu địa chỉ hai bên hoặc diện tích phòng | `contract-document.ts`, `issue_contract_document` |
| Luật Giao dịch điện tử 20/2023 | Chữ ký điện tử thường: người ký, thời điểm, mã băm văn bản. Không phải chữ ký số | `contract_signatures` |
| Luật Nhà ở Đ.171–172, BLDS Đ.428 (chấm dứt) | Bắt buộc chọn hình thức; đơn phương phải có căn cứ và báo trước (mặc định 30 ngày); nợ từ 3 kỳ mới được dùng căn cứ nợ tiền | `terminate_rental_contract` |
| BLDS Đ.421 (sửa đổi hợp đồng) | Gia hạn, đổi giá bằng phụ lục, cần người thuê đồng ý | `contract_amendments` |
| Luật BVDLCN 91/2025, NĐ 356/2025 | Ghi nhận đồng ý, rút đồng ý thì xóa mã băm và 4 số cuối CCCD khỏi hồ sơ (văn bản hợp đồng đã lập và nhật ký bất biến vẫn giữ 4 số cuối, có báo trước cho người thuê); người thuê tự tải dữ liệu | `consent_records`, `/portal/profile`, `/api/portal/my-data` |
| Luật Cư trú 68/2020 Đ.27–28 | Nhắc khi khách ở từ 30 ngày chưa khai báo, hoặc tạm trú còn ≤ 15 ngày | Tổng quan, Khách thuê |
| Luật PCCC và CNCH 55/2024 | Danh sách tự kiểm tra 6 mục theo khu trọ. Không thay biên bản kiểm tra | `properties.fire_safety_checklist` |
| Giá điện cho người thuê nhà (QĐ 1279/QĐ-BCT, NĐ 133/2026) | Cảnh báo và bắt xác nhận khi đơn giá vượt 2.618 đ/kWh (bậc 3 gồm VAT) | `saveUtilityRates` |
| NĐ 68/2026, NĐ 141/2026 (thuế cho thuê) | Ước tính: từ 1 tỷ/năm trở xuống không phải nộp; vượt thì GTGT 5% toàn bộ, TNCN 5% phần vượt | Báo cáo, `rentalTaxEstimate` |

## 2. Dữ liệu cá nhân đang xử lý

| Dữ liệu | Mục đích | Bảo vệ |
|---|---|---|
| Họ tên, điện thoại, ngày sinh, địa chỉ | Lập và thực hiện hợp đồng thuê | RLS theo chủ nhà; người thuê chỉ thấy của mình |
| CCCD: mã băm HMAC và 4 số cuối | Đối chiếu danh tính, lập hợp đồng | Cần đồng ý; không lưu số đầy đủ; ảnh ở bucket riêng tư |
| Hóa đơn, thanh toán | Thu tiền thuê | Không xóa, có nhật ký |
| Người xem phòng: tên, điện thoại | Hẹn xem phòng | Chỉ chủ nhà/quản lý đọc; cron hằng đêm xóa sau 180 ngày |

**Chuyển dữ liệu ra nước ngoài:** cơ sở dữ liệu đặt trên Supabase, web trên Vercel, trợ lý AI gọi Gemini hoặc Claude. Trợ lý hỏi đáp
có thể gửi tên người thuê, số phòng và công nợ. Bản tin sáng chỉ gửi số đếm, tổng tiền và mã phòng. Ảnh đồng hồ được gửi khi dùng OCR.

## 3. Việc phải làm ngoài phần mềm trước khi dùng dữ liệu thật

- [ ] Lập hồ sơ đánh giá tác động xử lý dữ liệu cá nhân (DPIA).
- [ ] Lập hồ sơ đánh giá tác động chuyển dữ liệu ra nước ngoài (Supabase, Vercel, nhà cung cấp AI).
- [x] Trang điều khoản (`/terms`) và chính sách dữ liệu cá nhân (`/privacy`), mở được từ trang chủ và form đăng ký.
- [ ] Người có chuyên môn pháp lý đọc lại hai trang trên; đặt `NEXT_PUBLIC_CONTACT_EMAIL` hoặc `NEXT_PUBLIC_CONTACT_PHONE` để có đầu mối tiếp nhận yêu cầu.
- [ ] Quy trình thông báo vi phạm trong 72 giờ: khoanh vùng → xác định dữ liệu và người bị ảnh hưởng từ `audit_logs` → báo cơ quan
      chuyên trách → báo người bị ảnh hưởng → ghi biên bản.

## 4. Chưa xác minh bằng văn bản gốc

- Biểu giá điện theo QĐ 1279/QĐ-BCT, mức VAT dùng khi tính trần (đang lấy 10%) và NĐ 133/2026.
- NĐ 68/2026 và NĐ 141/2026: hiện dựa trên bài phân tích và báo chí, chưa đọc toàn văn; hạn thông báo doanh thu 31/01.
- Thời hạn nộp DPIA cụ thể theo NĐ 356/2025.

## 5. Thay đổi sắp tới

Luật Nhà ở 56/2026/QH16 có hiệu lực từ 01/7/2027. Trước ngày đó cần rà lại điều khoản hợp đồng, căn cứ chấm dứt và thời hạn báo trước.
