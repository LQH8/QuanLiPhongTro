# DATABASE_DESIGN.md — Homi

> Thiết kế cơ sở dữ liệu **chính thức**. Nguồn sự thật theo thứ tự: `backend/supabase/migrations/*.sql` (đã chạy) →
> tài liệu này → `packages/types/src/database.ts` (kiểu TypeScript phải khớp migration).
> Mọi thay đổi schema = migration mới + cập nhật tài liệu này + `docs/ERD.md` trong cùng PR.
> Sơ đồ quan hệ: [ERD.md](ERD.md).

## 1. Nguyên tắc

| Quy tắc | Áp dụng |
|---|---|
| Cách ly dữ liệu | `owner_id uuid` = `profiles.id` của OWNER, có trên mọi bảng nghiệp vụ. Không bao giờ nhận `owner_id` từ client. |
| Chống tham chiếu chéo chủ nhà | Mỗi bảng có `unique (owner_id, id)`; bảng con tham chiếu `(owner_id, parent_id)` → DB tự chặn gắn phòng của chủ A vào hợp đồng của chủ B. |
| RLS | Bật trên **cả 32 bảng** (29 nghiệp vụ + `auth_events`, `telemetry_events`, `tenant_invitations`). Policy tách theo lệnh (select/insert/update/delete), dùng `(select auth.uid())`. |
| Ghi dữ liệu nhạy cảm | Hợp đồng, hóa đơn, thanh toán chỉ thay đổi qua hàm `SECURITY DEFINER` có kiểm tra quyền bên trong; client không có quyền INSERT/UPDATE trực tiếp. |
| Tiền | `bigint` VND, hậu tố `_amount`. `0 ≤ paid_amount ≤ total_amount`. Công thức tính chỉ ở `packages/shared/src/billing.ts`. |
| Thời gian | `timestamptz` (UTC); ngày nghiệp vụ theo `Asia/Ho_Chi_Minh` (`private.today_vn()`); kỳ hóa đơn `period date` = ngày 1. |
| Enum | `text` + `CHECK` (dễ migrate hơn Postgres enum); giá trị đồng bộ với `packages/types/src/enums.ts`. |
| Dữ liệu tài chính | Không DELETE: hóa đơn `void`, thanh toán `reversed`; `audit_logs` chỉ ghi thêm. |
| Thuật ngữ | `tenants` = **người thuê phòng**. "Multi-tenant" trong tài liệu kiến trúc = nhiều **chủ nhà** (owner). |

## 2. Danh sách bảng (34 nghiệp vụ + 3 bảng hệ thống/bảo mật)

### Danh tính, phân quyền, gói dịch vụ
| Bảng | Mục đích | Ràng buộc chính |
|---|---|---|
| `profiles` | 1–1 với `auth.users` (họ tên, email, SĐT, `address` = địa chỉ thường trú in trên hợp đồng — 20261228000100); `locked_at`, `locked_reason`, `locked_by` = SUPER_ADMIN khóa tài khoản chủ nhà | tạo bởi trigger `on_auth_user_created`; khóa/mở **chỉ** qua `admin_set_owner_lock` (lý do 5–500 ký tự, `locked_at`/`locked_reason`/`locked_by` cùng rỗng hoặc cùng có) |
| `user_roles` | Vai trò nền tảng: SUPER_ADMIN, OWNER, MANAGER, STAFF, TENANT | `unique (user_id, role)`; client không ghi được |
| `subscription_plans` | Gói free / pro / business + giới hạn | dữ liệu tham chiếu trong migration 1100 |
| `subscriptions` | Gói của từng chủ nhà | tối đa 1 gói "sống" / chủ nhà; ghi **chỉ** qua `admin_set_owner_plan` (20261230000100). Quá `current_period_end` không tự hạ gói — admin xem ngày ở `/admin/owners` |
| `owner_verifications` | Hồ sơ xác minh chủ nhà | tối đa 1 hồ sơ `pending` / chủ nhà; từ chối phải có lý do |
| `employees` | MANAGER / STAFF của chủ nhà (lời mời → active) | `unique (owner_id, email)`, `(owner_id, user_id)` |
| `employee_assignments` | Gán nhân viên vào khu trọ / tòa nhà | STAFF chỉ thấy khu được gán |

### Tài sản
| Bảng | Mục đích | Ràng buộc chính |
|---|---|---|
| `properties` | Khu nhà trọ; `fire_safety_checklist` jsonb = danh sách tự kiểm tra PCCC + `checkedOn` (20261228000300) | giới hạn số khu theo gói; checklist là object ≤ 4096 byte |
| `buildings` | Tòa nhà | `unique (property_id, code)` |
| `floors` | Tầng | `unique (building_id, level)`; tạo cùng tòa nhà |
| `rooms` | Phòng | `unique (building_id, code)`; FK `(owner_id, property_id, building_id)` đảm bảo phòng cùng khu với tòa nhà; giới hạn số phòng theo gói (chỉ đếm phòng đang dùng); `status='occupied'` chỉ do hàm hợp đồng đặt (trigger `guard_room_status`); `archived_at` (20261225000100) = **Ngừng sử dụng**: ẩn khỏi danh sách/3D/lấp đầy, không tính vào gói, không nhận hợp đồng hay chỉ số mới (trigger `guard_room_active` → `ROOM_ARCHIVED`), chỉ đổi qua `archive_room`/`restore_room` (trigger `guard_room_archive` → `ROOM_ARCHIVE_MANAGED`) |
| `room_qr_codes` | QR riêng từng phòng | chỉ lưu `token_hash` (sha256), token gốc hiển thị một lần |
| `room_assets` | Thiết bị bàn giao của phòng (20261224000100): tên, `category`, `quantity` 1–999, `condition` (`good` Tốt / `needs_maintenance` Cần bảo trì / `broken` Hỏng), `compensation_amount` = đền bù **mỗi cái** (VND), ghi chú | FK `(owner_id, room_id) → rooms` cascade; trigger `guard_room_asset_staff` (không đổi phòng/chủ; người không phải OWNER/MANAGER chỉ đổi `condition`, `note` — `ASSET_FIELD_FORBIDDEN`); audit. Nguồn đối chiếu quyết toán trả phòng, **không** tự sinh khoản thu |

### Người thuê & hợp đồng
| Bảng | Mục đích | Ràng buộc chính |
|---|---|---|
| `tenants` | Người thuê; `user_id` khi có tài khoản portal; `residence_registered_on` / `residence_expires_on` = đăng ký tạm trú (20261228000300) | CCCD: chỉ `id_number_hash` (HMAC) + `id_number_last4`; có hash thì bắt buộc `id_consent_at` |
| `rental_contracts` | Hợp đồng thuê; `deposit_refund_days` (0–90, mặc định 30), `notice_days` (0–180, mặc định 30), `payment_method` (`bank_transfer`/`cash`/`both`) — 20261228000100. `signed_at` chỉ được đặt khi văn bản `contract` mới nhất có đủ chữ ký chủ nhà + người thuê chính. 20261228000200: `termination_type` (`expired`/`mutual`/`tenant_unilateral`/`owner_unilateral`), `termination_ground`, `termination_notice_on`; `next_rent_amount` + `next_rent_from` (cùng null hoặc cùng có) = giá thuê mới theo phụ lục, `prev_rents` = các mức giá trước đó và ngày thôi áp dụng (đổi giá lần hai không tính lại những ngày đã ở); hóa đơn chia tháng quanh các mốc (`calcRentSegments`), giá đang áp dụng đọc qua `currentRent()` `transferred_from` (20270105000100) = hợp đồng phòng cũ khi khách chuyển phòng, mỗi hợp đồng cũ chỉ có một hợp đồng nối tiếp. | **exclusion constraint**: không trùng thời gian hợp đồng `active` trên cùng phòng; `end_date > start_date` |
| `contract_documents` | Văn bản hợp đồng / phụ lục / thông báo (20261228000100): `kind`, `version` (tăng theo hợp đồng), `content` jsonb (bản chụp `ContractDocumentContent`, template `homi-contract-v1`), `content_hash` = sha256(`content::text`) do DB tính | `unique (contract_id, kind, version)`; **bất biến** (trigger chặn UPDATE/DELETE); chỉ ghi qua `issue_contract_document`; RLS đọc: OWNER/MANAGER của chủ nhà hoặc người thuê theo `my_contract_ids()`; audit |
| `contract_amendments` | Phụ lục gia hạn (20261228000200): `old_end_date`→`new_end_date`, `old_rent_amount`, `new_rent_amount` + `rent_from` (null = giữ giá), ghi chú, `status` proposed → accepted / declined / cancelled, `accepted_method` (`portal`/`paper`) | tối đa 1 phụ lục `proposed` mỗi hợp đồng; chỉ ghi qua `propose_contract_amendment` / `respond_contract_amendment` / `confirm_paper_amendment` / `cancel_contract_amendment`; hợp đồng không đổi trước khi được chấp nhận; RLS đọc: OWNER/MANAGER hoặc người thuê theo `my_contract_ids()`; audit |
| `consent_records` | Bằng chứng đồng ý dữ liệu CCCD (20261228000300): `purpose` = `identity_contract`, `channel` (`portal`/`paper`), `granted_at`, `withdrawn_at` | tối đa 1 bản ghi còn hiệu lực theo (người thuê, mục đích, kênh); tạo bởi trigger `record_id_consent`, không ghi trực tiếp |
| `property_listings` | Link công khai phòng trống theo khu trọ (20261229000100): `slug` ngẫu nhiên 16 hex, `is_active`, `contact_phone`, `intro` | 1 link/khu; ghi qua `save_property_listing`; `anon` không đọc bảng |
| `viewing_requests` | Lịch hẹn xem phòng của khách vãng lai: tên, điện thoại, giờ muốn xem, `status` new → confirmed → done / cancelled | dữ liệu cá nhân: OWNER/MANAGER đọc và chỉ đổi được `status`; bản ghi quá 180 ngày bị cron hằng đêm xóa (và ở lần có yêu cầu kế tiếp của chủ nhà đó); **không** ghi `audit_logs` để việc xóa có hiệu lực |
| `contract_signatures` | Chữ ký từng bên trên một phiên bản: `party` (`owner`/`tenant`), `tenant_id`, `signer_name`, `method` (`in_app`/`portal`/`paper`), `document_hash` (chụp lại), `evidence_path` (ảnh/PDF bản giấy) | unique một lần mỗi (văn bản, bên, người thuê); bất biến; chỉ ghi qua `sign_contract_document` / `record_paper_signature`; ký phiên bản cũ → `DOCUMENT_SUPERSEDED`; RLS đọc như văn bản |
| `contract_tenants` | Người ở cùng hợp đồng | PK `(contract_id, tenant_id)`; trigger `guard_room_capacity` chặn vượt `rooms.max_occupants` (`ROOM_FULL`, 20261228000100); `joined_at` / `left_at` — thêm/bớt người ở ghép chỉ qua `add_contract_tenant` / `end_contract_tenant` (20261226000100); số người tính phí theo đầu người = người có mặt trong kỳ |
| `contract_requests` | Người thuê gửi chủ nhà: `renewal` (gia hạn — `desired_date` = ngày hết hạn mới) / `move_out` (báo chuyển đi — ngày trả phòng); `status` pending → accepted / declined | FK kép `(owner_id, contract_id)`, `(owner_id, tenant_id)`; tối đa 1 yêu cầu `pending` mỗi (hợp đồng, loại); không có quyền ghi trực tiếp — chỉ qua `create_contract_request` / `respond_contract_request`; RLS đọc: OWNER/MANAGER của chủ nhà, người thuê của chính mình |

