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

## 2. Danh sách bảng (29 nghiệp vụ + 3 bảng hệ thống/bảo mật)

### Danh tính, phân quyền, gói dịch vụ
| Bảng | Mục đích | Ràng buộc chính |
|---|---|---|
| `profiles` | 1–1 với `auth.users` (họ tên, email, SĐT); `locked_at`, `locked_reason`, `locked_by` = SUPER_ADMIN khóa tài khoản chủ nhà | tạo bởi trigger `on_auth_user_created`; khóa/mở **chỉ** qua `admin_set_owner_lock` (lý do 5–500 ký tự, `locked_at`/`locked_reason`/`locked_by` cùng rỗng hoặc cùng có) |
| `user_roles` | Vai trò nền tảng: SUPER_ADMIN, OWNER, MANAGER, STAFF, TENANT | `unique (user_id, role)`; client không ghi được |
| `subscription_plans` | Gói free / pro / business + giới hạn | dữ liệu tham chiếu trong migration 1100 |
| `subscriptions` | Gói của từng chủ nhà | tối đa 1 gói "sống" / chủ nhà |
| `owner_verifications` | Hồ sơ xác minh chủ nhà | tối đa 1 hồ sơ `pending` / chủ nhà; từ chối phải có lý do |
| `employees` | MANAGER / STAFF của chủ nhà (lời mời → active) | `unique (owner_id, email)`, `(owner_id, user_id)` |
| `employee_assignments` | Gán nhân viên vào khu trọ / tòa nhà | STAFF chỉ thấy khu được gán |

### Tài sản
| Bảng | Mục đích | Ràng buộc chính |
|---|---|---|
| `properties` | Khu nhà trọ | giới hạn số khu theo gói |
| `buildings` | Tòa nhà | `unique (property_id, code)` |
| `floors` | Tầng | `unique (building_id, level)`; tạo cùng tòa nhà |
| `rooms` | Phòng | `unique (building_id, code)`; FK `(owner_id, property_id, building_id)` đảm bảo phòng cùng khu với tòa nhà; giới hạn số phòng theo gói; `status='occupied'` chỉ do hàm hợp đồng đặt (trigger `guard_room_status`) |
| `room_qr_codes` | QR riêng từng phòng | chỉ lưu `token_hash` (sha256), token gốc hiển thị một lần |

### Người thuê & hợp đồng
| Bảng | Mục đích | Ràng buộc chính |
|---|---|---|
| `tenants` | Người thuê; `user_id` khi có tài khoản portal | CCCD: chỉ `id_number_hash` (HMAC) + `id_number_last4`; có hash thì bắt buộc `id_consent_at` |
| `rental_contracts` | Hợp đồng thuê | **exclusion constraint**: không trùng thời gian hợp đồng `active` trên cùng phòng; `end_date > start_date` |
| `contract_tenants` | Người ở cùng hợp đồng | PK `(contract_id, tenant_id)` |
| `contract_requests` | Người thuê gửi chủ nhà: `renewal` (gia hạn — `desired_date` = ngày hết hạn mới) / `move_out` (báo chuyển đi — ngày trả phòng); `status` pending → accepted / declined | FK kép `(owner_id, contract_id)`, `(owner_id, tenant_id)`; tối đa 1 yêu cầu `pending` mỗi (hợp đồng, loại); không có quyền ghi trực tiếp — chỉ qua `create_contract_request` / `respond_contract_request`; RLS đọc: OWNER/MANAGER của chủ nhà, người thuê của chính mình |

