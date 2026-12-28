# SECURITY — Homi

> Phiên bản 2.0 · 2026-12-07. Áp dụng cho web, mobile, packages và Supabase.
> Quy trình audit chi tiết: skill `cybersecurity-audit`; mẫu RLS: skill `multi-tenant-security`.

## 1. Tài sản cần bảo vệ
| Tài sản | Mức nhạy cảm | Biện pháp chính |
|---|---|---|
| Dữ liệu kinh doanh của OWNER (phòng, hợp đồng, doanh thu) | Cao | RLS theo `owner_id`, kiểm tra quyền phía server |
| Dữ liệu cá nhân người thuê (SĐT, ngày sinh, quê quán) | Cao | RLS, không log PII, tối thiểu hóa khi gửi AI |
| Số CCCD, ảnh CCCD, giấy tờ xác minh chủ nhà | Rất cao | Chỉ lưu HMAC + 4 số cuối; ảnh ở bucket private; signed URL ngắn hạn |
| Dữ liệu tài chính (hóa đơn, thanh toán, webhook) | Rất cao | DB function + khóa dòng, idempotency, không DELETE, audit log |
| Secrets (Supabase secret key, SePay key, HMAC key, AI key) | Rất cao | Chỉ ở env server; không `NEXT_PUBLIC_*`/`EXPO_PUBLIC_*` |

## 2. Mô hình mối đe dọa (rút gọn)
| Mối đe dọa | Ví dụ | Kiểm soát |
|---|---|---|
| IDOR / truy cập chéo chủ nhà | Đổi `invoiceId` trên URL sang hóa đơn chủ khác | RLS + query luôn lọc theo session; test cross-owner |
| Người thuê xem dữ liệu người khác | Gọi API với `tenantId` khác | Policy dựa `private.my_tenant_ids()` |
| Giả mạo webhook | POST giả "đã thanh toán" | API key so sánh constant-time, chỉ server; xử lý theo `payment_code` |
| Xử lý webhook trùng | SePay retry | `unique (provider, provider_event_id)` + `apply_payment` idempotent |
| Frontend tự xác nhận thanh toán | Client gửi `status=paid` | Không có policy update `invoices.paid_amount`; chỉ DB function |
| Leo thang quyền | STAFF gọi action quản lý nhân viên | Capability check server + RLS theo vai trò |
| Lộ service key | Import `admin.ts` vào client | `import 'server-only'`; lint/review; key không có tiền tố public |
| Upload độc hại | SVG/HTML giả ảnh | Kiểm tra magic bytes, giới hạn 5 MB, tên ngẫu nhiên, bucket private |
| Prompt injection (AI) | Nội dung ghi chú điều khiển AI | Tool chạy bằng client RLS, xác nhận người dùng trước thao tác ghi |
| Lộ dữ liệu ở chế độ demo | Bật demo ở production | Banner bắt buộc, chỉ đọc, dữ liệu mẫu tách biệt, cấm ở production |

## 3. Xác thực & phiên
- Supabase Auth (email + mật khẩu; chính sách mật khẩu ở `passwordSchema`).
- Web: cookie session qua `@supabase/ssr`; `proxy.ts` (Next 16) làm mới session. Phía server dùng `auth.getUser()`
  hoặc `auth.getClaims()` (kiểm tra phiên bản) — **không** tin `getSession()`.
- Mobile: session lưu bằng `expo-secure-store` (xác minh giới hạn kích thước với tài liệu Expo); không lưu mật khẩu.
- Đăng xuất xóa session cả client và server.

## 4. Phân quyền (RBAC) — phản chiếu `packages/shared/src/permissions.ts`
`permissions.ts` chỉ dùng để ẩn/hiện UI; **thực thi thật** ở server action + RLS.

