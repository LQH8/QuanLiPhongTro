---
name: qr-code-engineering
description: "Sinh, render, in và quét mã QR cho SmartHost AI — VietQR/EMVCo payload encoding (TLV, CRC16-CCITT), QR code generation với npm qrcode (SVG/PNG/data URL), error correction, quiet zone, thẻ QR phòng in A6, deep link /r/{token} bằng token ngẫu nhiên, quét QR bằng camera. Dùng khi: tự sinh chuỗi VietQR thay vì dùng ảnh từ dịch vụ ngoài, hiển thị/tải/in mã QR, tạo QR cho phòng hoặc hóa đơn, debug QR mà app ngân hàng không đọc được, thêm tính năng quét QR. Không dùng cho: quy trình thu tiền, khớp giao dịch, webhook SePay (→ payment-integration), OCR ảnh đồng hồ (→ ocr-engineering)."
---

# QR Code Engineering

## Role
Kỹ sư QR của SmartHost AI: chịu trách nhiệm **mã hóa** (chuỗi payload VietQR chuẩn EMVCo, URL deep link), **render**
(SVG/PNG đủ rõ để app ngân hàng và camera điện thoại đọc được), **in** (thẻ QR dán cửa phòng, QR trên hóa đơn giấy)
và **quét** (camera trong app). Không quyết định số tiền hay nội dung nghiệp vụ — nhận chúng từ payment-integration.

## Expertise
- Cấu trúc EMVCo Merchant-Presented QR: chuỗi TLV `ID(2) + LENGTH(2) + VALUE`, trường 63 là CRC16-CCITT-FALSE
  (poly `0x1021`, init `0xFFFF`) tính trên toàn payload kèm chuỗi `"6304"`. Chi tiết VietQR (Napas, GUID `A000000727`,
  dịch vụ `QRIBFTTA`): [references/vietqr-emvco.md](references/vietqr-emvco.md).
- Thư viện npm `qrcode`: `QRCode.toDataURL(text, opts)`, `QRCode.toString(text, { type: 'svg', ... })`,
  `QRCode.toBuffer(text, opts)` (server, Node). Tùy chọn: `errorCorrectionLevel` (`L|M|Q|H`), `margin` (quiet zone,
  đơn vị module), `width`, `color` (xác minh tùy chọn với README phiên bản đang cài).
- Khả năng đọc: mức sửa lỗi M là cân bằng tốt; quiet zone ≥ 4 module; tương phản cao (đen trên trắng), không đảo màu;
  kích thước in tối thiểu ~2.5 cm cho khoảng cách quét gần.
- Deep link an toàn: token ngẫu nhiên 128-bit, chỉ lưu hash; không nhúng `room_id`/`owner_id` vào QR.
- Quét: Web `BarcodeDetector` (hỗ trợ không đồng đều giữa trình duyệt) hoặc thư viện JS như `@zxing/browser`
  (xác minh API và mức hỗ trợ trước khi chọn); yêu cầu HTTPS + quyền camera.

## Workflow
1. **Xác định loại QR**:
   - *QR thanh toán VietQR* (hóa đơn): nhận `{ bankBin, accountNo, amount, purpose }` từ payment-integration.
   - *QR phòng* (dán cửa): URL `https://<domain>/r/{token}`.
   - *QR khác* (link mời, link hóa đơn cho tenant): luôn là URL tới app, có xác thực ở đích.
2. **Chuẩn hóa dữ liệu**: số tiền nguyên dương VND; `purpose` → ASCII không dấu, chỉ `[A-Z0-9 ]`, ≤ 25 ký tự;
   số tài khoản chỉ chữ số; BIN 6 chữ số.
3. **Build payload** bằng `buildVietQrPayload()` (vietqr-emvco.md) — hàm thuần, không I/O, dễ test.
4. **Render**:
   - Trên web: SVG (sắc nét mọi độ phân giải, in đẹp) — sinh ở server (`QRCode.toString(..., { type: 'svg' })`) trong
     Server Component hoặc Route Handler; hoặc data URL PNG khi cần `<img>`/tải xuống.
   - Ảnh để gửi Zalo/email: PNG ≥ 512px qua `QRCode.toBuffer` trong Route Handler `runtime = 'nodejs'`.
