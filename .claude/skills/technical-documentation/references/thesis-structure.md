# Báo cáo đồ án tốt nghiệp — SmartHost AI

> **Mẫu của trường/khoa luôn ưu tiên** (khổ giấy, font, lề, cách đánh số, trích dẫn). Cấu trúc dưới đây là khung
> phổ biến cho đồ án ngành CNTT; điều chỉnh theo mẫu chính thức người dùng cung cấp.

## Khung chương
**Phần đầu:** Bìa · Lời cam đoan · Lời cảm ơn · Mục lục · Danh mục hình · Danh mục bảng · Danh mục từ viết tắt
(SaaS, RLS, RBAC, OCR, LLM, RAG, VietQR, API…).

**MỞ ĐẦU**
1. Lý do chọn đề tài (thực trạng quản lý nhà trọ thủ công: sổ sách, nhắn tin nhắc tiền, đối soát chuyển khoản thủ công)
2. Mục tiêu đề tài (đo lường được: tự động hóa lập hóa đơn, đối soát thanh toán tự động, …)
3. Đối tượng và phạm vi (chủ trọ quy mô nhỏ–vừa; không bao gồm hóa đơn điện tử thuế, … — nêu rõ giới hạn)
4. Phương pháp thực hiện
5. Bố cục báo cáo

**CHƯƠNG 1. TỔNG QUAN VÀ CƠ SỞ LÝ THUYẾT**
- Khảo sát bài toán & hệ thống tương tự (so sánh bảng tính năng — chỉ dùng thông tin công khai, ghi nguồn)
- Kiến trúc SaaS đa tenant (shared database + `owner_id` + RLS)
- Công nghệ: Next.js/React, TypeScript, Supabase/PostgreSQL, RLS, Tailwind/shadcn/ui
- Thanh toán: chuẩn VietQR (EMVCo), webhook biến động số dư (SePay), idempotency
- AI: LLM, RAG, function calling; OCR
- Bảo mật: OWASP Top 10, RBAC, bảo vệ dữ liệu cá nhân (Nghị định 13/2023/NĐ-CP và Luật Bảo vệ dữ liệu cá nhân —
  xác minh văn bản hiện hành)

**CHƯƠNG 2. PHÂN TÍCH VÀ THIẾT KẾ HỆ THỐNG**
- 2.1 Tác nhân (Actor): Chủ trọ (owner), Quản lý (manager), Nhân viên (staff), Người thuê (tenant),
  Hệ thống ngoài (SePay, dịch vụ AI/OCR), Quản trị nền tảng
- 2.2 Yêu cầu chức năng (bảng mã FR-xx) và phi chức năng (NFR: bảo mật, hiệu năng, khả dụng, khả năng mở rộng)
- 2.3 Biểu đồ use case tổng quát + phân rã theo module
- 2.4 Đặc tả use case (mẫu bên dưới) cho các use case chính
- 2.5 Biểu đồ hoạt động / tuần tự cho luồng chính: lập hóa đơn tháng, thanh toán VietQR + webhook, ghi chỉ số bằng OCR,
  hỏi đáp trợ lý AI
- 2.6 Thiết kế cơ sở dữ liệu: ERD, mô tả bảng (tên cột, kiểu, ràng buộc, ý nghĩa), chính sách RLS
- 2.7 Thiết kế kiến trúc: sơ đồ thành phần (Client – Next.js – Supabase – SePay – AI/OCR), sơ đồ triển khai
- 2.8 Thiết kế giao diện: wireframe/ảnh chụp các màn hình chính

**CHƯƠNG 3. CÀI ĐẶT VÀ TRIỂN KHAI**
- Môi trường & công cụ, cấu trúc mã nguồn, các module đã cài đặt (trích đoạn code ngắn, có giải thích)
- Tích hợp thanh toán, AI/OCR; triển khai (Vercel + Supabase), CI/CD

**CHƯƠNG 4. KIỂM THỬ VÀ ĐÁNH GIÁ**
- Chiến lược kiểm thử (unit, integration, E2E, RLS/pgTAP, bảo mật)
- Bảng test case (mẫu bên dưới) và kết quả thực tế
- Đánh giá hiệu năng (Lighthouse, thời gian phản hồi — số liệu đo thật, ghi điều kiện)
- Đánh giá AI/OCR (bộ dữ liệu, độ chính xác — đo thật)
- So sánh với mục tiêu ban đầu