### Điện nước, dịch vụ, hóa đơn, thanh toán
| Bảng | Mục đích | Ràng buộc chính |
|---|---|---|
| `utility_rates` | Đơn giá điện/nước: `flat` hoặc `tiered` (bậc thang jsonb) | theo khu hoặc mặc định toàn chủ nhà; có hiệu lực từ ngày |
| `utility_readings` | Chỉ số đồng hồ theo kỳ | `unique (room_id, utility_type, period)`; chỉ số mới ≥ cũ trừ khi `meter_reset` |
| `services` | Wi-Fi, rác, gửi xe… | `unique (owner_id, code)` |
| `room_services` | Dịch vụ áp dụng cho phòng (có thể ghi đè giá) | `unique (room_id, service_id)` |
| `bank_accounts` | Tài khoản nhận tiền (VietQR) | `unique (bank_bin, account_number)`; 1 tài khoản mặc định / chủ nhà |
| `invoices` | Hóa đơn tháng | `unique (contract_id, period) where status<>'void'` (sinh hóa đơn idempotent); `payment_code` duy nhất toàn hệ thống (`SH` + 8 ký tự Crockford); `total = max(subtotal − discount, 0)`; `0 ≤ paid ≤ total` |
| `invoice_items` | Dòng hóa đơn | `discount` âm, còn lại ≥ 0 |
| `payment_webhook_events` | Mọi biến động SePay nhận được (kể cả trùng, tiền ra) | **`unique (provider, provider_event_id)`** — chống xử lý trùng |
| `payments` | Thanh toán đã xác nhận / đã đảo | `unique (owner_id, idempotency_key)`; `unique (webhook_event_id, invoice_id) where confirmed` |