### Điện nước, dịch vụ, hóa đơn, thanh toán
| Bảng | Mục đích | Ràng buộc chính |
|---|---|---|
| `utility_rates` | Đơn giá điện/nước: `flat` hoặc `tiered` (bậc thang jsonb) | theo khu hoặc mặc định toàn chủ nhà; có hiệu lực từ ngày |
| `utility_readings` | Chỉ số đồng hồ theo kỳ | `unique (room_id, utility_type, period)`; chỉ số mới ≥ cũ trừ khi `meter_reset`. Người thuê không đọc bảng trực tiếp mà qua `my_utility_readings()` (20270108000100): chỉ các tháng mình ở (gồm phòng đã rời), tháng chuyển đến / chuyển đi cắt theo số chốt trong `meter_handovers`, cùng cách chia với hóa đơn |
| `meter_handovers` | Chỉ số chốt khi trả phòng (20261226000100) và số lúc nhận phòng (20270105000100), phân biệt bằng `kind` (`move_out`/`move_in`): `contract_id`, `room_id`, `utility_type` (`electricity`/`water`), `reading_value` ≥ 0, `read_on` | `unique (contract_id, utility_type, kind)`; FK kép tới hợp đồng/phòng `on delete restrict`; **chỉ ghi qua** `terminate_rental_contract(..., p_final_readings)`; RLS đọc `can_access_room`; audit. Khi sinh hóa đơn tháng có đổi khách giữa tháng, số chốt chia tiêu thụ: hợp đồng cũ đến số chốt, hợp đồng mới từ số chốt đến số cuối tháng |
| `handover_reports` | Biên bản nhận / trả phòng (20261227000100): `kind` (`move_in`/`move_out`), `status` (`draft`/`completed`), ghi chú, `tenant_signed_name`, đường dẫn 2 chữ ký, `completed_at` `meter_values` (jsonb) giữ số điện nước lúc nhận phòng khi còn nháp; hai bên ký xong mới ghi vào `meter_handovers`. | `unique (contract_id, kind)`; FK kép tới hợp đồng/phòng `on delete restrict`; chỉ ghi qua `save_handover_report` / `complete_handover_report`; ký xong thì khóa (`HANDOVER_LOCKED`); RLS đọc: phía chủ `can_access_room`, người thuê theo `my_contract_ids()`; audit |
| `handover_items` | Thiết bị trong biên bản: `asset_id` (null nếu thiết bị đã xóa), tên, số lượng, tình trạng, `unit_compensation_amount` (chụp lại), `damaged_quantity` ≤ số lượng, `charge_amount` (chỉ biên bản trả phòng), ≤ 3 `photo_paths` | FK `(owner_id, report_id)` cascade; đọc theo biên bản; audit |
| `deposit_settlements` | Quyết toán cọc: `deposit = debt_offset + damage_covered + refund`, `damage = damage_covered + damage_unpaid`, `refund_method` (`cash`/`bank_transfer`, bắt buộc khi có hoàn) | `unique (contract_id)`; chỉ ghi qua `settle_deposit`; không sửa/xóa; RLS như `handover_reports`; audit |
| `services` | Wi-Fi, rác, gửi xe… | `unique (owner_id, code)` |
| `room_services` | Dịch vụ áp dụng cho phòng (có thể ghi đè giá) | `unique (room_id, service_id)` |
| `bank_accounts` | Tài khoản nhận tiền (VietQR) | `unique (bank_bin, account_number)`; 1 tài khoản mặc định / chủ nhà |
| `invoices` | Hóa đơn tháng | `unique (contract_id, period) where status<>'void'` (sinh hóa đơn idempotent); `payment_code` duy nhất toàn hệ thống (`SH` + 8 ký tự Crockford); `total = max(subtotal − discount, 0)`; `0 ≤ paid ≤ total` |
| `invoice_items` | Dòng hóa đơn | `discount` âm, còn lại ≥ 0 |
| `payment_webhook_events` | Mọi biến động SePay nhận được (kể cả trùng, tiền ra) | **`unique (provider, provider_event_id)`** — chống xử lý trùng |
| `payments` | Thanh toán đã xác nhận / đã đảo; `method` `bank_transfer` / `cash` / `other` / `deposit` (trừ cọc — chỉ `settle_deposit` tạo, không đảo được) | `unique (owner_id, idempotency_key)`; `unique (webhook_event_id, invoice_id) where confirmed` |

### Vận hành, nhật ký, AI
| Bảng | Mục đích |
|---|---|
| `maintenance_requests` | Yêu cầu sửa chữa (người thuê hoặc nhân viên tạo); ảnh trong bucket riêng tư. Đánh giá 1–5 sao: `rating`, `rating_comment` (≤ 500), `rated_at`, `rated_by` — chỉ qua `rate_maintenance_request` (trigger `guard_maintenance_rating` chặn client sửa các cột này). `resolution_note` (≤ 1000, 20261230000100): ghi chú của người xử lý, người báo đọc được |
| `notifications` | Thông báo in-app/email/push/Zalo (outbox); người nhận chỉ được sửa `read_at`, `status` |
| `push_subscriptions` | (20270101000100) Trình duyệt / điện thoại đã bật thông báo đẩy. Cách ly theo `user_id`, không có `owner_id` (nhân viên có thể làm cho nhiều chủ nhà). `endpoint` chỉ nhận máy chủ của Google, Mozilla, Apple, Microsoft; client không đọc được `p256dh`, `auth`; tối đa 10 thiết bị/người |
| `private.push_queue` | (20270101000100) Thông báo chờ đẩy; trigger `queue_push` ghi, client không truy cập được. Xem `docs/PUSH_NOTIFICATIONS.md` |
| `private.push_tickets` | (20270102000100) Biên nhận Expo chờ kiểm tra; client không truy cập được. Dòng app trong `push_subscriptions` có `endpoint` = `ExponentPushToken[...]`, `p256dh` và `auth` để trống |
| `sepay_connections` | (20270103000100) Khóa webhook SePay riêng của từng chủ nhà, mỗi chủ nhà một dòng. Chỉ lưu `key_hash` (SHA-256, client không đọc được cột này) và 4 ký tự cuối; `last_used_at` = lần gần nhất SePay gọi bằng khóa đó. Ghi chỉ qua `save_sepay_key` / `delete_sepay_key` |
| `expenses` | (20270104000300) Chi phí chủ nhà tự ghi: `category`, `amount` (VND), `spent_on`, `property_id` null = dùng chung mọi khu. Không sửa, không xóa: ghi sai thì `void_expense` kèm lý do rồi ghi lại. OWNER / MANAGER đọc qua RLS; ghi chỉ qua hàm. Tiền sửa chữa (`maintenance_requests.cost_amount`) được cộng ở lớp đọc, không chép sang đây |
| `rooms.photo_paths` | (20270104000200) Tối đa 6 đường dẫn ảnh trong bucket private `room-photos` (`{owner}/{room}/{uuid}.jpg`), ảnh đầu là ảnh bìa. Khách vãng lai chỉ mở được ảnh khi phòng đang trống và link của khu đang mở |
| `invoices.kind` | (20270104000100) `monthly` hoặc `supplementary` (hóa đơn bổ sung). Mỗi hợp đồng + kỳ có tối đa một hóa đơn `monthly` còn hiệu lực và một bản nháp `supplementary` |
| `audit_logs` | Nhật ký bất biến cho `invoices`, `payments`, `rental_contracts`, `bank_accounts` (trigger) |
| `ai_conversations`, `ai_messages` | Lượt dùng trợ lý AI (20261226000200): mỗi câu hỏi phía chủ nhà = 1 dòng `user` (đếm hạn mức) + 1 dòng `assistant` (mang `tokens_in`/`tokens_out`); **không lưu nội dung** (`content = ''`); 1 cuộc trò chuyện / người / tháng. Client chỉ đọc của chính mình; mọi ghi qua `record_ai_usage` (đã thu hồi INSERT/UPDATE/DELETE, xóa lịch sử không reset được hạn mức) |