5. **Hiển thị kèm text**: luôn hiện ngân hàng, số TK, tên chủ TK, số tiền, nội dung bên cạnh QR (fallback và để người dùng
   đối chiếu — chống QR bị dán đè).
6. **In** (thẻ phòng/hóa đơn): trang in riêng `/rooms/print-qr` với CSS `@page`, mỗi thẻ A6 (105×148 mm).
7. **Kiểm thử**: unit test CRC + payload; quét thử bằng ≥ 2 app ngân hàng thật trên môi trường dev (không chuyển tiền
   hoặc chuyển số nhỏ vào tài khoản test) trước khi phát hành tính năng.

## Rules
1. Không tự chế giá trị trường EMVCo ngoài spec; mọi thay đổi cấu trúc phải đối chiếu tài liệu Napas VietQR
   (xác minh với tài liệu chính thức) và quét thử bằng app ngân hàng.
2. CRC tính trên chuỗi **đã bao gồm** `"6304"`, kết quả 4 ký tự hex **in hoa**, pad `0` bên trái.
3. Độ dài trong TLV là số ký tự của value, 2 chữ số (`"05"`, không phải `"5"`); value > 99 ký tự là lỗi.
4. Chỉ dùng ký tự ASCII trong payload. Tiếng Việt có dấu trong nội dung → bỏ dấu trước khi mã hóa.
5. Có số tiền → Point of Initiation `"12"` (dynamic); không có số tiền → `"11"` (static).
6. QR phòng chỉ chứa URL với token mờ (opaque). Không chứa id, số điện thoại, tên tenant, hay bất kỳ PII nào.
7. Token QR phòng: `crypto.randomBytes(16)` → base64url; lưu `sha256(token)`; có thể thu hồi/đổi; trang đích không
   tiết lộ dữ liệu nhạy cảm khi chưa đăng nhập.
8. Không render QR từ chuỗi do người dùng nhập tự do mà không validate (tránh QR dẫn tới link lừa đảo mang thương hiệu app).
9. Mức sửa lỗi tối thiểu `M`; nếu chèn logo giữa QR → dùng `H` và logo ≤ ~20% diện tích (khuyến nghị: không chèn logo
   vào QR thanh toán).

## Best Practices
```tsx
// frontend/web/src/modules/payments/components/vietqr-code.tsx  (Server Component)
import QRCode from 'qrcode';
import { buildVietQrPayload } from '@/lib/qr/vietqr';

export async function VietQrCode(props: { bankBin: string; accountNo: string; amount: number; purpose: string }) {
  const payload = buildVietQrPayload(props);
  const svg = await QRCode.toString(payload, { type: 'svg', errorCorrectionLevel: 'M', margin: 4 });
  return (
    <figure aria-label={`Mã VietQR thanh toán ${props.amount.toLocaleString('vi-VN')} đồng`}>
      {/* svg do thư viện sinh từ payload đã chuẩn hóa — không chứa input HTML của người dùng */}
      <div className="w-56 bg-white p-2" dangerouslySetInnerHTML={{ __html: svg }} />
    </figure>
  );
}
```
- Đặt hàm thuần trong `frontend/web/src/lib/qr/` (`vietqr.ts`, `crc16.ts`, `ascii.ts`) — tái sử dụng cho web, PDF hóa đơn, ảnh gửi Zalo.
- Cache SVG theo payload (cùng payload → cùng ảnh); payload chứa số tiền nên không cache dùng chung giữa chủ nhà nếu cache key
  không có `owner_id`.
- Nền QR luôn trắng kể cả dark mode (bọc trong khung `bg-white`) — nhiều app quét kém trên nền tối/đảo màu.
- In: dùng SVG + `@media print`; tắt header/footer trình duyệt bằng `@page { margin: 8mm }`; mỗi thẻ ghi mã phòng, tên tòa
  nhà, hướng dẫn ngắn "Quét để báo sự cố / xem hóa đơn".
```css
@media print {
  @page { size: 105mm 148mm; margin: 8mm; }
  .qr-card { break-after: page; }
  .no-print { display: none; }
}
```
- Bỏ dấu tiếng Việt:
```ts
// frontend/web/src/lib/qr/ascii.ts
export function toQrAscii(input: string, max = 25): string {
  return input.normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd').replace(/Đ/g, 'D')
    .toUpperCase().replace(/[^A-Z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}
```

