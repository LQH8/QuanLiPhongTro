# Audit Checklists — SmartHost AI

## Upload
Áp dụng cho: ảnh đồng hồ (`meter-photos`), CCCD/hợp đồng scan (`tenant-documents`), logo (`chủ nhà-assets`), tài liệu KB (`kb-uploads`).

- [ ] Bucket private; cấu hình giới hạn ở bucket (`file_size_limit`, `allowed_mime_types`) — lớp phụ, không thay thế kiểm tra server.
- [ ] Path do server sinh: `{owner_id}/{entity}/{crypto.randomUUID()}.{ext}`; không dùng tên file gốc trong path.
- [ ] Giới hạn kích thước: ảnh ≤ 10 MB, PDF ≤ 20 MB (điều chỉnh theo nghiệp vụ).
- [ ] Allowlist loại file theo magic bytes: JPEG, PNG, WebP, PDF (HEIC nếu cần cho iPhone — chuyển đổi server-side).
- [ ] Từ chối SVG, HTML, XML, JS và mọi loại không nằm trong allowlist.
- [ ] Ảnh: cân nhắc re-encode (loại bỏ EXIF/GPS) trước khi lưu lâu dài — xác minh thư viện xử lý ảnh được dùng.
- [ ] Ghi bản ghi `files` (mime thực, size, uploaded_by, entity) sau khi kiểm tra thành công.
- [ ] Tải xuống qua signed URL TTL ngắn; header `Content-Disposition: attachment` cho tài liệu.
- [ ] Upload lớn đi thẳng lên Storage bằng signed upload URL do server cấp (`createSignedUploadUrl`) rồi server
      kiểm tra file sau upload; file không hợp lệ → xóa object (xác minh API storage-js đang dùng).

```ts
// frontend/web/src/modules/files/validate-upload.ts
import 'server-only';

const SIGNATURES: Array<{ mime: string; check: (b: Uint8Array) => boolean }> = [
  { mime: 'image/jpeg', check: b => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { mime: 'image/png', check: b => [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((v, i) => b[i] === v) },
  { mime: 'image/webp', check: b =>
      String.fromCharCode(...b.slice(0, 4)) === 'RIFF' && String.fromCharCode(...b.slice(8, 12)) === 'WEBP' },
  { mime: 'application/pdf', check: b => String.fromCharCode(...b.slice(0, 5)) === '%PDF-' },
];

export function detectMime(head: Uint8Array): string | null {
  return SIGNATURES.find(s => s.check(head))?.mime ?? null;
}

export function assertAllowedUpload(head: Uint8Array, size: number, allowed: string[], maxBytes: number) {
  const mime = detectMime(head);
  if (!mime || !allowed.includes(mime)) throw new AppError('VALIDATION_ERROR', 'Định dạng tệp không được hỗ trợ');
  if (size > maxBytes) throw new AppError('VALIDATION_ERROR', 'Tệp vượt quá dung lượng cho phép');
  return mime;
}
```
Có thể thay bằng package `file-type` (`fileTypeFromBuffer`, ESM-only) — xác minh phiên bản.

## Auth & Session
- [ ] Server dùng `supabase.auth.getUser()`/`getClaims()`; không quyết định quyền dựa trên `getSession()`.
- [ ] Mọi Server Action bắt đầu bằng `requireOwnerSession(...)` hoặc kiểm tra tenant tương đương.
- [ ] Redirect sau đăng nhập chỉ tới path nội bộ (chống open redirect: kiểm tra bắt đầu bằng `/` và không phải `//`).
- [ ] Mời thành viên: token mời ngẫu nhiên, hết hạn, dùng một lần, gắn email.
- [ ] Đổi email/mật khẩu yêu cầu xác thực lại; thông báo email cho chủ tài khoản.
- [ ] MFA cho owner; thao tác `bank_accounts` yêu cầu phiên mới/AAL2.
- [ ] Cấu hình Auth trong Supabase Dashboard: độ dài mật khẩu tối thiểu, bảo vệ mật khẩu bị lộ (nếu gói hỗ trợ — xác minh),
      giới hạn tần suất email/OTP, Site URL và Redirect URLs chỉ gồm domain hợp lệ.