### Vận hành, nhật ký, AI
| Bảng | Mục đích |
|---|---|
| `maintenance_requests` | Yêu cầu sửa chữa (người thuê hoặc nhân viên tạo); ảnh trong bucket riêng tư. Đánh giá 1–5 sao: `rating`, `rating_comment` (≤ 500), `rated_at`, `rated_by` — chỉ qua `rate_maintenance_request` (trigger `guard_maintenance_rating` chặn client sửa các cột này) |
| `notifications` | Thông báo in-app/email/push/Zalo (outbox); người nhận chỉ được sửa `read_at`, `status` |
| `audit_logs` | Nhật ký bất biến cho `invoices`, `payments`, `rental_contracts`, `bank_accounts` (trigger) |
| `ai_conversations`, `ai_messages` | Lịch sử trợ lý AI theo người dùng; client chỉ ghi được tin nhắn `role='user'` |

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
| `terminate_rental_contract(id, date, reason)` | OWNER, MANAGER | trả phòng về `vacant` nếu không còn hợp đồng khác |
| `create_invoice_with_items(contract, period, items, notes)` | OWNER, MANAGER | idempotent theo (hợp đồng, kỳ); sinh `invoice_no`, `payment_code`; từ chối số tiền lẻ |
| `issue_invoice(id, due_date)` | OWNER, MANAGER | chỉ từ `draft`; gửi thông báo cho người thuê |
| `void_invoice(id, reason)` | OWNER, MANAGER | chỉ khi `paid_amount = 0` |
| `apply_payment(invoice, amount, method, paid_at, webhook_event, idempotency_key, notes, reference)` | OWNER/MANAGER (tiền mặt, không gắn webhook) hoặc backend service role (SePay) | `FOR UPDATE` trên hóa đơn; idempotent theo khóa và theo (event, hóa đơn); thừa → ghi phần còn thiếu + đánh dấu event `overpaid`; trả một phần khi quá hạn vẫn `overdue` |
| `reverse_payment(payment, reason)` | OWNER, MANAGER | tính lại `paid_amount` / trạng thái |
| `mark_overdue_invoices()` | service role / SUPER_ADMIN (cron) | trả về số hóa đơn bị chuyển `overdue` |
| `create_maintenance_request(room, ...)` | nhân viên có quyền phòng, hoặc người thuê của phòng | `owner_id` lấy từ phòng; ảnh phải nằm trong thư mục của chủ nhà |
| `invite_employee(...)` | OWNER | tạo dòng `invited`, `user_id` rỗng (owner không thể ghi `user_id`/`joined_at` — SEC-001) |
| `accept_employee_invite(employee_id)` | chính người được mời (email đã xác thực khớp) | chấp nhận **từng** lời mời; `accept_employee_invites()` (tự chấp nhận hàng loạt) đã bị thu hồi quyền |
| `invite_tenant_account(tenant, email)` | OWNER, MANAGER | tạo `tenant_invitations` (14 ngày); **không** tra `auth.users`, kết quả giống nhau dù email có tồn tại hay không — SEC-002 |
| `accept_tenant_invitation(invitation_id)` | chính người thuê (email đã xác thực khớp) | gán `tenants.user_id`, cấp vai trò TENANT; `link_tenant_account()` đã bị thu hồi quyền |
| `my_pending_invitations()` | mọi user | lời mời gửi tới email đã xác thực của chính mình (nhân viên + người thuê) |
| `review_owner_verification(id, decision, reason)` | SUPER_ADMIN | |
| `admin_platform_overview()`, `admin_list_owners()` | SUPER_ADMIN | số liệu tổng, không trả dữ liệu cá nhân người thuê; `admin_list_owners` trả thêm `locked_at`, `locked_reason` |
| `create_contract_request(contract, type, desired_date, note)` | người thuê đang ở hợp đồng (`contract_tenants.left_at is null`) | `CONTRACT_NOT_FOUND` (không lộ hợp đồng người khác), `CONTRACT_NOT_ACTIVE`, `INVALID_DATE` (gia hạn ≤ ngày hết hạn; chuyển đi trước hôm nay), `CONTRACT_REQUEST_PENDING`; thông báo chủ nhà (`contract_request`) |
| `respond_contract_request(request, decision, note)` | OWNER, MANAGER | chỉ từ `pending` (`INVALID_STATE`); thông báo người thuê. Không tự đổi hợp đồng — chủ nhà gia hạn/chấm dứt bằng hàm hợp đồng |
| `rate_maintenance_request(request, rating, comment)` | người thuê đã báo (hoặc là `tenant_id` của yêu cầu) | `MAINTENANCE_NOT_FOUND` (của người khác), `MAINTENANCE_NOT_COMPLETED` (chưa resolved/closed), `MAINTENANCE_ALREADY_RATED` (chỉ 1 lần); thông báo chủ nhà |
| `my_account_lock()` | mọi user | trạng thái khóa của chủ nhà mà user thuộc về (chính mình hoặc chủ thuê mình); lý do chỉ trả cho chính chủ nhà |
| `admin_set_owner_lock(owner, locked, reason)` | SUPER_ADMIN | lý do bắt buộc (`INVALID_INPUT`); không khóa SUPER_ADMIN (`OWNER_NOT_FOUND`); `INVALID_STATE` nếu không đổi gì; ghi `audit_logs` `account.locked` / `account.unlocked` kèm lý do. Không xóa dữ liệu, không hủy phiên Auth — phiên còn hạn vẫn không đọc/ghi được gì vì RLS |
| `admin_system_monitoring(days)` | SUPER_ADMIN | jsonb: webhook theo trạng thái + 50 sự kiện lỗi/chưa khớp gần nhất (**không** trả nội dung chuyển khoản/payload, số tài khoản chỉ 4 số cuối), AI (tin nhắn, token theo ngày từ `ai_messages`), cron (lần chạy gần nhất mỗi job, lỗi) |
| `match_webhook_event(event, invoice, note)` | OWNER, MANAGER của chủ nhà sở hữu giao dịch | Ghép tay giao dịch SePay `unmatched`/`manual`/`overpaid`. Khóa event `FOR UPDATE`; event phải là tiền vào (`EVENT_NOT_MATCHABLE`); đã có payment `confirmed` gắn event → `EVENT_ALREADY_MATCHED`; hóa đơn phải cùng chủ nhà (khác chủ/không tồn tại → `FORBIDDEN`) và còn nợ ở `issued/partially_paid/overdue` (`INVOICE_NOT_PAYABLE`). Ghi tiền qua `private.apply_payment_core` — cùng đường với `apply_payment` (trần số tiền, idempotency theo (event, hóa đơn), cập nhật `match_status`, `overpaid` khi thừa). Audit `payment_webhook_events.manual_match` |
| `dismiss_webhook_event(event, reason)` | OWNER, MANAGER | đánh dấu `ignored` (giao dịch không phải tiền phòng), lý do ≥ 3 ký tự, không áp dụng khi đã có payment `confirmed`; audit `payment_webhook_events.dismiss` |
| `renew_rental_contract(contract, new_end_date, rent?, deposit?, note)` | OWNER, MANAGER | **gia hạn tại chỗ** (xem dưới); chỉ hợp đồng `active` (`CONTRACT_NOT_ACTIVE`), ngày mới > ngày hết hạn cũ (`RENEWAL_END_DATE_INVALID`), tối đa +10 năm; trùng lịch phòng → `ROOM_NOT_AVAILABLE`; audit `rental_contracts.renew` (trước/sau); thông báo người thuê `contract_renewed` |
| `set_employee_locked(employee, locked, reason)` | OWNER | khóa: `status = disabled`, `disabled_at`, `disabled_reason` (bắt buộc ≥ 3 ký tự); mở: về `active` (đã nhận lời mời) hoặc `invited`; kích hoạt lại vẫn qua `enforce_plan_limit_reactivate`; audit `employees.lock` / `employees.unlock`; thông báo nhân viên |
| `set_utility_rate(owner, property?, type, model, price?, tiers?, effective_from)` | OWNER, MANAGER | bậc thang kiểm bằng `private.valid_utility_tiers` (liên tục từ 0, số nguyên, chỉ bậc cuối mở, 1–10 bậc — `INVALID_TIERS`); cùng ngày bắt đầu → cập nhật tại chỗ, khác → đóng giá cũ (`effective_to = effective_from` mới) rồi thêm dòng mới; giá cũ giữ cho kỳ trước; audit `utility_rates.set` |
| `save_services(owner, services jsonb, apply_to_all_rooms)` | OWNER, MANAGER | upsert theo `(owner_id, code)`, chỉ `fixed`/`per_person`; tùy chọn gắn vào mọi phòng (`room_services`, không ghi đè giá riêng); audit `services.save` |
| `save_bank_account(owner, bin, code, name, number, holder, make_default)` | OWNER | tài khoản đã thuộc chủ nhà khác → `BANK_ACCOUNT_TAKEN`; chỉ một tài khoản mặc định; tên chủ tài khoản viết hoa |