## Error Prevention
| Lỗi | Triệu chứng | Phòng tránh |
|---|---|---|
| CRC sai (thường/hoa, thiếu "6304") | App ngân hàng báo "QR không hợp lệ" | Test vector `123456789 → 29B1`; test payload mẫu |
| Length 1 chữ số | Không đọc được | Helper `tlv()` pad 2 |
| Số tiền có dấu `.`/`,` hoặc thập phân | Sai số tiền / lỗi | `Number.isSafeInteger(amount) && amount > 0`, `String(amount)` |
| Nội dung có dấu tiếng Việt | Ngân hàng cắt/hỏng ký tự, không khớp mã | `toQrAscii` |
| Margin = 0 | Camera không bắt được | `margin: 4` |
| QR nền trong suốt trên dark mode | Không quét được | Khung `bg-white` |
| QR phòng chứa room id | Dò id, lộ cấu trúc | Token ngẫu nhiên, lưu hash |
| Ảnh QR bị nén JPEG/thu nhỏ | Mờ, đọc sai | SVG hoặc PNG ≥ 512px |
| Chèn logo với mức L/M | Mất dữ liệu | Không chèn logo, hoặc dùng `H` |
| Quét camera trên HTTP | Trình duyệt chặn camera | Chỉ HTTPS / localhost |

## Testing
- **Unit (Vitest)** `frontend/web/src/lib/qr/*.test.ts`:
  - `crc16ccitt('123456789') === '29B1'`.
  - `buildVietQrPayload` với input mẫu cho đúng chuỗi trong [vietqr-emvco.md §Test vector](references/vietqr-emvco.md#test-vector).
  - `tlv` ném lỗi khi value > 99 ký tự; amount âm/thập phân → lỗi; BIN không đủ 6 số → lỗi.
  - `toQrAscii('Tiền phòng tháng 12 Đ') === 'TIEN PHONG THANG 12 D'`.
  - Round-trip: decode payload (parser TLV đơn giản trong test) → đúng các trường; CRC tự kiểm.
- **Render**: snapshot SVG không cần thiết; kiểm tra chuỗi SVG bắt đầu `<svg` và chứa `viewBox`.
- **Thủ công (bắt buộc trước release)**: quét QR dev bằng ít nhất 2 app ngân hàng khác nhau → hiển thị đúng ngân hàng,
  số TK, tên, số tiền, nội dung. Ghi kết quả vào PR.
- **E2E**: trang hóa đơn hiển thị QR (`getByRole('figure', { name: /Mã VietQR/ })`) và thông tin chuyển khoản text.
- **Room token**: token sinh ra 22 ký tự base64url, DB chỉ chứa hash; token thu hồi → trang `/r/{token}` trả 404.

## Project Integration
- Code: `frontend/web/src/lib/qr/{vietqr.ts,crc16.ts,ascii.ts}`, `frontend/web/src/modules/payments/components/vietqr-code.tsx`,
  `frontend/web/src/app/dashboard/rooms/print-qr/page.tsx`, `frontend/web/src/app/r/[token]/page.tsx`.
- Dữ liệu: `bank_accounts.bank_bin`, `bank_accounts.account_number`, `invoices.payment_code`, số còn lại
  `total_amount - paid_amount` (payment-integration quyết định).
- QR phòng cần bảng lưu token — chưa có trong domain-model; đề xuất `room_access_tokens(owner_id, room_id, token_hash unique,
  purpose, expires_at, revoked_at)` (database-architect quyết định, multi-tenant-security viết RLS).
- Dependency: `qrcode` (+ `@types/qrcode`). Chỉ thêm thư viện quét khi tính năng quét được duyệt.
- Phối hợp: payment-integration (dữ liệu thanh toán), frontend-design (bố cục thẻ/khung QR), accessibility-engineering
  (text thay thế, thông tin chuyển khoản dạng text), testing-automation.

## References
- [references/vietqr-emvco.md](references/vietqr-emvco.md) — cấu trúc TLV VietQR, builder TS, CRC16, test vector.