### Hệ thống / bảo mật
| Bảng | Mục đích | Ràng buộc chính |
|---|---|---|
| `auth_events` | Nhật ký xác thực (chỉ backend ghi) | bất biến; admin + chính chủ đọc |
| `telemetry_events` | Telemetry client (best effort) | idempotent theo `event_id`; chỉ admin đọc |
| `cron_runs` | Nhật ký mỗi lần chạy tác vụ định kỳ (`job_name`, `status` running/succeeded/failed, `rows_affected`, `error` ngắn) | chỉ server (secret key) ghi; chỉ SUPER_ADMIN đọc; không chứa dữ liệu chủ nhà |
| `tenant_invitations` | Lời mời liên kết tài khoản cổng thông tin cho người thuê | 1 lời mời `pending`/người thuê; hết hạn 14 ngày; chỉ ghi qua `invite_tenant_account` / `accept_tenant_invitation`; OWNER/MANAGER đọc |

Vector store cho RAG (pgvector) **chưa** có trong migration — thêm ở Phase 6 bằng migration riêng.

## 3. Mô hình phân quyền (RLS)

Hàm trợ giúp trong schema `private` (không expose qua API), `SECURITY DEFINER`, `search_path = ''`:

| Hàm | Ý nghĩa |
|---|---|
| `private.is_super_admin()` | user có vai trò SUPER_ADMIN |
| `private.has_owner_access(owner_id, roles[])` | là OWNER đó (`auth.uid() = owner_id`) hoặc nhân viên **active** của chủ đó với vai trò trong `roles` |
| `private.can_access_property(owner_id, property_id)` | OWNER/MANAGER: mọi khu; STAFF: chỉ khu được gán |
| `private.can_access_room(owner_id, room_id)` | như trên, theo phòng |
| `private.my_tenant_ids()` / `my_contract_ids()` / `my_room_ids()` | dữ liệu người thuê của chính user đăng nhập |
| `private.is_tenant_of_owner(owner_id)` | user là người thuê của chủ đó (đọc tài khoản ngân hàng để hiện QR, tải ảnh sửa chữa) |
| `private.owner_is_locked(owner_id)` | chủ nhà bị SUPER_ADMIN khóa. `has_owner_access`, `can_access_property`, `accessible_owner_ids`, `staff_property_ids`, `staff_room_ids` (bản 20261216000700) trả **false/rỗng** khi chủ nhà bị khóa → chủ nhà và mọi nhân viên mất toàn bộ quyền phía quản lý; quyền người thuê (`my_*_ids`) không đổi. Migration sau thay các hàm này **phải giữ** điều kiện khóa |

Ma trận tóm tắt (R = đọc, W = ghi trực tiếp, F = chỉ qua hàm):

| Dữ liệu | OWNER | MANAGER | STAFF | TENANT | SUPER_ADMIN |
|---|---|---|---|---|---|
| Khu / tòa / tầng / phòng | R W | R W | R (khu được gán) | R (phòng đang thuê + địa chỉ) | R |
| Thiết bị bàn giao (`room_assets`) | R W | R W | R + đổi tình trạng/ghi chú (khu được gán) | R (phòng đang thuê) | — |
| Người thuê | R W | R W | R | R (hồ sơ của mình) | — (chỉ số liệu tổng qua RPC) |
| Hợp đồng | R F | R F | R (khu được gán) | R (của mình) | — |
| Chỉ số điện nước | R W | R W | R W (khu được gán) | R (phòng của mình) | — |
| Hóa đơn | R F | R F | R (khu được gán) | R (của mình, trừ nháp) | — |
| Thanh toán | R F | R F | — | R (của mình) | R |
| Webhook SePay | R | R | — | — | R |
| Nhân viên | R W | R | R | — | — |
| Tài khoản ngân hàng | R W | R | — | R (của chủ nhà mình) | — |
| Sửa chữa | R W | R W | R W (khu được gán) | R + F (tạo cho phòng mình) | — |
| Gói / xác minh | R + W (nộp) | — | — | — | R + F (duyệt) |
| Nhật ký audit | R | — | — | — | R |

Ma trận chi tiết theo chức năng: `.claude/skills/multi-tenant-security/references/rbac-matrix.md`.

## 4. Hàm nghiệp vụ (RPC)

Lỗi nghiệp vụ: `errcode P0001` + message là mã ổn định; thiếu quyền: `42501 FORBIDDEN` (dùng cả cho "không tìm thấy" để không lộ dữ liệu tồn tại). Bảng ánh xạ sang thông báo tiếng Việt: `backend/api/src/errors.ts`.