Doanh thu nền tảng (trang `/admin`): **MRR** = Σ giá tháng của gói của các subscription `active` (gói năm: `round(giá năm / 12)` khi kỳ ≥ 300 ngày); `trialing` = 0; `past_due` tách riêng thành "có nguy cơ mất". ARR = MRR × 12. Công thức duy nhất: `packages/shared/src/platform-revenue.ts` (`computePlatformRevenue`). Tiền phòng người thuê trả chủ nhà (GMV) **không** phải doanh thu Homi, chỉ hiển thị phụ. Chi phí AI ước tính = token × đơn giá giả định (`AI_COST_ASSUMPTION`), không phải hóa đơn thật.

Ghép tay SePay (20261216000100): `apply_payment` được tách thành `private.apply_payment_core` (logic tiền, **không** cấp EXECUTE cho anon/authenticated/service_role) + vỏ `public.apply_payment` (kiểm tra đầu vào và quyền như trước). Chỉ hai hàm SECURITY DEFINER `apply_payment` và `match_webhook_event` gọi lõi, nên `paid_amount` vẫn chỉ đổi qua một đường. Hàng đợi trên trang Thanh toán: event `transfer_type = 'in'`, `amount > 0`, `match_status in (unmatched, manual, overpaid)` và chưa có payment `confirmed` (index `payment_webhook_events_queue_idx`).

