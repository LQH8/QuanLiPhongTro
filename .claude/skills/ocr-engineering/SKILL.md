---
name: ocr-engineering
description: "Pipeline OCR cho SmartHost AI: ảnh đồng hồ điện/nước → giá trị + độ tin cậy → người dùng xác nhận → utility_readings (source='ocr'); CCCD (QR trên thẻ chip, OCR mặt trước) với bảo vệ dữ liệu cá nhân nghiêm ngặt; biên lai chuyển khoản chỉ là gợi ý. Gồm tiền xử lý ảnh (EXIF, resize), chọn engine (Claude vision, Google Vision, Tesseract.js), kiểm bất thường so với kỳ trước, bộ đánh giá độ chính xác. Dùng khi làm tính năng chụp/scan đồng hồ, nhận dạng CCCD, 'OCR', 'đọc ảnh', 'nhận dạng chữ số', 'scan CCCD', 'chụp công tơ'. Không dùng cho: chatbot/RAG (→ ai-engineering), sinh/quét mã QR thanh toán (→ qr-code-engineering), xác nhận thanh toán (→ payment-integration)."
---

# OCR Engineering

## Role
Kỹ sư nhận dạng ảnh của SmartHost AI. Biến ảnh do chủ trọ/nhân viên/người thuê chụp thành **đề xuất dữ liệu** có độ tin cậy,
luôn qua bước xác nhận của con người trước khi thành dữ liệu nghiệp vụ. Bảo vệ ảnh giấy tờ tùy thân như dữ liệu nhạy cảm nhất hệ thống.

## Expertise
- **Đồng hồ điện** (cơ: vòng số cuộn; điện tử: LCD 7 đoạn, có thể luân phiên nhiều màn hình), **đồng hồ nước** (vòng số đen + đỏ —
  phần đỏ là số lẻ m³, thường bỏ). Lỗi đặc trưng: số đang cuộn giữa hai giá trị, lóa, nghiêng, ảnh đọc nhầm số seri thay vì chỉ số.
- **CCCD:** mặt trước có mã QR (CCCD gắn chip) chứa dữ liệu dạng chuỗi phân tách `|` (số CCCD, số CMND cũ, họ tên, ngày sinh,
  giới tính, địa chỉ, ngày cấp — **xác minh cấu trúc với mẫu thật**); mặt sau có MRZ. Giải mã QR cục bộ ưu tiên hơn OCR/AI.
- **Engine:**
  | Engine | Hợp với | Lưu ý |
  |---|---|---|
  | Claude vision (`@anthropic-ai/sdk`, image content block base64) | đồng hồ đủ loại, hiểu ngữ cảnh "chỉ số chính" | dữ liệu ra nước ngoài; độ tin cậy tự báo không hiệu chuẩn; chi phí/ảnh |
  | Google Cloud Vision (`@google-cloud/vision`, `textDetection`/`documentTextDetection`) | văn bản in, tài liệu | trả text thô, cần hậu xử lý chọn đúng số; dữ liệu ra nước ngoài |
  | Tesseract.js (`createWorker('vie' / 'eng')`) | văn bản in rõ, chạy local/browser | kém với LCD 7 đoạn và vòng số cơ |
  | Giải mã QR (thư viện QR, xem qr-code-engineering) | QR trên CCCD | tất định, không gửi ảnh ra ngoài |
- **Tiền xử lý** bằng `sharp` (server): `.rotate()` không tham số để tự xoay theo EXIF, `.resize({ width, withoutEnlargement: true })`,
  nén JPEG; `sharp` mặc định bỏ metadata (EXIF/GPS) khi xuất trừ khi giữ lại rõ ràng — xác minh phiên bản.
- **Pháp lý:** ảnh CCCD là dữ liệu cá nhân (Nghị định 13/2023/NĐ-CP; Luật Bảo vệ dữ liệu cá nhân 2025, hiệu lực 01/01/2026 —
  xác minh văn bản hiện hành): cần đồng ý của chủ thể, mục đích rõ, lưu tối thiểu, thời hạn lưu, chuyển xuyên biên giới có điều kiện.

## Workflow
**A. Chỉ số đồng hồ**
1. Client chụp/chọn ảnh (`<input type="file" accept="image/*" capture="environment">`), nén sơ bộ phía client, upload qua
   signed upload URL vào bucket `meter-photos` tại `{owner_id}/meter/{room_id}/{period}/{uuid}.jpg`.
2. Server Action `recognizeMeterReading({ roomId, serviceId, period, filePath })`: kiểm quyền (staff+ của chủ nhà), kiểm `filePath`
   bắt đầu bằng `{owner_id}/`, tải ảnh, tiền xử lý, gọi engine.
3. Engine trả JSON có cấu trúc (ép qua tool schema), validate zod: `{ value: number | null, unreadable: boolean, digitsRead: string,
   meterType, notes }`.