| Hàm | Ai gọi | Ghi chú |
|---|---|---|
| `current_session_context()` | mọi user | vai trò + `owner_id` phạm vi (OWNER: chính mình; MANAGER/STAFF: chủ thuê mình) |
| `create_building_with_floors(property, name, code, floors)` | OWNER, MANAGER | security invoker — RLS kiểm quyền |
| `create_rental_contract(...)` | OWNER, MANAGER | khóa phòng, chống trùng thời gian (`ROOM_NOT_AVAILABLE`), cập nhật trạng thái phòng |
| `terminate_rental_contract(id, date, reason, final_readings jsonb default '[]')` | OWNER, MANAGER | (20261226000100) `end_date` = ngày trả phòng (≥ ngày bắt đầu + 1), người ở `left_at` = ngày đó; `final_readings` `[{utility_type, value}]` lưu vào `meter_handovers` — không thấp hơn chỉ số tháng trước (`READING_BELOW_PREVIOUS`), trùng loại → `INVALID_INPUT`; trả phòng về `vacant` nếu không còn hợp đồng khác |
| `transfer_rental_contract(contract, new_room, moved_on, end_date, rent, deposit, final_readings, start_readings)` | OWNER, MANAGER | (20270105000100) một transaction: hợp đồng cũ kết thúc **ngày trước** ngày chuyển, mở hợp đồng mới cho đúng những người đang ở với cùng điều khoản, cọc chuyển theo (`DEPOSIT_BELOW_CARRIED` nếu cọc mới thấp hơn), ghi số đồng hồ hai phòng. Ngày chuyển sai: `TRANSFER_DATE_INVALID`. Sau đó `settle_deposit` trên hợp đồng cũ báo `DEPOSIT_TRANSFERRED`. Hóa đơn cuối phòng cũ do server lập sau, lỗi ở bước này không hủy việc chuyển |
| `add_contract_tenant(contract, tenant, joined_on)` / `end_contract_tenant(contract, tenant, left_on)` | OWNER, MANAGER | (20261226000100) hợp đồng phải `active`, ngày trong thời hạn hợp đồng (rời đi ≤ hôm nay); người thuê cùng chủ nhà; đang ở hợp đồng khác → `TENANT_HAS_ACTIVE_CONTRACT`; đã có → `TENANT_ALREADY_ON_CONTRACT`; không phải người ở → `TENANT_NOT_ON_CONTRACT`; người đứng tên → `PRIMARY_TENANT_LOCKED` (dùng trả phòng); audit `contract_tenants.add/end` |
| `ai_quota_status(owner)` / `record_ai_usage(owner, tokens_in, tokens_out, answered)` | OWNER, MANAGER, STAFF | (20261226000200) `{used, quota, allowed}` — đếm câu hỏi của chủ + nhân viên từ ngày 1 tháng hiện tại (giờ VN) so với `owner_plan().ai_monthly_quota` (null = không giới hạn). Route `/api/ai/chat` kiểm trước khi gọi model (hết → 403 `PLAN_LIMIT_REACHED`), ghi sau khi model đã tính token; hạn mức mềm (có thể vượt bằng số yêu cầu đang chạy song song). Câu hỏi của người thuê không trừ vào gói (chỉ giới hạn tần suất) |
| `create_invoice_with_items(contract, period, items, notes)` | OWNER, MANAGER | idempotent theo (hợp đồng, kỳ); sinh `invoice_no`, `payment_code`; từ chối số tiền lẻ |
| `issue_invoice(id, due_date)` | OWNER, MANAGER | chỉ từ `draft`; gửi thông báo cho người thuê |
| `void_invoice(id, reason)` | OWNER, MANAGER | chỉ khi `paid_amount = 0` |
| `apply_payment(invoice, amount, method, paid_at, webhook_event, idempotency_key, notes, reference)` | OWNER/MANAGER (tiền mặt, không gắn webhook) hoặc backend service role (SePay) | `FOR UPDATE` trên hóa đơn (có webhook: khóa event **trước** hóa đơn — 20261226000100); idempotent theo khóa và theo (event, hóa đơn); một giao dịch chỉ được ghi tối đa **tổng** số tiền của nó trên mọi hóa đơn (`webhook_event_unapplied`) — webhook gửi lại sau khi đã ghép tay không cộng tiền lần hai; thừa → ghi phần còn thiếu + đánh dấu event `overpaid`; trả một phần khi quá hạn vẫn `overdue` |
| `reverse_payment(payment, reason)` | OWNER, MANAGER | tính lại `paid_amount` / trạng thái; khoản trừ cọc (`method='deposit'`) → `DEPOSIT_OFFSET_LOCKED` (20261227000100) |
| `save_handover_report(contract, kind, items jsonb, note)` / `complete_handover_report(report, tenant_name, tenant_sig, owner_sig)` | OWNER, MANAGER | (20261227000100) nhận phòng cần hợp đồng `active`, trả phòng cần `terminated` (`CONTRACT_NOT_TERMINATED`); lưu lại = ghi đè nháp; đường dẫn ảnh/chữ ký phải là `{owner}/{report}/{uuid}.{ext}`; ký xong khóa; biên bản trả phòng cập nhật `room_assets.condition`; thông báo người thuê |
| `settle_deposit(contract, refund_method, note)` | OWNER, MANAGER | (20261227000100) idempotent (gọi lại trả bản cũ); cần biên bản trả phòng đã ký (`HANDOVER_REQUIRED`) và không còn hóa đơn nháp (`DRAFT_INVOICE_PENDING`); cọc trả hóa đơn mở theo hạn cũ trước qua `apply_payment_core(..., 'deposit')`, rồi đền bù, còn lại là tiền hoàn; thông báo người thuê |
| `mark_overdue_invoices()` | service role / SUPER_ADMIN (cron) | trả về số hóa đơn bị chuyển `overdue` |
| `create_maintenance_request(room, ...)` | nhân viên có quyền phòng, hoặc người thuê của phòng | `owner_id` lấy từ phòng; ảnh phải nằm trong thư mục của chủ nhà |
| `invite_employee(...)` | OWNER | tạo dòng `invited`, `user_id` rỗng (owner không thể ghi `user_id`/`joined_at` — SEC-001) |
| `accept_employee_invite(employee_id)` | chính người được mời (email đã xác thực khớp) | chấp nhận **từng** lời mời; `accept_employee_invites()` (tự chấp nhận hàng loạt) đã bị thu hồi quyền; (20270105000200) tài khoản đăng ký nhầm là chủ trọ nhưng còn trống (không khu trọ, người thuê, nhân viên) được đổi sang vai trò nhân viên; có dữ liệu thì `INVITATION_OWNER_ACCOUNT` |
| `repair_assignees(owner_id)` | chủ nhà, quản lý, nhân viên | id và tên người đang phụ trách các việc sửa chữa mà người gọi xem được, để nhân viên thấy việc đã có đồng nghiệp nhận |
| `invitation_preview(invitation_id)` | mọi người có link (kể cả chưa đăng nhập) | (20270105000200) ai mời, vai trò, khu trọ và email của **một** lời mời nhân viên còn mở; lời mời đã dùng/đã hủy trả rỗng. Mã lời mời là UUID ngẫu nhiên; web giới hạn số lần gọi theo IP |
| `update_invited_email(employee_id, email)` | OWNER | (20270105000200) sửa email gõ sai khi lời mời còn mở, có audit log |
| `my_landlord_contacts()` | người thuê | (20270105000200) tên và số điện thoại chủ nhà của các hợp đồng **của chính mình** |
| `invite_tenant_account(tenant, email)` | OWNER, MANAGER | tạo `tenant_invitations` (14 ngày); **không** tra `auth.users`, kết quả giống nhau dù email có tồn tại hay không — SEC-002 |
| `accept_tenant_invitation(invitation_id)` | chính người thuê (email đã xác thực khớp) | gán `tenants.user_id`, cấp vai trò TENANT; `link_tenant_account()` đã bị thu hồi quyền |
| `my_pending_invitations()` | mọi user | lời mời gửi tới email đã xác thực của chính mình (nhân viên + người thuê) |
| `review_owner_verification(id, decision, reason)` | SUPER_ADMIN | |
| `admin_platform_overview()`, `admin_list_owners()` | SUPER_ADMIN | số liệu tổng, không trả dữ liệu cá nhân người thuê; `admin_list_owners` trả thêm `locked_at`, `locked_reason` |
| `admin_audit_logs(limit, before, platform_only)`, `admin_role_counts()`, `admin_list_employees()` | SUPER_ADMIN | nhật ký không có nội dung bản ghi, không nêu tên người thuê, lý do chỉ có ở việc của quản trị; người thuê chỉ được đếm số lượng; danh sách quản lý, nhân viên kèm chủ nhà |
| `create_contract_request(contract, type, desired_date, note)` | người thuê đang ở hợp đồng (`contract_tenants.left_at is null`) | `CONTRACT_NOT_FOUND` (không lộ hợp đồng người khác), `CONTRACT_NOT_ACTIVE`, `INVALID_DATE` (gia hạn ≤ ngày hết hạn; chuyển đi trước hôm nay), `CONTRACT_REQUEST_PENDING`; thông báo chủ nhà (`contract_request`) |
| `respond_contract_request(request, decision, note)` | OWNER, MANAGER | chỉ từ `pending` (`INVALID_STATE`); thông báo người thuê. Không tự đổi hợp đồng — chủ nhà gia hạn/chấm dứt bằng hàm hợp đồng |
| `rate_maintenance_request(request, rating, comment)` | người thuê đã báo (hoặc là `tenant_id` của yêu cầu) | `MAINTENANCE_NOT_FOUND` (của người khác), `MAINTENANCE_NOT_COMPLETED` (chưa resolved/closed), `MAINTENANCE_ALREADY_RATED` (chỉ 1 lần); thông báo chủ nhà |
| `my_account_lock()` | mọi user | trạng thái khóa của chủ nhà mà user thuộc về (chính mình hoặc chủ thuê mình); lý do chỉ trả cho chính chủ nhà |
| `admin_set_owner_lock(owner, locked, reason)` | SUPER_ADMIN | lý do bắt buộc (`INVALID_INPUT`); không khóa SUPER_ADMIN (`OWNER_NOT_FOUND`); `INVALID_STATE` nếu không đổi gì; ghi `audit_logs` `account.locked` / `account.unlocked` kèm lý do. Không xóa dữ liệu, không hủy phiên Auth — phiên còn hạn vẫn không đọc/ghi được gì vì RLS |
| `admin_set_owner_plan(owner, plan, months, reason)` | SUPER_ADMIN | (20261230000100) đóng gói đang sống (`cancelled`), mở gói mới từ bây giờ trong 1–36 tháng; lý do 5–500 ký tự (`INVALID_INPUT`), gói phải đang mở (`PLAN_NOT_FOUND`), `OWNER_NOT_FOUND`; audit `subscription.assigned` + thông báo chủ nhà. Hạ gói không xóa dữ liệu, chỉ không thêm được nữa |
| `admin_system_monitoring(days)` | SUPER_ADMIN | jsonb: webhook theo trạng thái + 50 sự kiện lỗi/chưa khớp gần nhất (**không** trả nội dung chuyển khoản/payload, số tài khoản chỉ 4 số cuối), AI (tin nhắn, token theo ngày từ `ai_messages`), cron (lần chạy gần nhất mỗi job, lỗi) |
| `match_webhook_event(event, invoice, note)` | OWNER, MANAGER của chủ nhà sở hữu giao dịch | Ghép tay giao dịch SePay `unmatched`/`manual`/`overpaid`. Khóa event `FOR UPDATE`; event phải là tiền vào (`EVENT_NOT_MATCHABLE`); đã có payment `confirmed` gắn event → `EVENT_ALREADY_MATCHED`; hóa đơn phải cùng chủ nhà (khác chủ/không tồn tại → `FORBIDDEN`) và còn nợ ở `issued/partially_paid/overdue` (`INVOICE_NOT_PAYABLE`). Ghi tiền qua `private.apply_payment_core` — cùng đường với `apply_payment` (trần số tiền, idempotency theo (event, hóa đơn), cập nhật `match_status`, `overpaid` khi thừa). Audit `payment_webhook_events.manual_match` |
| `dismiss_webhook_event(event, reason)` | OWNER, MANAGER | đánh dấu `ignored` (giao dịch không phải tiền phòng), lý do ≥ 3 ký tự, không áp dụng khi đã có payment `confirmed`; audit `payment_webhook_events.dismiss` |
| `renew_rental_contract(contract, new_end_date, rent?, deposit?, note)` | OWNER, MANAGER | **đã bỏ ở 20261228000200**, thay bằng phụ lục cần người thuê đồng ý (`propose_contract_amendment`). Trước đó: gia hạn tại chỗ; chỉ hợp đồng `active` (`CONTRACT_NOT_ACTIVE`), ngày mới > ngày hết hạn cũ (`RENEWAL_END_DATE_INVALID`), tối đa +10 năm; trùng lịch phòng → `ROOM_NOT_AVAILABLE`; audit `rental_contracts.renew` (trước/sau); thông báo người thuê `contract_renewed` |
| `set_employee_locked(employee, locked, reason)` | OWNER | khóa: `status = disabled`, `disabled_at`, `disabled_reason` (bắt buộc ≥ 3 ký tự); mở: về `active` (đã nhận lời mời) hoặc `invited`; kích hoạt lại vẫn qua `enforce_plan_limit_reactivate`; audit `employees.lock` / `employees.unlock`; thông báo nhân viên |
| `update_employee(employee, name, phone, role, properties[])` | OWNER | (20261231000100) đổi tên, SĐT, vai trò, khu trọ; STAFF cần ít nhất một khu (`INVALID_INPUT`), khu của chủ nhà khác → `FORBIDDEN`; đồng bộ `user_roles`; audit `employees.update`, báo nhân viên |
| `cancel_employee_invite(employee)` | OWNER | (20261231000100) xóa lời mời chưa ai nhận để mời lại cùng email; đã nhận → `INVALID_STATE` (dùng khóa) |
| `tenant_contacts(owner)` | OWNER, MANAGER, STAFF | (20261231000100) tên + SĐT người thuê; STAFF chỉ thấy khu được giao. STAFF không đọc được bảng `tenants` |
| `my_contract_rooms()` | người thuê | (20261231000200) tên phòng, tòa, khu của mọi hợp đồng mình từng đứng, kể cả đã kết thúc |
| `remind_due_invoices()` | service role (cron) | (20261231000200) nhắc hóa đơn đến hạn trong 2 ngày hoặc quá hạn ≤ 7 ngày; mỗi loại nhắc một lần cho mỗi người mỗi hóa đơn; trả về số thông báo |
| `room_qr_is_valid(token_hash)` | `anon`, `authenticated` | (20261231000300) trang `/r/<token>`: mã còn dùng không (chưa hủy, chưa hết hạn, phòng chưa ngừng sử dụng). Chỉ trả đúng/sai, không trả phòng hay chủ nhà |
| `my_workplaces()` | người dùng đăng nhập | (20261231000300) các chủ nhà mà mình đang làm việc: tên, vai trò, có bị khóa không. Web dùng để chọn nơi làm việc (cookie `homi_workplace`), quyền vẫn do RLS quyết định |
| `save_push_subscription(endpoint, p256dh, auth)` | người dùng đăng nhập | (20270101000100) lưu thiết bị nhận thông báo đẩy cho chính mình |
| `claim_push_batch(limit)`, `finish_push_batch(done, gone)` | service role | (20270101000100) lấy và kết thúc một lô thông báo đẩy |
| `save_push_tickets(jsonb)`, `take_push_tickets()` | service role | (20270102000100) giữ và lấy biên nhận của Expo để gỡ máy đã xóa app |
| `update_draft_invoice(invoice, extras jsonb, discount, reason)` | OWNER, MANAGER | (20270103000100) thay các dòng `other` / `discount` của hóa đơn nháp, tính lại tổng; `INVOICE_LOCKED`, `DISCOUNT_TOO_LARGE` |
| `update_building(building, name, code, floors_count)` | OWNER, MANAGER | (20270103000100) thêm tầng ở trên cùng; chỉ bớt tầng trống (`FLOOR_HAS_ROOMS`) |
| `request_plan_change(plan_code)` | OWNER | (20270103000100) báo SUPER_ADMIN, mỗi gói tối đa một lần / ngày; không tự đổi gói |
| `save_sepay_key(hash, last4)`, `delete_sepay_key()` | OWNER | (20270103000100) khóa mới thay khóa cũ ngay |
| `use_sepay_key(hash)` | service role | (20270103000100) webhook hỏi khóa này của chủ nhà nào |
| `owner_auto_match(owner)` | OWNER, MANAGER, người thuê của họ | (20270103000100) đúng khi đã có giao dịch ngân hàng báo về trong 60 ngày; màn hình chỉ hứa "tự xác nhận" khi đúng |
| `create_supplementary_invoice(contract, period, items jsonb)` | OWNER, MANAGER | (20270104000100) chỉ khi hóa đơn tháng đã phát hành; `MONTHLY_INVOICE_MISSING`, `MONTHLY_INVOICE_DRAFT`, `SUPPLEMENTARY_DRAFT_EXISTS`, `SUPPLEMENTARY_METER_BILLED`. `void_invoice` từ chối hủy hóa đơn tháng khi hóa đơn bổ sung còn tính điện nước (`SUPPLEMENTARY_EXISTS`) |
| `private.is_public_room_photo(name)` | anon (qua storage policy) | (20270104000200) ảnh thuộc phòng trống của khu đang mở link, và còn nằm trong `photo_paths` |
| `record_expense(id, owner, property, category, amount, spent_on, note)`, `void_expense(id, reason)` | OWNER, MANAGER | (20270104000300) `id` do form tạo nên gửi lại không ghi trùng |
| `save_room_services(room, services jsonb)` | OWNER, MANAGER | (20261231000100) thay toàn bộ dịch vụ đang bật của một phòng (≤ 20, không trùng, không phải điện/nước); `unit_price_amount` null = theo bảng giá; audit `room_services.save` |
| `set_utility_rate(owner, property?, type, model, price?, tiers?, effective_from)` | OWNER, MANAGER | bậc thang kiểm bằng `private.valid_utility_tiers` (liên tục từ 0, số nguyên, chỉ bậc cuối mở, 1–10 bậc — `INVALID_TIERS`); cùng ngày bắt đầu → cập nhật tại chỗ, khác → đóng giá cũ (`effective_to = effective_from` mới) rồi thêm dòng mới; giá cũ giữ cho kỳ trước; audit `utility_rates.set` |
| `save_services(owner, services jsonb, apply_to_all_rooms)` | OWNER, MANAGER | upsert theo `(owner_id, code)`, chỉ `fixed`/`per_person`; tùy chọn gắn vào mọi phòng (`room_services`, không ghi đè giá riêng); audit `services.save` |
| `create_rooms_bulk(owner, building, rooms jsonb, services jsonb)` | OWNER, MANAGER | **một transaction**: 1–200 phòng → `room_services` (dịch vụ chung, giá riêng tùy chọn) → `room_assets`; mã phòng 1–20 ký tự, so sánh `upper(btrim())` — trùng trong lô hoặc trùng phòng sẵn có của tòa → `ROOM_CODE_TAKEN`; vượt `max_rooms` của gói (tính cả lô trước khi chèn) → `PLAN_LIMIT_REACHED`; dịch vụ phải của chủ đó, đang bật, không `metered`, không trùng → `INVALID_INPUT`; tầng phải thuộc tòa (FK). Lỗi bất kỳ → không phòng nào được tạo. Trả `uuid[]` theo thứ tự đầu vào; audit `rooms.bulk_create` |
| `delete_room(room)` | OWNER, MANAGER | xóa hẳn phòng **chưa từng dùng**; dịch vụ, thiết bị, mã QR xóa theo (cascade). Phòng có hợp đồng/hóa đơn/chỉ số/sửa chữa (FK `on delete restrict`) → `ROOM_HAS_HISTORY`; đang thuê/đã cọc → `ROOM_IN_USE`. Audit qua trigger (`rooms.delete`) |
| `archive_room(room)` / `restore_room(room)` | OWNER, MANAGER | Ngừng sử dụng / mở lại. Ngừng: chặn khi đang thuê, đã cọc hoặc còn hợp đồng `draft`/`active` (`ROOM_IN_USE`), thu hồi mã QR còn hiệu lực; idempotent. Mở lại: kiểm tra `max_rooms` của gói → `PLAN_LIMIT_REACHED` |
| `activate_started_contracts()` | service role (cron) | phòng `reserved` có hợp đồng `active` đã tới `start_date` (giờ VN) → `occupied`; idempotent; trả số phòng đã chuyển |
| `create_rental_contract(…, p_deposit_refund_days, p_notice_days, p_payment_method)` | OWNER, MANAGER | bản 13 tham số (20261228000100); hợp đồng vẫn `active` khi tạo nhưng `signed_at` = null cho tới khi đủ chữ ký |
| `issue_contract_document(contract, kind, content)` | OWNER, MANAGER | kiểm `kind`, `contractNo` khớp, kích thước; phiên bản mới nhất đã đủ chữ ký chủ nhà + người thuê chính (chữ ký thật, không dựa vào `signed_at` cũ) → `DOCUMENT_ALREADY_SIGNED`; version = max+1; DB tự băm nội dung; báo người thuê chính. Server chặn trước khi gọi nếu thiếu địa chỉ chủ nhà/người thuê hoặc diện tích (`contractDocumentGaps`) |
| `sign_contract_document(doc)` | OWNER/MANAGER (ký thay bên cho thuê, `in_app`) hoặc người thuê của hợp đồng (`portal`) | người ở ghép đã dọn đi không ký và không đọc được văn bản lập sau ngày đi; chỉ phiên bản mới nhất; đã ký → `ALREADY_SIGNED`; đủ chủ nhà + người thuê chính → đặt `rental_contracts.signed_at` |
| `record_paper_signature(doc, party, tenant, evidence_path)` | OWNER, MANAGER | ghi nhận chữ ký trên bản in (`paper`); `evidence_path` phải khớp `{owner}/{contract}/{uuid}.(jpg|png|pdf)` trong bucket `contract-files` |
| `terminate_rental_contract(contract, on, reason, final_readings, p_type, p_ground, p_notice_on)` | OWNER, MANAGER | bản 7 tham số (20261228000200, gọi kiểu 3/4 tham số cũ = `mutual`). Ngày trả ở tương lai → `TERMINATION_IN_FUTURE` (vì phòng được trả về Trống ngay). `expired` chỉ khi đã tới `end_date` (`CONTRACT_NOT_ENDED`); đơn phương: căn cứ đúng phía (Đ.172 k2/k3 — `INVALID_GROUND`), ngày báo bắt buộc và không ở tương lai (`NOTICE_REQUIRED`), ngày chấm dứt ≥ ngày báo + `notice_days` (`NOTICE_TOO_SHORT`); `rent_arrears` cần ≥ 3 kỳ hóa đơn đã quá hạn mà chưa trả tính đến ngày báo (`ARREARS_NOT_MET`). Phụ lục đang chờ bị hủy |
| `propose_contract_amendment(contract, new_end, new_rent?, rent_from?, note?)` | OWNER, MANAGER | ngày mới sau ngày hết hạn (`RENEWAL_END_DATE_INVALID`); giá mới mặc định áp từ ngày hết hạn cũ + 1, không lùi về quá khứ (`RENT_FROM_INVALID`); so với giá đang áp dụng; còn một mức giá chưa tới ngày → `RENT_CHANGE_SCHEDULED`; đang có phụ lục chờ → `AMENDMENT_PENDING`; báo người thuê chính |
| `grant_my_id_consent()` / `withdraw_my_id_consent()` | TENANT | ghi nhận / rút đồng ý CCCD trên mọi hồ sơ gắn tài khoản; rút thì xóa mã băm + 4 số cuối và báo chủ nhà |
| `save_property_listing(property, active, phone, intro)` | OWNER, MANAGER | tạo hoặc sửa link, trả `slug` (không đổi giữa các lần) |
| `get_public_listing(slug)` | anon | tên, địa chỉ khu trọ và phòng trống; null khi link sai, đang tắt hoặc chủ nhà bị khóa; không trả ghi chú phòng hay thông tin người thuê |
| `request_viewing(slug, room, name, phone, at, note, consent)` | anon | `CONSENT_REQUIRED`, `INVALID_INPUT`, `LISTING_NOT_FOUND`, `ROOM_NOT_VACANT`, `VIEWING_LIMIT` (3 lần/số điện thoại/24h, 30 lần/link/24h); báo chủ nhà, thông báo không chứa tên hay số điện thoại |
| `respond_contract_amendment(amendment, accept)` | người thuê **chính** của hợp đồng (tài khoản của mình) | đồng ý → áp phụ lục (`portal`), nhưng ngày áp giá mới đã qua → `AMENDMENT_RENT_DATE_PASSED`; từ chối → `declined`; báo chủ nhà |
| `confirm_paper_amendment(amendment)` / `cancel_contract_amendment(amendment)` | OWNER, MANAGER | ghi nhận phụ lục giấy đã ký (áp, `paper`) / rút phụ lục đang chờ. Áp phụ lục: hợp đồng đã đổi ngày hết hạn từ lúc lập → `AMENDMENT_STALE`; còn một mức giá mới chưa tới ngày → `RENT_CHANGE_SCHEDULED`; audit `rental_contracts.amend` |
| `purge_old_viewing_requests()` | service role (cron) | xóa lịch hẹn xem phòng quá 180 ngày; trả số dòng đã xóa |
| `save_bank_account(owner, bin, code, name, number, holder, make_default)` | OWNER | tài khoản đã thuộc chủ nhà khác → `BANK_ACCOUNT_TAKEN`; chỉ một tài khoản mặc định; tên chủ tài khoản viết hoa |