**KẾT LUẬN VÀ HƯỚNG PHÁT TRIỂN** — kết quả đạt được, hạn chế (trung thực), hướng phát triển.

**TÀI LIỆU THAM KHẢO** (theo chuẩn trích dẫn của trường, ví dụ IEEE/APA) · **PHỤ LỤC** (hướng dẫn cài đặt, API, thêm test case).

## Mẫu đặc tả use case
| Mục | Nội dung |
|---|---|
| Mã / Tên | UC-07 Thanh toán hóa đơn bằng VietQR |
| Tác nhân | Người thuê (chính), SePay (phụ) |
| Mô tả | Người thuê quét mã VietQR để chuyển khoản; hệ thống tự xác nhận khi nhận webhook |
| Tiền điều kiện | Hóa đơn ở trạng thái `issued`/`partially_paid`/`overdue`; chủ nhà đã cấu hình tài khoản nhận tiền |
| Hậu điều kiện | Tạo `payments`; cập nhật `paid_amount`, `status`; ghi `audit_logs` |
| Luồng chính | 1. Người thuê mở hóa đơn … 2. Hệ thống hiển thị QR … 3. … |
| Luồng thay thế | 3a. Chuyển thiếu tiền → `partially_paid`; 3b. Sai nội dung → giao dịch `unmatched`, chủ trọ khớp thủ công |
| Ngoại lệ | Webhook gửi trùng → bỏ qua nhờ khóa duy nhất; API key sai → 401 |
| Quy tắc nghiệp vụ | BR-xx … |

## Mẫu bảng test case
| Mã | Chức năng | Điều kiện | Bước | Dữ liệu | Kết quả mong đợi | Kết quả thực tế | Đạt |
|---|---|---|---|---|---|---|---|
| TC-PAY-03 | Webhook trùng | Đã nhận giao dịch id=123 | Gửi lại webhook id=123 | … | 200, không tạo payment mới | | |

## Sơ đồ bằng Mermaid
- **Use case:** Mermaid chưa có use case diagram UML chuẩn — dùng PlantUML/draw.io/StarUML cho bản nộp, hoặc
  `flowchart LR` mô phỏng khi chỉ cần minh họa nhanh.
- **ERD:**
```mermaid
erDiagram
    profiles ||--o{ properties : "sở hữu"
    properties ||--o{ rooms : "gồm"
    rooms ||--o{ contracts : "có"
    contracts ||--o{ invoices : "phát sinh"
    invoices ||--o{ invoice_items : "gồm"
    invoices ||--o{ payments : "được thanh toán bởi"
    payment_webhook_events ||--o{ payments : "phân bổ"
```
- **Trạng thái hóa đơn:**
```mermaid
stateDiagram-v2
    [*] --> draft
    draft --> issued
    draft --> void
    issued --> partially_paid
    issued --> paid
    issued --> overdue
    issued --> void : chỉ khi paid_amount = 0
    partially_paid --> paid
    partially_paid --> overdue
    overdue --> overdue : trả một phần (vẫn quá hạn)
    overdue --> paid
    paid --> [*]
    void --> [*]
```
(Kiểm tra lại với logic thật trong code/migration trước khi đưa vào báo cáo.)

## Checklist trước khi nộp
- [ ] Đúng mẫu trình bày của trường (font, cỡ chữ, lề, giãn dòng, đánh số chương/hình/bảng)
- [ ] Mọi hình/bảng có số thứ tự, tên, được nhắc tới trong văn bản
- [ ] Use case trong báo cáo khớp chức năng có trong bản demo
- [ ] Số liệu đánh giá là số đo thật, có mô tả cách đo
- [ ] Không có dữ liệu cá nhân thật trong ảnh chụp/ví dụ
- [ ] Trích dẫn đầy đủ nguồn tài liệu, hình ảnh lấy từ bên ngoài
- [ ] Phần hạn chế viết trung thực; hướng phát triển khả thi
- [ ] Thuật ngữ nhất quán (Người thuê, Chủ trọ, Hóa đơn, Kỳ thanh toán)