| Capability | SUPER_ADMIN | OWNER | MANAGER | STAFF | TENANT |
|---|:-:|:-:|:-:|:-:|:-:|
| dashboard.view | | ✓ | ✓ | ✓ | |
| property.manage | | ✓ | ✓ | | |
| room.view / room.manage | | ✓ / ✓ | ✓ / ✓ | ✓ / — | |
| tenant.view / tenant.manage | | ✓ / ✓ | ✓ / ✓ | ✓ / — | |
| contract.manage | | ✓ | ✓ | | |
| utility.record / utility.confirm | | ✓ / ✓ | ✓ / ✓ | ✓ / — | |
| invoice.view / invoice.manage | | ✓ / ✓ | ✓ / ✓ | ✓ / — | |
| payment.record / payment.view | | ✓ / ✓ | ✓ / ✓ | | |
| maintenance.view / maintenance.manage | | ✓ / ✓ | ✓ / ✓ | ✓ / ✓ | |
| employee.manage | | ✓ | | | |
| report.view | | ✓ | ✓ | | |
| subscription.manage / settings.manage | | ✓ / ✓ | | | |
| ai.use | | ✓ | ✓ | | |
| portal.view | | | | | ✓ |
| admin.view / admin.manage | ✓ / ✓ | | | | |

Phạm vi bổ sung: **MANAGER** thay mặt chủ nhà vận hành **mọi khu trọ** của chủ đó (trừ nhân viên, gói dịch vụ, cài đặt —
bảng trên); **STAFF** chỉ thấy khu trọ trong `employee_assignments` (không có gán = không thấy gì). Đây là hành vi thực thi
trong `private.has_owner_access` / `can_access_property` (xem DATABASE_DESIGN.md §RLS helpers; quyết định ghi ở DEEP_AUDIT.md S-M1).
Nhân viên `status <> 'active'` và nhân viên của chủ nhà bị khóa mất quyền ngay.

## 5. Row Level Security
- Bật RLS trên **mọi** bảng `public`; **không bao giờ tắt RLS để sửa lỗi**.
- Helper trong schema `private` (không expose qua API), `security definer`, `stable`, `set search_path = ''`:
  - `private.is_super_admin()`
  - `private.has_owner_access(owner_id uuid, roles text[])` — `auth.uid() = owner_id` (OWNER) hoặc nhân viên active có vai trò thuộc `roles`
  - `private.can_access_property(owner_id uuid, property_id uuid)` — OWNER hoặc nhân viên được gán khu
  - `private.my_tenant_ids()` — `tenants.id` có `user_id = auth.uid()`
- Policy tách theo lệnh (select/insert/update/delete), có `with check`; bọc `(select auth.uid())` để tối ưu.
- Bảng tài chính: không policy DELETE; `invoices.paid_amount` chỉ đổi qua `apply_payment()`/`reverse_payment()`.
- `audit_logs`: chỉ INSERT qua trigger; không UPDATE/DELETE.
- View dùng `security_invoker = true` để không bỏ qua RLS.
- Kiểm thử: `npm run db:validate` (PGlite) + pgTAP trong `backend/supabase/tests` — cross-owner, cross-tenant, nhân viên chưa gán.

## 6. Storage
| Bucket | Nội dung | Truy cập |
|---|---|---|
| `tenant-documents` | Ảnh CCCD, hợp đồng scan | Private; OWNER/MANAGER có quyền; signed URL ≤ 5 phút |
| `owner-verifications` | Giấy tờ xác minh chủ nhà | Private; chủ hồ sơ + SUPER_ADMIN |
| `meter-photos` | Ảnh đồng hồ | Private; phạm vi khu trọ |
| `maintenance-photos` | Ảnh sửa chữa | Private; người gửi + nhân sự phụ trách |
Object path bắt đầu bằng `{owner_id}/`; policy dùng `(storage.foldername(name))[1]`. Tên file ngẫu nhiên (UUID),
kiểm tra MIME bằng magic bytes, tối đa 5 MB (`UPLOAD_LIMITS`), không phục vụ SVG/HTML.
**Không dùng bucket public cho CCCD hoặc giấy tờ xác minh.**