Doanh thu nền tảng (trang `/admin`): **MRR** = Σ giá tháng của gói của các subscription `active` (gói năm: `round(giá năm / 12)` khi kỳ ≥ 300 ngày); `trialing` = 0; `past_due` tách riêng thành "có nguy cơ mất". ARR = MRR × 12. Công thức duy nhất: `packages/shared/src/platform-revenue.ts` (`computePlatformRevenue`). Tiền phòng người thuê trả chủ nhà (GMV) **không** phải doanh thu Homi, chỉ hiển thị phụ. Chi phí AI ước tính = token × đơn giá giả định (`AI_COST_ASSUMPTION`), không phải hóa đơn thật.

Ghép tay SePay (20261216000100): `apply_payment` được tách thành `private.apply_payment_core` (logic tiền, **không** cấp EXECUTE cho anon/authenticated/service_role) + vỏ `public.apply_payment` (kiểm tra đầu vào và quyền như trước). Chỉ hai hàm SECURITY DEFINER `apply_payment` và `match_webhook_event` gọi lõi, nên `paid_amount` vẫn chỉ đổi qua một đường. Hàng đợi trên trang Thanh toán: event `transfer_type = 'in'`, `amount > 0`, `match_status in (unmatched, manual, overpaid)` và chưa có payment `confirmed` (index `payment_webhook_events_queue_idx`).