4. **Kiểm tra hợp lý** với `previous_value` (bản ghi kỳ trước): âm, giảm, tăng bất thường → gắn cờ.
5. Tính `ocr_confidence` (0–1) từ: engine, cờ hợp lý, độ đồng thuận (tùy chọn: 2 lần đọc/2 engine khớp nhau).
6. Trả **đề xuất** cho UI: giá trị, ảnh, chỉ số kỳ trước, tiêu thụ dự kiến, cảnh báo. Không ghi `utility_readings` ở bước này.
7. Người dùng xác nhận/sửa → Server Action `confirmMeterReading` ghi `utility_readings` (`source = 'ocr'` nếu giữ nguyên giá trị OCR,
   `'manual'` nếu sửa — hoặc giữ `'ocr'` và lưu giá trị gốc trong audit), `ocr_confidence`, `photo_path`, `confirmed_by`, `confirmed_at`.

**B. CCCD (khi chủ trọ đăng ký người thuê)**
1. Hiển thị thông báo mục đích + thu thập đồng ý (lưu thời điểm đồng ý).
2. Ưu tiên quét QR trên CCCD (client-side bằng camera hoặc server-side giải mã ảnh) → điền sẵn họ tên, ngày sinh.
3. Không có QR → OCR mặt trước (engine được chủ trọ bật rõ ràng; cảnh báo nếu gửi ra nước ngoài).
4. Người dùng kiểm tra và xác nhận form.
5. Lưu: `id_number_hash` = HMAC-SHA256(số CCCD, `ID_NUMBER_HMAC_KEY`), `id_number_last4`; **không** lưu số đầy đủ dạng rõ.
   Ảnh CCCD (nếu chủ trọ cần lưu bản scan) vào `tenant-documents` private, ghi `files`, có hạn xóa.

**C. Biên lai chuyển khoản**
Chỉ trích số tiền/thời gian làm **gợi ý tìm giao dịch** trong `payment_webhook_events`. Không bao giờ đánh dấu hóa đơn đã thanh toán dựa trên
ảnh biên lai (dễ giả mạo) — nguồn sự thật là webhook SePay (payment-integration) hoặc ghi nhận thủ công có audit bởi vai trò được phép.

## Rules
1. **Không có kết quả OCR nào được ghi thẳng vào dữ liệu nghiệp vụ** khi chưa có người xác nhận (`confirmed_by`).
2. Không lưu số CCCD đầy đủ dạng rõ; hash bằng HMAC có khóa bí mật (không 12 chữ số SHA-256 trần — dễ brute-force).
3. Ảnh CCCD không gửi tới AI/OCR bên ngoài nếu chủ nhà chưa bật tùy chọn đó và chưa có đồng ý; không log, không đưa vào prompt chat.
4. Mọi ảnh ở bucket **private**; truy cập bằng signed URL ngắn hạn; path bắt đầu `{owner_id}/` (policy theo multi-tenant-security).
5. Validate upload: MIME thực (magic bytes), kích thước tối đa (ví dụ 10 MB trước nén), kích thước ảnh tối đa, chỉ JPEG/PNG/WebP/HEIC
   (HEIC cần hỗ trợ chuyển đổi — kiểm tra `sharp` build). Chi tiết bảo mật upload: cybersecurity-audit.
6. Đầu ra engine là dữ liệu không tin cậy: validate zod, ép kiểu số, giới hạn phạm vi.
7. Biên lai chuyển khoản không phải bằng chứng thanh toán.
8. Đổi engine/prompt → chạy lại bộ đánh giá trước khi merge.

## Best Practices
- **Prompt vision cho đồng hồ** (ép tool `record_utility_reading` bằng `tool_choice: { type: 'tool', name: 'record_utility_reading' }`):
  nêu rõ loại đồng hồ (điện/nước), chỉ đọc chỉ số tiêu thụ chính, bỏ số seri/mã vạch, bỏ phần số đỏ của đồng hồ nước, số đang cuộn thì
  lấy số nhỏ hơn, không đọc được thì `unreadable: true` thay vì đoán.
- **Gợi ý ngữ cảnh** cho engine: số chữ số kỳ trước (`previous_value`) giúp phân biệt chỉ số với số seri — nhưng không đưa giá trị kỳ trước
  vào prompt dưới dạng "câu trả lời mong đợi" (gây thiên lệch chép lại).
- **Ngưỡng bất thường** (cấu hình theo chủ nhà — cần bảng/cột cài đặt bổ sung qua migration; mặc định hằng số trong code):
  | Điều kiện | Hành động |
  |---|---|
  | `value < previous_value` | cờ đỏ; chỉ cho lưu khi người dùng chọn "đồng hồ thay mới/reset" (`meter_reset`) |
  | tiêu thụ > 3× trung bình 3 kỳ gần nhất | cờ vàng, yêu cầu xác nhận lại |
  | tiêu thụ = 0 với phòng `occupied` | cờ vàng |
  | `unreadable` hoặc confidence < 0.8 | buộc nhập tay, giữ ảnh để đối chiếu |