## 7. Thanh toán & webhook
- Xác thực `Authorization: Apikey …` bằng so sánh constant-time (`verifySepayAuthorization`) — định dạng header xác minh với tài liệu SePay.
- Lưu sự kiện thô vào `payment_webhook_events` trước khi xử lý; `unique (provider, provider_event_id)`.
- `apply_payment()` khóa hóa đơn `FOR UPDATE`, không cộng trùng cùng sự kiện, `0 ≤ paid_amount ≤ total_amount`,
  tiền thừa ghi `match_status = 'overpaid'`.
- Thanh toán tiền mặt bắt buộc `idempotencyKey`; unique `(owner_id, idempotency_key)`.
- Client không có quyền ghi `payments`, `payment_webhook_events`, `invoices.paid_amount`.

## 8. Secrets & cấu hình
- `.env*` không commit (`.gitignore`); chỉ commit `.env.example` không chứa giá trị thật.
- Biến public: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `NEXT_PUBLIC_DATA_MODE`,
  `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `EXPO_PUBLIC_DATA_MODE`.
- Biến bí mật (chỉ server): `SUPABASE_SECRET_KEY`, `SEPAY_WEBHOOK_API_KEY`, `CRON_SECRET`, `ID_NUMBER_HMAC_KEY`, `GEMINI_API_KEY`, `ANTHROPIC_API_KEY`.
- Trợ lý AI gửi câu hỏi + kết quả công cụ (đã lược số điện thoại, CCCD, số tài khoản) tới nhà cung cấp AI đã chọn. Gói **miễn phí** của Gemini cho phép Google dùng nội dung để cải thiện sản phẩm → chỉ dùng với dữ liệu demo/thử; dữ liệu người thuê thật cần gói Gemini trả phí hoặc Claude. Gọi Gemini ở chế độ không lưu trạng thái (`generateContentStream`, không dùng Interactions API).
- Không chia sẻ credential giữa các AI agent qua prompt; agent không truy cập production.

## 9. Dữ liệu cá nhân & pháp lý
- Tuân thủ Nghị định 13/2023/NĐ-CP về bảo vệ dữ liệu cá nhân và Luật Bảo vệ dữ liệu cá nhân 2025 (hiệu lực dự kiến 01/01/2026)
  (xác minh với tài liệu chính thức).
- Thu thập tối thiểu; ghi nhận đồng ý (`tenants.id_consent_at`) trước khi xử lý CCCD; cho phép xuất/xóa dữ liệu theo yêu cầu
  (trừ bản ghi tài chính phải lưu).
- Không gửi dữ liệu thật của người thuê tới AI/OCR bên ngoài khi chưa cấu hình và chưa được chủ nhà đồng ý.

## 10. Audit log
Ghi `audit_logs` cho: thanh toán (ghi nhận, đảo), phát hành/hủy hóa đơn, tạo/thanh lý hợp đồng, thay đổi nhân viên/quyền,
duyệt xác minh, thay đổi gói. Trường: actor, action, entity, before/after (đã loại PII nhạy cảm), ip, user agent.

## 11. Chế độ demo
`DATA_MODE=demo` chỉ dùng cho phát triển/trình bày: dữ liệu mẫu tách biệt, banner luôn hiển thị, mọi ghi trả `DEMO_READ_ONLY`,
không kết nối Supabase. Cấm bật ở môi trường production.

## 12. Checklist trước release
- [ ] RLS bật mọi bảng, test cross-owner/cross-tenant pass
- [ ] Không có secret trong bundle client (`grep` build output)
- [ ] Header bảo mật/CSP cấu hình (skill `cybersecurity-audit`)
- [ ] Webhook test: sai key, trùng sự kiện, thiếu/thừa tiền
- [ ] Bucket private, signed URL ngắn hạn
- [ ] `npm audit` không có lỗ hổng mức cao chưa xử lý
- [ ] DATA_MODE ≠ demo ở production