Gia hạn hợp đồng (20261216000200) — **tại chỗ**, không tạo hợp đồng kế tiếp: cập nhật `end_date` (và tùy chọn `rent_amount`/`deposit_amount`) trên cùng dòng `rental_contracts`. Lý do: hóa đơn, `contract_tenants`, yêu cầu của người thuê và cổng người thuê đều gắn theo `contract_id` — giữ nguyên id thì không phải chuyển người ở ghép, không đứt lịch sử nợ, không có hai hợp đồng `active` chồng nhau trên một phòng. Lịch sử thay đổi nằm ở `audit_logs` (`rental_contracts.renew`, trước/sau + ghi chú). Giá thuê mới áp dụng cho các hóa đơn được tạo **sau** khi gia hạn; hóa đơn đã tạo không đổi.

Khóa nhân viên (20261216000300): cột `employees.disabled_at timestamptz`, `employees.disabled_reason text` (3–300 ký tự). Trạng thái chỉ đổi qua `set_employee_locked` — quyền UPDATE cột `status` của `authenticated` bị thu hồi (còn `full_name, phone, role`). Mọi helper RLS (`has_owner_access`, `can_access_property`, `accessible_owner_ids`, `staff_property_ids`, `staff_room_ids`) chỉ tính `employees.status = 'active'`, nên nhân viên bị khóa mất phạm vi ngay ở câu lệnh kế tiếp (không cần hủy phiên Auth); web session cũng chỉ nhận MANAGER/STAFF từ bản ghi `active`.

Thiết lập lần đầu (20261216000400, `/onboarding/setup` bước 3–4): `set_utility_rate`, `save_services`, `save_bank_account` — nhận `p_owner_id` từ server (session) và tự kiểm quyền, khóa `private.lock_owner` khi đổi bảng giá để tránh hai dòng chồng thời gian.

Realtime: `public.invoices` nằm trong publication `supabase_realtime` (20261216000900). Supabase Realtime áp dụng RLS SELECT của người đăng ký → người thuê chỉ nhận thay đổi hóa đơn của mình (hook `useInvoiceStatus` trên trang hóa đơn cổng người thuê).

Trigger: `set_updated_at` (mọi bảng có `updated_at`), `handle_new_user` (chỉ nhận `account_type` OWNER/TENANT từ metadata — **không bao giờ** SUPER_ADMIN; `EMPLOYEE` = nhân viên được mời, tạo tài khoản **không vai trò**, MANAGER/STAFF chỉ có khi `accept_employee_invite`), `enforce_plan_limit` (rooms, properties, employees — khi INSERT) + `enforce_plan_limit_reactivate` (khi archived→active, disabled→invited/active — SEC-007), `guard_room_status`, `audit` (bảng tài chính + `rooms`), `audit_logs_immutable`, `reading_attribution` (`recorded_by`/`confirmed_by` do server đặt; chỉ OWNER/MANAGER xác nhận được — SEC-010), `sync_profile_email` trên `auth.users` (email hồ sơ chỉ đổi theo Supabase Auth — SEC-009).

