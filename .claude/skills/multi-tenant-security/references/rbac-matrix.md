# SmartHost AI — RBAC Matrix

Nguồn sự thật về quyền ở mức dữ liệu. Capability cho UI: `packages/shared/src/permissions.ts` (bản tóm tắt ở
`docs/SECURITY.md §4`). RLS policy, guard phía server và UI phải khớp bảng này. Thay đổi quyền = sửa file này,
`permissions.ts` và migration trong cùng PR.

## Vai trò
| Vai trò | Nguồn | Phạm vi |
|---|---|---|
| `SUPER_ADMIN` | `user_roles` | Quản trị nền tảng: tài khoản, xác minh chủ nhà, gói dịch vụ, nhật ký. Không đọc dữ liệu kinh doanh chi tiết của chủ nhà qua RLS trừ khi có chức năng admin có audit |
| `OWNER` | `user_roles` + `owner_id = auth.uid()` | Toàn bộ dữ liệu có `owner_id` của mình; tài khoản ngân hàng, gói, nhân viên |
| `MANAGER` | `employees.role = 'MANAGER'`, `status = 'active'` | Khu trọ được gán (`employee_assignments`); vận hành + tài chính; không quản lý nhân viên/gói/cài đặt |
| `STAFF` | `employees.role = 'STAFF'`, `status = 'active'` | Khu trọ được gán; xem phòng/người thuê/hóa đơn, ghi chỉ số, xử lý sửa chữa |
| `TENANT` | `tenants.user_id` + `contract_tenants` | Chỉ hợp đồng, hóa đơn, thanh toán, chỉ số, yêu cầu sửa chữa, thông báo của chính mình |

Nhân viên không có dòng `employee_assignments` → không thấy khu trọ nào. Nhân viên `invited`/`disabled` → không có quyền.

Ký hiệu: **R** đọc · **C** tạo · **U** sửa · **D** xóa/lưu trữ · **A** hành động đặc biệt · `—` không quyền ·
`(P)` giới hạn khu trọ được gán · `(own)` chỉ của chính mình.

## Ma trận
| Tài nguyên | OWNER | MANAGER | STAFF | TENANT | SUPER_ADMIN |
|---|---|---|---|---|---|
| `profiles` | R U (own) | R U (own) | R U (own) | R U (own) | R |
| `user_roles` | R (own) | R (own) | R (own) | R (own) | R C U D |
| `properties`, `buildings`, `floors` | R C U D | R C U (P) | R (P) | R (own, tên/địa chỉ) | R (thống kê) |
| `rooms` | R C U D | R C U (P) | R (P) | R (own) | — |
| `room_qr_codes` | R C U (A1) | R C U (P) | R (P) | — | — |
| `tenants` | R C U D | R C U (P) | R (P) | R U (own, A2) | — |
| `tenants` — CCCD (hash, ảnh) | R (A3) | R (P, A3) | — | R (own) | — |
| `rental_contracts`, `contract_tenants` | R C U | R C U (P) | R (P) | R (own) | — |
| `utility_rates`, `services`, `room_services` | R C U D | R C U (P) | R (P) | R (own) | — |
| `utility_readings` | R C U | R C U (P) | R C U (P) (A4) | R (own) | — |
| `invoices`, `invoice_items` | R C U (A5) | R C U (P, A5) | R (P) | R (own, trừ `draft`) | — |
| `payments` | R C (A6) | R C (P, A6) | — | R (own) | R (A7) |
| `payment_webhook_events` | R U (A8) | R (P) | — | — | R |
| `bank_accounts` | R C U D (A9) | R | — | R (tài khoản nhận tiền trên hóa đơn của mình) | — |
| `maintenance_requests` | R C U | R C U (P) | R U (P) | R C (own) | — |
| `employees`, `employee_assignments` | R C U D | R | R (own) | — | R |
| `notifications` | R U (own) | R U (own) | R U (own) | R U (own) | R C |
| `owner_verifications` | R C (own) | — | — | — | R U (A10) |
| `subscription_plans` | R | R | R | — | R C U |
| `subscriptions` | R U | R | — | — | R U |
| `audit_logs` | R (own owner_id) | R (P) | — | — | R |
| `ai_conversations`, `ai_messages` | R C (own) | R C (own) | — | — | — |

## Ghi chú hành động đặc biệt
- **A1** Tạo QR sinh token ngẫu nhiên; chỉ lưu `token_hash`; thu hồi bằng `revoked_at`.
- **A2** TENANT chỉ sửa thông tin liên hệ (`phone`, `email`) của chính mình.
- **A3** Xem ảnh CCCD: signed URL ngắn hạn + ghi `audit_logs` (`action = 'tenant.id_document.view'`).
- **A4** STAFF tạo/sửa chỉ số khi kỳ chưa có hóa đơn `issued`; xác nhận OCR (`confirmed_by`) cần MANAGER+.
- **A5** Sửa ở `draft`; `issue`/`void` là hành động riêng có audit. Không ai DELETE hóa đơn.
- **A6** Ghi thanh toán tiền mặt/đảo thanh toán chỉ qua `apply_payment()`/`reverse_payment()`; không UPDATE số tiền, không DELETE.
- **A7** SUPER_ADMIN chỉ xem giao dịch tổng hợp phục vụ hỗ trợ/đối soát nền tảng.
- **A8** Chỉ cập nhật `match_status` (`manual`, `ignored`) qua server action; không sửa `amount`/`content`/`payload`.
- **A9** Thêm/sửa tài khoản nhận tiền: chỉ OWNER, yêu cầu đăng nhập lại gần đây, ghi audit, gửi thông báo — vector gian lận chuyển hướng tiền.
- **A10** Duyệt/từ chối có lý do, ghi `reviewed_by`, audit.

## Ánh xạ sang code
```ts
// packages/shared/src/permissions.ts — capability cho UI
can(session.roles, "invoice.manage");
// frontend/web: guard phía server (ví dụ) — ownerId lấy từ session, không từ input
const session = await requireOwnerSession("payment.record");
```
Ánh xạ sang SQL: `private.has_owner_access(owner_id, array['OWNER','MANAGER'])`, `private.can_access_property(owner_id, property_id)`,
`id in (select private.my_tenant_ids())` — xem rls-patterns.md.
