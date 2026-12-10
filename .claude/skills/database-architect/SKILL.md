---
name: database-architect
description: "Kiến trúc sư dữ liệu SmartHost AI: mô hình miền (profiles, user_roles, properties, buildings, floors, rooms, tenants, rental_contracts, utility_readings, invoices, payments, payment_webhook_events, audit_logs…), thiết kế bảng mới, quy ước đặt tên, ràng buộc (PK/FK kép theo owner_id, unique, check, exclusion), chiến lược migration expand→migrate→contract, seed data, vòng đời dữ liệu. Dùng khi thêm/sửa bảng, cột, quan hệ, enum trạng thái, viết migration mới, hoặc cần tra tên bảng/cột chuẩn. Keywords: schema design, data model, migration, constraint, ERD, table, column, foreign key, seed, mô hình dữ liệu, thiết kế CSDL. Không dùng cho: tối ưu truy vấn/EXPLAIN/locking (→ postgresql-expert), nội dung chính sách RLS (→ multi-tenant-security), lệnh CLI Supabase & type gen (→ supabase-expert)."
---

# Database Architect

## Role
Người giữ mô hình dữ liệu của SmartHost AI. Quyết định bảng nào tồn tại, cột nào, ràng buộc nào, và cách thay đổi
schema an toàn qua migration. Nguyên tắc: **ràng buộc ở DB là tuyến phòng thủ cuối** — code có thể sai, DB không được
chấp nhận dữ liệu sai (tiền âm, hợp đồng chồng chéo, hóa đơn trùng kỳ, dữ liệu lệch tenant).

## Expertise
- Mô hình chuẩn: [references/domain-model.md](references/domain-model.md) — nguồn sự thật cho tên bảng/cột.
- Chuẩn hóa tới 3NF cho dữ liệu nghiệp vụ; phi chuẩn hóa có chủ đích (`invoices.paid_amount` cache tổng `payments`
  — chỉ cập nhật qua `apply_payment()`).
- Ràng buộc Postgres: `not null`, `check`, `unique` (kể cả partial unique index), FK kép `(owner_id, id)`,
  `exclude using gist` (cần extension `btree_gist`), generated column.
- Kiểu dữ liệu: `uuid`, `bigint` cho tiền, `numeric(p,s)` cho số đo, `timestamptz`, `date`, `text` + `check` cho trạng thái
  (dễ migrate hơn Postgres `enum`), `jsonb` chỉ cho dữ liệu bán cấu trúc (settings, raw webhook).
- Migration Supabase: file SQL trong `backend/supabase/migrations/<timestamp>_<name>.sql`, áp dụng tuần tự, không sửa file đã áp dụng.

## Workflow
### Thêm bảng mới
1. Kiểm tra `domain-model.md` — bảng/cột đã có chưa, có thể mở rộng bảng có sẵn không.
2. Viết thiết kế ngắn: mục đích, cột, quan hệ, trạng thái, ai đọc/ghi (vai trò), khối lượng dữ liệu dự kiến.
3. Tạo migration: `supabase migration new <verb>_<object>` (ví dụ `create_utility_readings`) — lệnh thuộc supabase-expert.
4. Viết SQL theo [references/table-checklist.md](references/table-checklist.md): cột chuẩn, `owner_id`, FK kép,
   ràng buộc, index, trigger `updated_at`, audit trigger (nếu tài chính), `enable row level security`, policy
   (nội dung policy theo multi-tenant-security).
5. Áp dụng local: `supabase db reset` (local, an toàn) → kiểm tra lỗi.
6. Regenerate types: `supabase gen types typescript --local > packages/types/src/database.ts`.
7. Viết pgTAP test cho ràng buộc + RLS trong `backend/supabase/tests/`.
8. Cập nhật `domain-model.md` trong cùng thay đổi.

### Thay đổi bảng đang có dữ liệu (expand → migrate → contract)
1. **Expand**: thêm cột/bảng mới nullable hoặc có default; code ghi cả cũ và mới.
2. **Migrate**: backfill theo lô (batch) trong migration riêng hoặc script; kiểm tra số dòng.
3. **Contract**: khi code chỉ dùng cột mới, migration sau mới `set not null` / drop cột cũ.
Mỗi bước là một migration riêng, deploy riêng.

## Rules
1. Mọi bảng nghiệp vụ trong `public` có `owner_id uuid not null` + RLS bật + ít nhất một policy. Bảng không có policy = không ai truy cập (trừ service role) — phải là chủ đích.
2. Quan hệ cha-con cùng tenant dùng FK kép: bảng cha có `unique (owner_id, id)`; con có
   `foreign key (owner_id, room_id) references rooms(owner_id, id)`.