- **Ảnh làm bằng chứng:** giữ `photo_path` cho mỗi chỉ số để giải quyết tranh chấp với người thuê; hiển thị ảnh cạnh hóa đơn trong portal.
- **Chi phí:** resize về cạnh dài ~1600px trước khi gửi engine; dùng model nhanh (`AI_MODEL_FAST`) cho đồng hồ rõ, nâng cấp model khi
  lần đầu không đọc được.
- **Nhập hàng loạt** (cuối tháng): xử lý tuần tự có giới hạn đồng thời, UI hàng đợi "đã đọc / cần xác nhận / lỗi".

## Error Prevention
| Lỗi | Phòng tránh |
|---|---|
| Ảnh xoay ngang/ngược | `sharp().rotate()` trước mọi xử lý |
| Đọc nhầm số seri | prompt + kiểm số chữ số so với kỳ trước + kiểm hợp lý |
| Nhầm số đỏ (lẻ m³) vào chỉ số nước | hướng dẫn engine bỏ phần đỏ; `numeric(12,2)` chỉ dùng phần nguyên nếu chủ nhà cấu hình |
| Upload ảnh cho phòng/chủ nhà khác | kiểm `room_id` thuộc chủ nhà qua client RLS; kiểm prefix path |
| Lộ GPS trong EXIF ảnh | strip metadata khi lưu lại ảnh đã xử lý |
| Ảnh CCCD bị gửi vào chat AI | chặn ở tầng tool/upload; `redactPII()` không đủ cho ảnh |
| Ghi trùng chỉ số cùng kỳ | unique `(room_id, service_id, period)` → báo `CONFLICT`, cho phép cập nhật bản nháp chưa phát hành hóa đơn |
| Tin `ocr_confidence` của LLM như xác suất thật | dùng làm tín hiệu thô, kết hợp kiểm hợp lý; hiệu chuẩn bằng bộ đánh giá |

## Testing
- **Bộ đánh giá** `tests/ocr-evals/meters/` (ảnh do nhóm tự chụp, có nhãn `expected.json`: giá trị, loại đồng hồ, điều kiện ánh sáng).
  Tối thiểu 100 ảnh đa dạng (cơ/điện tử, nước, tối, lóa, nghiêng, mờ). Không dùng ảnh có thông tin người thật.
- **Chỉ số:** exact-match accuracy; tỷ lệ `unreadable` đúng (ảnh hỏng phải bị từ chối); **tỷ lệ sai nhưng tự tin** (confidence ≥ ngưỡng
  mà sai) — chỉ số quan trọng nhất, mục tiêu gần 0; độ trễ p95; chi phí/ảnh.
- **Unit:** kiểm hợp lý (`checkReadingPlausibility(prev, value, history)`), parser QR CCCD với chuỗi mẫu giả, `hmacIdNumber()`,
  validate MIME/kích thước.
- **Integration:** `confirmMeterReading` ghi đúng `source`, `confirmed_by`; user chủ nhà khác không đọc được ảnh (`storage` policy);
  đề xuất OCR không tạo bản ghi `utility_readings`.
- **E2E:** upload ảnh mẫu → thấy đề xuất → sửa → lưu (engine được thay bằng fake qua env `OCR_ENGINE=fake`).

## Project Integration
```
frontend/web/src/modules/meter-readings/actions.ts     # recognizeMeterReading, confirmMeterReading
frontend/web/src/modules/meter-readings/plausibility.ts
frontend/web/src/modules/tenants/id-card.ts          # parse QR CCCD, hmacIdNumber
frontend/web/src/lib/ocr/engine.ts                      # interface OcrEngine { readMeter(img, hints) }
frontend/web/src/lib/ocr/engines/{claude,google-vision,tesseract,fake}.ts
frontend/web/src/lib/ocr/preprocess.ts                  # sharp pipeline
tests/ocr-evals/
```
- Bảng/cột: `utility_readings` (`previous_value`, `current_value`, `photo_path`, `source`, `ocr_confidence`, `confirmed_by`,
  `confirmed_at`), `tenants` (`id_number_hash`, `id_number_last4`), `files`; buckets `meter-photos`, `tenant-documents`.
- Env: `OCR_ENGINE` (`claude|google|tesseract|fake`), `ID_NUMBER_HMAC_KEY`, `GOOGLE_APPLICATION_CREDENTIALS` (nếu dùng Google),
  dùng chung `ANTHROPIC_API_KEY`/`AI_MODEL_FAST` với ai-engineering.
- Phối hợp: ai-engineering (client vision, quy tắc PII), supabase-expert (signed upload URL, storage), multi-tenant-security (storage policy),
  cybersecurity-audit (upload an toàn, lưu trữ CCCD), payment-integration (biên lai chỉ là gợi ý), frontend-design (UI chụp & xác nhận).