Quyền cột (SEC-001/002/009): `employees` — client chỉ ghi `owner_id, full_name, email, phone, role` (insert) và `full_name, phone, role` (update; `status` chỉ qua `set_employee_locked` từ 20261216000300); `tenants.user_id` không ghi được từ client; `profiles` chỉ cập nhật `full_name, phone, avatar_url, address`.
Audit (SEC-015): `ip`, `user_agent`, `request_id` do client gửi qua PostgREST được lưu ở `metadata.client_reported` (chỉ để đối chiếu, **không tin cậy**); cột `ip/user_agent/request_id` không còn được điền từ header của client.

## 5. Storage (đều private)

| Bucket | Nội dung | Đọc / ghi |
|---|---|---|
| `meter-photos` | Ảnh đồng hồ — `{owner_id}/meter/{room_id}/{period}/{uuid}.{ext}` | OWNER/MANAGER; STAFF theo phòng được gán (20261231000100) |
| `maintenance-photos` | Ảnh sự cố — đường dẫn `{owner_id}/{room_id}/{file}` | OWNER/MANAGER; STAFF theo phòng được gán; người thuê: gửi vào phòng **đang** thuê (SEC-006), chỉ mở ảnh của yêu cầu mình gửi (20261231000200) |
| `tenant-documents` | CCCD, hợp đồng scan | chỉ OWNER, MANAGER |
| `verification-documents` | Giấy tờ xác minh chủ nhà | chính OWNER + SUPER_ADMIN |
| `contract-files` | Ảnh/PDF bản hợp đồng giấy đã ký — `{owner_id}/{contract_id}/{uuid}.{jpg,png,pdf}`, 10 MB | đọc + ghi: OWNER/MANAGER của chủ nhà (hợp đồng phải thuộc chủ nhà); không sửa/xóa (bằng chứng) |
| `handover-files` | Ảnh thiết bị + chữ ký biên bản — `{owner_id}/{report_id}/{uuid}.{ext}` | đọc: OWNER/MANAGER, STAFF theo phòng được gán (20261231000100), hoặc người thuê của đúng hợp đồng; ghi: OWNER/MANAGER, chỉ khi biên bản còn nháp; không sửa/xóa (bằng chứng) |

Đường dẫn: `{owner_id}/{entity}/{uuid}.{ext}` — segment đầu quyết định quyền. Giới hạn 5 MB, MIME whitelist trên bucket; server vẫn phải kiểm tra magic bytes (xem `cybersecurity-audit`). Phát file qua signed URL ngắn hạn.

## 6. Migration

| File | Nội dung |
|---|---|
| `0100_extensions_and_base` | pgcrypto, btree_gist (schema `extensions`), schema `private`, helper chung |
| `0200_identity_and_plans` | profiles, user_roles, plans, subscriptions, verifications, employees |
| `0300_properties_tenants_contracts` | properties → buildings → floors → rooms, QR, tenants, contracts, assignments |
| `0400_billing_and_payments` | services, rates, readings, bank accounts, invoices, items, webhook events, payments |
| `0500_operations_audit_ai` | maintenance, notifications, audit_logs, AI |
| `0600_rls_helpers` / `0700_rls_policies` | hàm RLS + policy cho 29 bảng |
| `0800_business_functions` | RPC nghiệp vụ |
| `0900_triggers` | updated_at, new user, plan limit, room status guard, audit |
| `1000_storage` | buckets + policy `storage.objects` |
| `1100_grants_and_reference_data` | GRANT/REVOKE tường minh, gói dịch vụ |
| `20261208000100_observability_and_rate_limits` | auth_events, telemetry_events, rate limit, audit có trace |
| `20261208000200_rls_performance` | policy SELECT dạng InitPlan (đánh giá 1 lần/câu lệnh) |
| `20261208000300_security_hardening` | bảng `tenant_invitations` + luồng mời/chấp nhận, quyền cột, STAFF theo phòng, storage theo phòng, plan limit khi kích hoạt lại, người ở ghép rời đi, attribution chỉ số, audit header (SEC-001…015) — có khối ROLLBACK |
| `20261216000100_payment_manual_matching` | `private.apply_payment_core`, `apply_payment` (vỏ), `match_webhook_event`, `dismiss_webhook_event`, index hàng đợi ghép tay |
| `20261216000200_contract_renewal` | `renew_rental_contract` (gia hạn tại chỗ) |
| `20261216000300_employee_lock` | `employees.disabled_at/disabled_reason`, thu hồi UPDATE `status`, `set_employee_locked` |
| `20261216000400_onboarding_setup` | `private.valid_utility_tiers`, `set_utility_rate`, `save_services`, `save_bank_account` |
| `20261216000500_contract_requests` | bảng `contract_requests` + `create_contract_request` / `respond_contract_request` |
| `20261216000600_maintenance_ratings` | cột đánh giá trên `maintenance_requests` + trigger chặn client + `rate_maintenance_request` |
| `20261216000700_owner_account_lock` | cột khóa trên `profiles`, `owner_is_locked`, thay các helper RLS (thêm điều kiện khóa), `current_session_context` (+`owner_locked`), `my_account_lock`, `admin_set_owner_lock`, `admin_list_owners` |
| `20261216000800_platform_admin_monitoring` | audit `subscription_plans`, bảng `cron_runs`, `admin_system_monitoring` |
| `20261216000900_realtime_invoices` | thêm `invoices` vào publication `supabase_realtime` |
| `20261224000100_room_assets_bulk_rooms` | bảng `room_assets` (+ RLS, guard STAFF) và `create_rooms_bulk` — đã áp lên Homi (2026-12-25); web vẫn chạy nếu môi trường khác chưa có (đọc → rỗng, ghi → `NOT_CONFIGURED`) |
| `20261225000100_room_archive_delete` | `rooms.archived_at`, `delete_room` / `archive_room` / `restore_room`, giới hạn gói và `create_rooms_bulk` chỉ đếm phòng đang dùng — đã áp lên Homi (2026-12-25); web vẫn chạy nếu môi trường khác chưa có (thiếu cột = phòng đang dùng, thao tác → `NOT_CONFIGURED`) |
| `20261226000100_move_out_cotenants_payment_lock` | bảng `meter_handovers`; `terminate_rental_contract` thêm `p_final_readings` (đổi chữ ký — bản 3 tham số bị drop); `add_contract_tenant` / `end_contract_tenant`; `private.apply_payment_core` khóa event trước hóa đơn và giới hạn theo phần chưa ghi của event — đã áp lên Homi (2026-12-25) |
| `20261226000200_ai_usage_quota` | `ai_quota_status`, `record_ai_usage`, thu hồi ghi trực tiếp `ai_conversations`/`ai_messages` (bỏ policy insert/update/delete), index đếm lượt — đã áp lên Homi (2026-12-25); route vẫn chạy nếu môi trường khác chưa có (bỏ qua hạn mức, log cảnh báo) |
| `20261225000200_audit_fixes_batch1` | sửa lỗi rà soát 25/12: §1 `bank_accounts` chỉ ghi qua `save_bank_account` (thu hồi INSERT/UPDATE trực tiếp, khóa theo số tài khoản); §2 `activate_started_contracts()` (cron hằng ngày) chuyển phòng `reserved` → `occupied` khi hợp đồng đã bắt đầu; §3 `accept_tenant_invitation` chặn chủ nhà/nhân viên của chính chủ đó (`INVITATION_STAFF_ACCOUNT`); §4 trigger `reading_guard` (chỉ số đã lên hóa đơn chưa hủy không đổi được — `READING_BILLED`; STAFF sửa số → mất xác nhận) + audit `utility_readings` — đã áp lên Homi (2026-12-25) |
| `20261227000100_handover_deposit_settlement` | bảng `handover_reports`, `handover_items`, `deposit_settlements`; bucket `handover-files`; `save_handover_report`, `complete_handover_report`, `settle_deposit`; `payments.method` thêm `deposit`; `reverse_payment` chặn khoản trừ cọc; `apply_payment` giữ riêng key `deposit:` — **đã áp lên Homi (2026-12-25)** |
| `20261228000100_contract_documents_signatures` | `profiles.address`; cột `deposit_refund_days`/`notice_days`/`payment_method` trên `rental_contracts`; bảng `contract_documents`, `contract_signatures` (bất biến); trigger `guard_room_capacity`; `create_rental_contract` 13 tham số; `issue_contract_document`, `sign_contract_document`, `record_paper_signature`; bucket `contract-files` — **đã áp lên Homi (2026-12-26)** |
| `20261228000200_contract_termination_amendments` | cột loại/căn cứ/ngày báo chấm dứt + `next_rent_amount`/`next_rent_from`/`prev_rents` trên `rental_contracts`; bỏ `renew_rental_contract`; bảng `contract_amendments`; `terminate_rental_contract` 7 tham số (drop bản 4 tham số); `propose_/respond_/cancel_contract_amendment`, `confirm_paper_amendment`, `private.apply_contract_amendment` — **đã áp lên Homi (2026-12-26)** |
| `20261228000300_consent_residence_fire_safety` | bảng `consent_records` + trigger; `grant_my_id_consent`, `withdraw_my_id_consent`; cột tạm trú trên `tenants`; `properties.fire_safety_checklist` — **đã áp lên Homi (2026-12-26)** |
| `20261229000100_public_vacancy_listing` | bảng `property_listings`, `viewing_requests`; `save_property_listing`, `get_public_listing`, `request_viewing` (hai hàm sau cấp cho `anon`), `purge_old_viewing_requests` (cron) — **đã áp lên Homi (2026-12-26)** |
| `20261230000100_plan_assignment_reading_privacy` | `admin_set_owner_plan`; `admin_list_owners` thêm `plan_id`, `plan_ends_at`; policy `readings_select` + `private.my_room_periods()`; cột `maintenance_requests.resolution_note` — **đã áp lên Homi (2026-12-26)** |
| `20261231000100_staff_scope_room_services` | `update_employee`, `cancel_employee_invite`, `tenant_contacts`, `save_room_services`; `accept_employee_invite` từ chối tài khoản chủ nhà (`INVITATION_OWNER_ACCOUNT`); policy `subscriptions_select` (MANAGER đọc gói), `tenants_select` (bỏ STAFF), `meter_photos_*`, `can_read_handover_object` theo phòng được giao; trigger `notify_repair_assignee` — **đã áp lên Homi (2026-12-26)** |
| `20261231000200_renter_history_notices` | `my_contract_rooms()`, `remind_due_invoices()`; `private.my_room_periods()` gồm cả phòng đã rời; policy `maintenance_photos_select` (người thuê chỉ mở ảnh của yêu cầu mình gửi); trigger `notify_cotenants`, `notify_repair_progress` — **đã áp lên Homi (2026-12-26)** |
| `20261231000300_room_qr_check_workplaces` | `room_qr_is_valid(text)` (cấp cho `anon`), `my_workplaces()`. **đã áp lên Homi (2026-12-26)**; web chạy được khi thiếu (mã QR coi là hợp lệ, nhân viên ở nơi làm việc đầu tiên) |
| `20270101000100_push_notifications` | bảng `push_subscriptions`, `private.push_queue`; `save_push_subscription`, `claim_push_batch`, `finish_push_batch`; trigger `queue_push`; bật extension `pg_net`. **đã áp lên Homi (2026-12-26)**; web chạy được khi thiếu (nút bật bị ẩn) |
| `20270102000100_push_mobile_app` | `push_subscriptions` nhận thêm mã Expo của app điện thoại (`p256dh`, `auth` được trống); `private.push_tickets`; `save_push_tickets`, `take_push_tickets`. **đã áp lên Homi (2026-12-27)** |
| `20270103000100_owner_workflow_fixes` | `apply_payment` từ chối số tiền nhập tay lớn hơn số còn thiếu (`AMOUNT_EXCEEDS_REMAINING`; tiền từ ngân hàng vẫn nhận và báo dư); `update_draft_invoice`, `update_building`, `request_plan_change`; bảng `sepay_connections` và 3 hàm khóa SePay; `owner_auto_match`; trigger `notify_owner_payment`, `notify_owner_unmatched`. **đã áp lên Homi (2026-12-27)** |
| `20270104000100_supplementary_invoices` | `invoices.kind`, hai unique index theo kỳ, `create_supplementary_invoice`; cập nhật `create_invoice_with_items`, `void_invoice`, `terminate_rental_contract`. **đã áp lên Homi (2026-12-27)** |
| `20270104000200_room_photos` | `rooms.photo_paths`, bucket `room-photos`, 4 storage policy, `private.is_public_room_photo`; `get_public_listing` trả thêm `photos`. **đã áp lên Homi (2026-12-27)** |
| `20270104000300_expenses` | bảng `expenses`, `record_expense`, `void_expense`. **đã áp lên Homi (2026-12-27)**; web chạy được khi thiếu (báo cáo coi như chưa có chi phí) |
| `20270105000100_move_in_meters_room_transfer` | `meter_handovers.kind`, `handover_reports.meter_values`, `rental_contracts.transferred_from`; `transfer_rental_contract`; cập nhật `save_handover_report` (thêm `p_meters`), `complete_handover_report`, `terminate_rental_contract`, `settle_deposit`. **đã áp lên Homi (2026-12-27)** |
| `20270105000200_invitations_landlord_contact` | `invitation_preview`, `update_invited_email`, `my_landlord_contacts`; `accept_employee_invite` nhận tài khoản chủ trọ còn trống; thông báo viết tiền một kiểu. **đã áp lên Homi (2026-12-27)** |
| `20270106000100_sepay_in_every_plan` | chỉ sửa chữ trong `subscription_plans`: đối soát SePay ghi ở gói Miễn phí (mọi gói đều có), mô tả gói Chuyên nghiệp. **đã áp lên Homi (2026-12-27)** |
| `20270106000200_employee_info_sync` | trigger `employee_from_profile` + `profile_to_employees`: tên, số điện thoại, email trong `employees` đi theo `profiles` khi người đó đang làm việc (tài khoản bị khóa thì đứng yên, mở khóa thì cập nhật lại; giá trị trống không xóa giá trị cũ); `accept_employee_invite` điền số điện thoại còn trống và báo chủ nhà (`employee_joined`); `private.notify` gửi thêm cho quản lý các thông báo vận hành của chủ nhà (`data.side = 'manage'`), yêu cầu sửa chữa mới gửi cả nhân viên phụ trách khu; chạy một lần để khớp dữ liệu nhân viên đang có. **đã áp lên Homi (2026-12-27)** |
| `20270106000300_work_handoff` | `private.employee_covers_room` + trigger `guard_repair_assignee` (chỉ giao sửa chữa cho quản lý hoặc nhân viên phụ trách khu của phòng, sai thì `EMPLOYEE_NOT_ASSIGNABLE`); `private.release_repairs` trong `set_employee_locked`, `update_employee`: việc sửa chữa còn mở của người bị khóa hoặc rời khu quay về chưa giao và báo `maintenance_unassigned`; `repair_assignees`; thông báo `maintenance_done` (sửa xong hoặc hủy) và `readings_waiting` (nhân viên ghi số, gộp 12 giờ một lần theo người, khu, kỳ); trigger `audit` trên `maintenance_requests`. **đã áp lên Homi (2026-12-27)** |
| `20270107000100_admin_visibility` | trigger `notify_verification_submitted` (báo quản trị Homi khi có hồ sơ mới) và `verification_reviewed` (báo chủ nhà kết quả kèm lý do, ghi nhật ký `verification.approved/rejected`); `admin_audit_logs`, `admin_role_counts`, `admin_list_employees`; policy `audit_logs_select` bỏ SUPER_ADMIN: quản trị không còn đọc được dòng nhật ký thô (dữ liệu người thuê, số tài khoản). **đã áp lên Homi (2026-12-28)** |
| `20270108000100_renter_reading_share` | `my_utility_readings()` (phần chỉ số của người thuê, cắt theo `meter_handovers`); policy `readings_select` chỉ còn phía chủ nhà — **đã áp lên Homi (2026-12-28)** |