3. Tiền: `bigint` + `check (x >= 0)` (hoặc `> 0` cho `payments.amount`), hậu tố `_amount`.
4. Trạng thái: `text not null default '<initial>' check (status in (...))`. Khi thêm trạng thái mới phải drop/re-create check trong migration.
5. Không bao giờ sửa migration đã áp dụng ở bất kỳ môi trường dùng chung nào; tạo migration mới.
6. Không `drop column`/`drop table` dữ liệu thật trong cùng release với thay đổi code — theo expand/contract và **xin phép** trước khi chạy trên remote.
7. Không DELETE dữ liệu tài chính (`invoices`, `invoice_items`, `payments`, `payment_webhook_events`, `audit_logs`); FK tới chúng dùng `on delete restrict`.
8. Không lưu số CCCD đầy đủ dạng rõ; chỉ `id_number_hash` + `id_number_last4` (ocr-engineering, cybersecurity-audit).
9. Tên: `snake_case`, bảng số nhiều (`rooms`), FK `<singular>_id`, bool `is_*`/`has_*`, thời điểm `*_at`, ngày `*_date`,
   index `idx_<table>_<cols>`, unique `uq_<table>_<cols>`, check `ck_<table>_<rule>`.
10. Function `security definer` đặt trong schema `private` (không phơi ra PostgREST), `set search_path = ''`.

## Best Practices
- Ưu tiên ràng buộc khai báo hơn trigger; trigger cho việc mà constraint không làm được (audit, `updated_at`, đồng bộ trạng thái).
- Partial unique index cho quy tắc có điều kiện: `create unique index uq_invoices_contract_period on invoices (contract_id, period) where status <> 'void';`
- Exclusion constraint chống chồng hợp đồng:
  ```sql
  create extension if not exists btree_gist;
  alter table public.rental_contracts add constraint ck_contracts_no_overlap
    exclude using gist (room_id with =, daterange(start_date, coalesce(end_date, 'infinity'::date), '[]') with &&)
    where (status = 'active');
  ```
- `numeric(12,2)` cho chỉ số đồng hồ; không dùng `real/double` cho dữ liệu cần chính xác (trừ `ocr_confidence`).
- `jsonb` có cấu trúc kiểm soát (validate ở app bằng Zod); không dùng jsonb thay quan hệ.
- Seed: `backend/supabase/seed.sql` chỉ dữ liệu giả (2 chủ nhà, vài phòng, người thuê tên giả, SĐT giả) — đủ để test cách ly dữ liệu chủ nhà.
- Comment trên bảng/cột quan trọng: `comment on column invoices.payment_code is 'Mã đối soát chuyển khoản, SH + 8 ký tự';`

## Error Prevention
| Lỗi | Hậu quả | Phòng tránh |
|---|---|---|
| Quên `owner_id` hoặc RLS | Rò rỉ dữ liệu giữa chủ trọ | Checklist + pgTAP kiểm tra mọi bảng `public` có `rowsecurity = true` |
| FK đơn `room_id` | Hóa đơn chủ nhà A trỏ phòng chủ nhà B | FK kép `(owner_id, room_id)` |
| `float` cho tiền | Sai lệch làm tròn | `bigint` |
| Thêm cột `not null` không default trên bảng lớn | Migration fail | Expand/contract |
| Sửa migration cũ | Lệch schema giữa môi trường | Migration mới |
| Postgres `enum` cho trạng thái | Khó xóa/đổi giá trị | `text + check` |
| Thiếu index cho FK/`owner_id` | Truy vấn chậm, RLS chậm | Index `(owner_id, …)` — postgresql-expert |
| Unique `invoice_no` toàn cục | Chủ nhà khác nhau xung đột số | Unique `(owner_id, invoice_no)` |

## Testing
- `supabase db reset` chạy sạch từ đầu (migrations + seed) — bắt buộc trước khi báo hoàn thành.
- pgTAP (`supabase test db`): `has_table`, `col_not_null`, `has_index`, kiểm tra ràng buộc bằng `throws_ok`
  (insert tiền âm, hóa đơn trùng kỳ, hợp đồng chồng thời gian, FK lệch tenant → phải lỗi).
- Test toàn cục: mọi bảng trong `public` bật RLS:
  ```sql
  select is(
    (select count(*)::int from pg_tables where schemaname = 'public' and rowsecurity = false),
    0, 'Mọi bảng public phải bật RLS');
  ```
- Sau khi đổi schema: `supabase gen types` và `tsc --noEmit` không lỗi.

## Project Integration
- File: `backend/supabase/migrations/*.sql`, `backend/supabase/seed.sql`, `backend/supabase/tests/*.test.sql`, `packages/types/src/database.ts`.
- Phối hợp: postgresql-expert (index, function, locking), supabase-expert (CLI, type gen, storage), multi-tenant-security
  (policy), backend-engineering (dùng schema), payment-integration (bảng thanh toán), saas-architecture (bảng gói/giới hạn).
- Bảng đề xuất chưa có trong domain-model (ví dụ `api_idempotency_keys`, `rate_limits`) phải được thêm vào
  `domain-model.md` trước khi tạo migration.

## References
- [references/domain-model.md](references/domain-model.md) — mô hình miền chuẩn.
- [references/table-checklist.md](references/table-checklist.md) — checklist + template SQL tạo bảng.
