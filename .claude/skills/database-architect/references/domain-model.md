# SmartHost AI — Canonical Domain Model (tóm tắt cho skill)

**Nguồn sự thật theo thứ tự:** `packages/types/src/database.ts` + `enums.ts` (hợp đồng code) →
`backend/supabase/migrations/*` (phải khớp) → `docs/DATABASE_DESIGN.md` / `docs/ERD.md` (tài liệu cho người đọc).
File này chỉ tóm tắt để skill tra nhanh; khi lệch, sửa theo `packages/types` và báo lại.

## Quy ước chung
```sql
id          uuid primary key default gen_random_uuid(),
owner_id    uuid not null references public.profiles(id),   -- khóa cách ly (OWNER)
created_at  timestamptz not null default now(),
updated_at  timestamptz not null default now()               -- trigger set_updated_at()
```
- `owner_id` = `profiles.id` của chủ nhà. Không có bảng `organizations`.
- `tenants` = **người thuê phòng** (không phải "SaaS tenant").
- Vai trò (`user_roles.role`): `SUPER_ADMIN`, `OWNER`, `MANAGER`, `STAFF`, `TENANT`.
- RLS bật mọi bảng; index `(owner_id, …)` cho truy vấn danh sách; FK con→cha cùng chủ: `(owner_id, parent_id)` khi cần.
- Tiền `bigint` hậu tố `_amount`; trạng thái là `text` + CHECK khớp `enums.ts`.
- Master data: `status = 'archived'`; dữ liệu tài chính không DELETE.