Quy tắc:
1. Không sửa migration đã áp dụng ở môi trường dùng chung — viết migration mới (`npm run supabase -- migration new <ten>`).
2. Thay đổi phá vỡ theo **expand → migrate → contract**.
3. Bảng mới: `owner_id` + `unique (owner_id, id)` + FK kép + RLS + policy + GRANT + trigger `updated_at` + cập nhật `packages/types` + test trong `scripts/validate-migrations.mjs`.
4. `supabase db push` / chạy trên môi trường remote **cần phê duyệt** (AGENTS.md). Không bao giờ chạy `seed.sql` trên production.
5. Dữ liệu tham chiếu bắt buộc (gói dịch vụ) nằm trong migration; `seed.sql` chỉ là dữ liệu dev.

## 7. Kiểm chứng

| Lệnh | Cần | Kiểm tra |
|---|---|---|
| `npm run db:validate` | chỉ Node | Chạy toàn bộ migration + seed trong PGlite (Postgres WASM) với shim Supabase, rồi 34 assertion: 29 bảng đều bật RLS, cách ly chủ nhà A/B, cách ly người thuê, client không tự xác nhận thanh toán, idempotency (khóa + webhook trùng), chặn trùng hợp đồng, giới hạn gói, STAFF theo khu, audit bất biến, anon chỉ đọc gói |
| `npm run supabase -- test db` | Docker + `supabase start` | pgTAP trong `backend/supabase/tests/database/` (cách ly, thanh toán) — **chưa chạy được trên máy hiện tại** |
| `npm run supabase -- gen types typescript --local` | Docker | so khớp với `packages/types/src/database.ts` |

Giới hạn của PGlite: không kiểm được PostgREST (schema được expose, quyền cột qua HTTP), GoTrue, Storage API; PGlite báo Postgres mới hơn bản 17 của Supabase; trong shim `session_user` luôn là `postgres` nên `private.is_service_role()` dễ dãi hơn thực tế. Cần chạy lại trên Supabase local/staging trước khi coi là production-ready.

## 8. Dev seed

`backend/supabase/seed.sql` (chỉ local): chủ nhà `chunha.dev@smarthost.local`, người thuê `nguoithue.dev@smarthost.local`, mật khẩu `Homi@123`; 1 khu, 1 tòa, 3 phòng, 1 hợp đồng, 1 hóa đơn đã phát hành. Chạy lại không tạo trùng.
