# Documentation Templates — SmartHost AI

## ADR — `docs/adr/NNNN-kebab-title.md`
```markdown
# ADR-0003: Đối soát thanh toán qua SePay webhook và payment_code

- Trạng thái: Proposed | Accepted | Deprecated | Superseded by ADR-NNNN
- Ngày: 2026-12-07
- Người quyết định: <tên/nhóm>

## Bối cảnh
Vấn đề cần giải quyết, ràng buộc (pháp lý, chi phí, kỹ thuật), dữ kiện đo được.

## Các phương án đã cân nhắc
1. Phương án A — ưu / nhược
2. Phương án B — ưu / nhược

## Quyết định
Chọn phương án … vì …

## Hệ quả
- Tích cực: …
- Tiêu cực / rủi ro: … và cách giảm thiểu
- Việc cần làm theo sau: …
```
Số ADR tăng dần, không tái sử dụng số.

## Module doc — `docs/modules/<module>.md`
```markdown
# Module: Billing (Hóa đơn)

## Mục đích
## Khái niệm & trạng thái      <!-- stateDiagram-v2 cho invoices.status -->
## Dữ liệu                     <!-- bảng liên quan, liên kết domain-model.md -->
## Luồng chính                 <!-- sequenceDiagram -->
## Server Actions / API        <!-- tên, input schema, quyền, lỗi có thể trả -->
## Phân quyền                  <!-- role nào làm được gì (trích rbac-matrix) -->
## Job nền                     <!-- ví dụ: đánh dấu overdue hằng ngày -->
## Kiểm thử                    <!-- file test chính, case quan trọng -->
## Vấn đề đã biết / hướng phát triển
```

## API endpoint — `docs/api/<name>.md`
```markdown
# POST /api/webhooks/sepay

| Thuộc tính | Giá trị |
|---|---|
| Xác thực | Header `Authorization: Apikey <SEPAY_WEBHOOK_API_KEY>` |
| Idempotency | `(provider, provider_event_id)` unique |
| Timeout mong đợi | < 5s |

## Request
<ví dụ JSON với dữ liệu giả>

## Responses
| Status | Body | Ý nghĩa |
|---|---|---|
| 200 | `{"success": true}` | Đã nhận (kể cả bản ghi trùng) |
| 401 | `{"error": {"code": "UNAUTHENTICATED", ...}}` | Sai API key |
| 422 | `{"error": {"code": "VALIDATION_ERROR", ...}}` | Payload sai định dạng |

## Ghi chú vận hành
```
Contract chi tiết (status code, format lỗi, retry) do `api-engineering`/`payment-integration` quyết định; tài liệu phản ánh lại.

## Runbook — `docs/runbooks/<task>.md`
```markdown
# Runbook: Xử lý giao dịch chưa khớp (unmatched)

## Khi nào dùng
## Điều kiện tiên quyết (quyền, công cụ)
## Các bước
1. …  (lệnh/truy vấn cụ thể, chỉ đọc trước)
2. …
## Kiểm tra sau khi làm
## Rollback
## Liên hệ / leo thang
```

## README — khung
```markdown
# SmartHost AI
Mô tả 2–3 câu.

## Tính năng chính
## Công nghệ
## Bắt đầu nhanh
### Yêu cầu
### Cài đặt
### Chạy local
### Tài khoản demo (seed)
## Lệnh thường dùng
| Lệnh | Mục đích |
## Cấu trúc thư mục
## Biến môi trường        <!-- liệt kê tên + mô tả, không có giá trị thật; nguồn: .env.example -->
## Kiểm thử
## Triển khai
## Tài liệu
## Giấy phép / Tác giả
```

## CHANGELOG — Keep a Changelog
```markdown
# Changelog
## [Unreleased]
### Added
### Changed
### Fixed
### Security

## [0.2.0] - 2026-12-20
### Added
- Thanh toán VietQR với đối soát tự động qua SePay.
```
Nhóm theo loại thay đổi; mỗi dòng viết cho người dùng/đồng đội hiểu, không dán nguyên commit message.