## Bảng (29)
| Nhóm | Bảng | Cột/ ràng buộc chính |
|---|---|---|
| Người dùng | `profiles` | `id = auth.users.id`, `full_name`, `email`, `phone`, `avatar_url` |
| | `user_roles` | `user_id`, `role`; unique `(user_id, role)` |
| Tài sản | `properties` | khu nhà trọ: `name`, `address`, `ward`, `district`, `province`, `status` |
| | `buildings` | `property_id`, `name`, `code`, `floors_count`, `status` |
| | `floors` | `building_id`, `name`, `level`; unique `(building_id, level)` |
| | `rooms` | `property_id`, `building_id`, `floor_id`, `code`, `area_m2`, `base_rent_amount`, `deposit_amount`, `max_occupants`, `status` (`vacant`/`occupied`/`reserved`/`maintenance`), `amenities text[]`; unique `(building_id, code)` |
| | `room_qr_codes` | `room_id`, `token_hash` unique, `purpose` (`room_info`/`tenant_onboarding`/`maintenance_report`), `expires_at`, `revoked_at` |
| Người thuê | `tenants` | `user_id` (nullable), `full_name`, `phone`, `email`, `date_of_birth`, `gender`, `id_number_hash`, `id_number_last4`, `id_consent_at`, `permanent_address`, `occupation`, `emergency_contact_*`, `status` (`active`/`inactive`) |
| Hợp đồng | `rental_contracts` | `room_id`, `primary_tenant_id`, `contract_no`, `start_date`, `end_date`, `rent_amount`, `deposit_amount`, `billing_day` 1–28, `payment_due_days`, `status` (`draft`/`active`/`expired`/`terminated`); exclusion: không trùng thời gian `active` trên cùng phòng |
| | `contract_tenants` | PK `(contract_id, tenant_id)`, `is_primary`, `joined_at`, `left_at` |
| Điện nước | `utility_rates` | `property_id` (null = mặc định), `utility_type` (`electricity`/`water`), `pricing_model` (`flat`/`tiered`), `unit_price_amount`, `tiers jsonb`, `effective_from/to` |
| | `utility_readings` | `room_id`, `utility_type`, `period`, `previous_value`, `current_value`, `meter_reset`, `photo_path`, `source` (`manual`/`ocr`), `ocr_confidence`, `confirmed_by/at`; unique `(room_id, utility_type, period)` |
| Dịch vụ | `services` | Wi-Fi, rác, gửi xe…: `code`, `unit`, `pricing_type` (`fixed`/`per_person`/`metered`), `unit_price_amount` |
| | `room_services` | `room_id`, `service_id`, `unit_price_amount` (ghi đè), `quantity`; unique `(room_id, service_id)` |
| Thanh toán | `bank_accounts` | tài khoản nhận tiền: `bank_bin`, `bank_code`, `account_number`, `account_name`, `is_default` |
| | `invoices` | `contract_id`, `room_id`, `tenant_id`, `invoice_no`, `period`, `issue_date`, `due_date`, `status`, `subtotal_amount`, `discount_amount`, `total_amount`, `paid_amount`, `payment_code` unique; unique `(contract_id, period)` where `status <> 'void'`; `0 <= paid_amount <= total_amount` |
| | `invoice_items` | `invoice_id`, `item_type` (`rent`/`electricity`/`water`/`service`/`other`/`discount`), `quantity`, `unit_price_amount`, `amount`, `sort_order` |
| | `payments` | `invoice_id`, `amount > 0`, `method`, `status` (`confirmed`/`reversed`), `paid_at`, `webhook_event_id`, `idempotency_key`; unique `(owner_id, idempotency_key)`; unique `(webhook_event_id, invoice_id)` where confirmed |
| | `payment_webhook_events` | `owner_id` (nullable tới khi xác định), `provider`, `provider_event_id`, `account_number`, `amount`, `content`, `transfer_type`, `payload jsonb`, `match_status`, `matched_invoice_id`; **unique `(provider, provider_event_id)`** |
| Vận hành | `maintenance_requests` | `room_id`, `tenant_id`, `reported_by`, `title`, `category`, `priority`, `status`, `assigned_employee_id`, `photo_paths`, `cost_amount` |
| | `employees` | `user_id`, `full_name`, `email`, `role` (`MANAGER`/`STAFF`), `status` (`invited`/`active`/`disabled`) |
| | `employee_assignments` | `employee_id`, `property_id`, `building_id` (null = cả khu) |
| | `notifications` | `recipient_user_id`, `type`, `title`, `body`, `channel`, `status`, `attempts`, `read_at` |
| Nền tảng | `owner_verifications` | `status` (`pending`/`approved`/`rejected`), `business_name`, `tax_code`, `document_paths`, `reviewed_by` |
| | `subscription_plans` | toàn cục (không `owner_id`): `code`, `price_*_amount`, `max_properties`, `max_rooms`, `max_employees`, `ai_monthly_quota`, `features` |
| | `subscriptions` | `plan_id`, `status`, `current_period_start/end` |
| | `audit_logs` | append-only: `actor_id`, `action`, `entity_type`, `entity_id`, `before`, `after`, `ip`, `user_agent` |
| AI | `ai_conversations`, `ai_messages` | lịch sử chat theo `owner_id` + `user_id` |

## Trạng thái hóa đơn
`draft → issued → partially_paid → paid`; `issued/partially_paid → overdue` (`mark_overdue_invoices()`);
trả một phần khi `overdue` → vẫn `overdue`; `draft/issued → void` chỉ khi `paid_amount = 0`.
`payment_code` = `SH` + 8 ký tự Crockford base32 (`packages/shared/src/payment-code.ts`).

## Hàm DB cốt lõi
`private.is_super_admin()`, `private.has_owner_access(owner_id, roles)`, `private.can_access_property(owner_id, property_id)`,
`private.my_tenant_ids()` (helper RLS); `apply_payment()`, `reverse_payment()`, `void_invoice()`, `mark_overdue_invoices()`,
tạo hợp đồng / tòa nhà + tầng / hóa đơn nguyên tử. Tên và chữ ký chính xác: xem `backend/supabase/migrations` và `docs/DATABASE_DESIGN.md`.

## Storage (private)
Object path bắt đầu bằng `{owner_id}/`; policy dùng `(storage.foldername(name))[1]`. Tên bucket: theo migration/`docs/DATABASE_DESIGN.md`.