## API, Server Actions, Webhook
- [ ] Validate Zod mọi input, kể cả `searchParams` và `params`.
- [ ] Server Action không nhận `owner_id`/`role`/`amount` đã tính từ client làm căn cứ tin cậy.
- [ ] Endpoint công khai có rate limit (webhook, `/r/{token}`, AI, OCR, auth). Giải pháp: Vercel WAF/rate limit, hoặc
      bảng đếm trong Postgres, hoặc dịch vụ như Upstash — xác minh trước khi chọn.
- [ ] Webhook: xác thực bằng so sánh hằng thời gian (`crypto.timingSafeEqual`), idempotent, không lộ chi tiết lỗi.
- [ ] Cron endpoint kiểm tra `Authorization: Bearer ${CRON_SECRET}`.
- [ ] Không fetch URL tùy ý do người dùng cung cấp (SSRF).
- [ ] Response lỗi theo chuẩn `{ error: { code, message } }`, không stack trace.

## Audit log — sự kiện bắt buộc
| Sự kiện | `action` |
|---|---|
| Thêm/sửa/xóa thành viên, đổi role | `employee.created/updated/disabled` |
| Thêm/sửa tài khoản nhận tiền | `bank_account.created/updated` |
| Phát hành / hủy hóa đơn | `invoice.issued/voided` |
| Ghi nhận / đảo thanh toán | `payment.recorded/reversed`, `system.sepay.payment_applied` |
| Ghép tay giao dịch ngân hàng | `payment_webhook_event.matched_manually/ignored` |
| Xem/tải ảnh CCCD | `tenant.id_document.view` |
| Xuất dữ liệu (CSV/Excel) | `export.created` |
| Đổi gói dịch vụ, tạm khóa chủ nhà | `subscription.plan_changed / owner.suspended` |

Kiểm tra: audit log append-only (không policy update/delete), có `actor_id`, `ip`, `user_agent`, `before/after` không chứa
secret hay số CCCD đầy đủ; có thể truy vấn theo `owner_id, created_at`.

## Dữ liệu cá nhân (Việt Nam)
Căn cứ: Nghị định 13/2023/NĐ-CP; Luật Bảo vệ dữ liệu cá nhân 2025 (hiệu lực 01/01/2026) — xác minh điều khoản cụ thể.
- [ ] Thu thập tối thiểu: chỉ trường cần cho hợp đồng/tạm trú.
- [ ] Có nội dung đồng ý (consent) khi tenant cung cấp CCCD/ảnh; ghi nhận thời điểm đồng ý.
- [ ] Số CCCD: lưu `id_number_hash` + `id_number_last4`; ảnh CCCD ở bucket private, giới hạn người xem, audit mỗi lần xem.
- [ ] Gửi dữ liệu cá nhân tới dịch vụ AI/OCR bên ngoài: thông báo trong chính sách, cân nhắc nơi xử lý dữ liệu, không dùng
      cho huấn luyện (kiểm tra điều khoản nhà cung cấp).
- [ ] Chính sách lưu trữ: xóa/ẩn danh dữ liệu tenant sau khi hết hợp đồng + thời hạn lưu trữ cần thiết.
- [ ] Hỗ trợ yêu cầu truy cập/xóa dữ liệu của chủ thể dữ liệu.
- [ ] Quy trình phản hồi sự cố rò rỉ dữ liệu (ai thông báo, trong bao lâu — xác minh thời hạn pháp luật yêu cầu).

## Cấu hình & hạ tầng
- [ ] `npm audit --prod` không còn High/Critical chưa xử lý.
- [ ] Lockfile commit; CI dùng `--frozen-lockfile`.
- [ ] Preview deployment được bảo vệ (Vercel Deployment Protection — xác minh) và dùng Supabase project không phải production.
- [ ] Không có bucket public chứa dữ liệu chủ nhà.
- [ ] Không có `console.log` dữ liệu nhạy cảm trong code server.