Gia hạn hợp đồng (20261216000200) — **tại chỗ**, không tạo hợp đồng kế tiếp: cập nhật `end_date` (và tùy chọn `rent_amount`/`deposit_amount`) trên cùng dòng `rental_contracts`. Lý do: hóa đơn, `contract_tenants`, yêu cầu của người thuê và cổng người thuê đều gắn theo `contract_id` — giữ nguyên id thì không phải chuyển người ở ghép, không đứt lịch sử nợ, không có hai hợp đồng `active` chồng nhau trên một phòng. Lịch sử thay đổi nằm ở `audit_logs` (`rental_contracts.renew`, trước/sau + ghi chú). Giá thuê mới áp dụng cho các hóa đơn được tạo **sau** khi gia hạn; hóa đơn đã tạo không đổi.

Khóa nhân viên (20261216000300): cột `employees.disabled_at timestamptz`, `employees.disabled_reason text` (3–300 ký tự). Trạng thái chỉ đổi qua `set_employee_locked` — quyền UPDATE cột `status` của `authenticated` bị thu hồi (còn `full_name, phone, role`). Mọi helper RLS (`has_owner_access`, `can_access_property`, `accessible_owner_ids`, `staff_property_ids`, `staff_room_ids`) chỉ tính `employees.status = 'active'`, nên nhân viên bị khóa mất phạm vi ngay ở câu lệnh kế tiếp (không cần hủy phiên Auth); web session cũng chỉ nhận MANAGER/STAFF từ bản ghi `active`.

Thiết lập lần đầu (20261216000400, `/onboarding/setup` bước 3–4): `set_utility_rate`, `save_services`, `save_bank_account` — nhận `p_owner_id` từ server (session) và tự kiểm quyền, khóa `private.lock_owner` khi đổi bảng giá để tránh hai dòng chồng thời gian.

Realtime: `public.invoices` nằm trong publication `supabase_realtime` (20261216000900). Supabase Realtime áp dụng RLS SELECT của người đăng ký → người thuê chỉ nhận thay đổi hóa đơn của mình (hook `useInvoiceStatus` trên trang hóa đơn cổng người thuê).

Trigger: `set_updated_at` (mọi bảng có `updated_at`), `handle_new_user` (chỉ nhận `account_type` OWNER/TENANT từ metadata — **không bao giờ** SUPER_ADMIN; `EMPLOYEE` = nhân viên được mời, tạo tài khoản **không vai trò**, MANAGER/STAFF chỉ có khi `accept_employee_invite`), `enforce_plan_limit` (rooms, properties, employees — khi INSERT) + `enforce_plan_limit_reactivate` (khi archived→active, disabled→invited/active — SEC-007), `guard_room_status`, `audit` (bảng tài chính + `rooms`), `audit_logs_immutable`, `reading_attribution` (`recorded_by`/`confirmed_by` do server đặt; chỉ OWNER/MANAGER xác nhận được — SEC-010), `sync_profile_email` trên `auth.users` (email hồ sơ chỉ đổi theo Supabase Auth — SEC-009).

Quyền cột (SEC-001/002/009): `employees` — client chỉ ghi `owner_id, full_name, email, phone, role` (insert) và `full_name, phone, role` (update; `status` chỉ qua `set_employee_locked` từ 20261216000300); `tenants.user_id` không ghi được từ client; `profiles` chỉ cập nhật `full_name, phone, avatar_url`.
Audit (SEC-015): `ip`, `user_agent`, `request_id` do client gửi qua PostgREST được lưu ở `metadata.client_reported` (chỉ để đối chiếu, **không tin cậy**); cột `ip/user_agent/request_id` không còn được điền từ header của client.

## 5. Storage (đều private)

| Bucket | Nội dung | Đọc / ghi |
|---|---|---|
| `meter-photos` | Ảnh đồng hồ | nhân viên của chủ nhà |
| `maintenance-photos` | Ảnh sự cố — đường dẫn `{owner_id}/{room_id}/{file}` | OWNER/MANAGER; STAFF theo phòng được gán; người thuê chỉ phòng **đang** thuê (SEC-006) |
| `tenant-documents` | CCCD, hợp đồng scan | chỉ OWNER, MANAGER |
| `verification-documents` | Giấy tờ xác minh chủ nhà | chính OWNER + SUPER_ADMIN |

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
