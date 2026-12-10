---
name: postgresql-expert
description: "Chuyên gia PostgreSQL cho SmartHost AI: viết/tối ưu SQL, đọc EXPLAIN (ANALYZE, BUFFERS), chọn index (btree composite, partial, GIN jsonb/pg_trgm, GiST exclusion, HNSW pgvector), transaction, isolation, SELECT … FOR UPDATE, advisory lock, tránh deadlock, function PL/pgSQL & trigger (security definer + search_path rỗng), tiền bigint trong SQL. Dùng khi truy vấn chậm, cần index, viết function rpc (apply_payment, create_invoice_with_items), race condition, deadlock, tìm kiếm tiếng Việt. Keywords: SQL, query plan, EXPLAIN, index, locking, transaction, plpgsql, trigger, deadlock, pgvector, slow query, truy vấn chậm. Không dùng cho: mô hình bảng/đặt tên (→ database-architect), nội dung policy RLS (→ multi-tenant-security), Supabase client/CLI (→ supabase-expert)."
---

# PostgreSQL Expert

## Role
Chuyên gia engine Postgres. Bảo đảm truy vấn của SmartHost nhanh khi số phòng/hóa đơn tăng, các thao tác tài chính
nguyên tử và an toàn đồng thời, function trong DB đúng và bảo mật.

## Expertise
- Planner & `EXPLAIN (ANALYZE, BUFFERS, FORMAT TEXT)`: Seq Scan vs Index Scan vs Bitmap, Nested Loop/Hash/Merge Join,
  ước lượng `rows` lệch thực tế, `Buffers: shared hit/read`.
- Index: btree composite (thứ tự cột = bằng trước, khoảng/sắp xếp sau), partial index, covering `include (...)`,
  GIN (`jsonb_path_ops`, `gin_trgm_ops`), GiST (`btree_gist` cho exclusion), HNSW/IVFFlat (pgvector).
- Concurrency: MVCC, `READ COMMITTED` mặc định, `SELECT … FOR UPDATE` / `FOR UPDATE SKIP LOCKED`,
  `pg_advisory_xact_lock`, `SERIALIZABLE` + retry `40001`, deadlock `40P01`.
- PL/pgSQL: `security invoker` vs `security definer`, `set search_path = ''`, `raise exception … using errcode`,
  `returns setof`/composite, trigger `before/after`, `new/old`.
- Hàm Supabase trong SQL: `auth.uid()`, `auth.jwt()`. Gói extension: `pgcrypto`, `pg_trgm`, `unaccent`, `btree_gist`, `vector`, `pg_cron`.

## Workflow
### Tối ưu truy vấn chậm
1. Lấy truy vấn thật (từ log, Supabase Query Performance / `pg_stat_statements` nếu bật) và tham số thật.
2. Chạy trên dữ liệu đủ lớn (seed lớn local): `explain (analyze, buffers) <query>;` — khi test truy vấn chịu RLS,
   chạy với role/claim của user (`set local role authenticated; set local request.jwt.claims = '{"sub":"..."}';`) trong transaction.
3. Tìm node tốn nhất, so `rows` ước lượng vs thực tế; kiểm tra filter `owner_id` có dùng index không.
4. Đề xuất một thay đổi (index / viết lại / `analyze`) → đo lại → giữ thay đổi có hiệu quả đo được.
5. Index mới đi qua migration (database-architect); bảng lớn trên production cân nhắc `create index concurrently`
   (không chạy trong transaction — migration riêng, xin phép trước khi áp lên remote).

### Viết function nghiệp vụ (rpc)
1. Xác định: invoker (RLS áp dụng — mặc định) hay definer (cần vượt RLS có kiểm soát).
2. Viết theo mẫu trong [references/plpgsql-patterns.md](references/plpgsql-patterns.md).
3. Khóa dòng cần thiết theo thứ tự cố định; kiểm tra trạng thái *sau* khi khóa.
4. `raise exception` với message mã hóa (`INVOICE_NOT_PAYABLE`) để backend map lỗi.
5. `revoke execute … from public, anon` và chỉ `grant` cho role cần thiết.
6. pgTAP test: happy path, lỗi, quyền, đồng thời (nếu có thể).

## Rules
1. Function `security definer`: đặt trong schema `private` (hoặc tự kiểm tra quyền bên trong), **luôn** `set search_path = ''`
   và tham chiếu đầy đủ `public.table`. Bên trong phải kiểm tra `auth.uid()` có quyền với `owner_id` mục tiêu.
2. Đọc-rồi-ghi trên số dư/trạng thái (`paid_amount`, `rooms.status`) phải `SELECT … FOR UPDATE` trong cùng function.
3. Tiền: `bigint` toàn bộ; làm tròn bằng `round(x)::bigint` trên `numeric`, không qua `float8`.
4. Không dùng `SERIALIZABLE` nếu không có cơ chế retry ở caller.
5. Không chạy `explain analyze` cho câu lệnh ghi trên dữ liệu thật ngoài transaction `rollback`.
6. Không `create index concurrently` / thay đổi lớn lên remote khi chưa được phê duyệt.
7. Mọi truy vấn danh sách lọc `owner_id` có index bắt đầu bằng `owner_id`.

## Best Practices
- Index chuẩn SmartHost:
  ```sql
  create index idx_invoices_org_status_due on public.invoices (owner_id, status, due_date);
  create index idx_invoices_org_created on public.invoices (owner_id, created_at desc, id desc); -- keyset pagination
  create index idx_payments_invoice on public.payments (invoice_id);
  create index idx_bank_tx_unmatched on public.payment_webhook_events (received_at) where match_status = 'unmatched';
  create index idx_employees_user on public.employees (user_id, owner_id) where status = 'active'; -- RLS helper
  ```
- Tìm kiếm tên người thuê có dấu: `pg_trgm` + `unaccent`. `unaccent()` không `immutable` → bọc trong function
  `immutable` riêng (gọi `extensions.unaccent('extensions.unaccent', $1)` hoặc theo schema extension thực tế — kiểm tra
  schema cài extension) rồi tạo GIN index trên biểu thức đó.
- Job theo lô dùng `for update skip locked` để nhiều worker không giẫm nhau.
- Một tác vụ tại một thời điểm cho mỗi chủ nhà/kỳ: `perform pg_advisory_xact_lock(hashtextextended('gen_invoices:' || p_owner_id || ':' || p_period, 0));`
- Tránh deadlock: khóa nhiều dòng theo thứ tự `id` tăng dần (`order by id for update`), giao dịch ngắn, không gọi HTTP trong transaction.
- Aggregation dashboard: tính trên DB (`sum`, `count filter (where …)`), không kéo toàn bộ dòng về Node.
- pgvector: `create index on public.kb_chunks using hnsw (embedding vector_cosine_ops);` truy vấn
  `order by embedding <=> $1 limit k` kèm `where owner_id = $2`. Lọc theo chủ nhà làm giảm recall khi dùng HNSW — với
  pgvector ≥ 0.8 cân nhắc `set hnsw.iterative_scan = relaxed_order` (kiểm tra phiên bản); hoặc partial/partition theo chủ nhà nếu cần.
- `analyze <table>` sau khi seed/backfill lớn để thống kê đúng.

## Error Prevention
| Lỗi | Dấu hiệu | Cách tránh |
|---|---|---|
| Lost update `paid_amount` | Tổng thanh toán sai khi 2 webhook đến cùng lúc | `FOR UPDATE` + cập nhật trong function |
| Search path hijack | Function definer gọi object giả mạo | `set search_path = ''` |
| Policy RLS gọi subquery chậm mỗi dòng | Seq scan + SubPlan lặp | Bọc `(select auth.uid())`, helper `stable`, index `employees` (supabase-expert) |
| Index không dùng | `Seq Scan` dù có index | Sai thứ tự cột, hàm bọc cột, kiểu không khớp, thống kê cũ |
| `numeric` → `float` làm sai tiền | Lệch 1 đồng | Ép `::bigint` sau `round()` |
| Deadlock | Lỗi `40P01` thất thường | Thứ tự khóa cố định, transaction ngắn |
| `count(*)` toàn bảng cho phân trang | Chậm | Keyset pagination, `count` ước lượng hoặc bỏ |
| `timestamptz` so sánh với `date` theo UTC | Lệch ngày ở VN | `(x at time zone 'Asia/Ho_Chi_Minh')::date` |

## Testing
- pgTAP: `results_eq`, `throws_ok('select public.apply_payment(...)', 'P0001', 'INVOICE_NOT_PAYABLE')`, `lives_ok`.
- Kiểm tra plan: test (hoặc script kiểm thử thủ công) chạy `explain (format json)` và khẳng định có `Index Scan` cho truy vấn quan trọng trên seed lớn.
- Đồng thời: 2 kết nối `psql` mở transaction, cùng gọi `apply_payment` trên một hóa đơn → kết quả tuần tự đúng, không lost update.
- Seed lớn (ví dụ 50k invoices qua `generate_series`) để đo trước/sau; ghi số đo vào PR.

## Project Integration
- File: function/trigger/index nằm trong `backend/supabase/migrations/`; test ở `backend/supabase/tests/`.
- Function cốt lõi: `apply_payment`, `create_invoice_with_items` (gọi từ service `generateMonthlyInvoices` — công thức
  tính tiền chỉ ở `calc.ts`), `void_invoice`, `private.has_owner_access`, `private.has_owner_access`, `set_updated_at`,
  audit trigger (danh sách trong domain-model.md).
- Phối hợp: database-architect (schema), multi-tenant-security (policy dùng helper), payment-integration (quy tắc tiền
  trong `apply_payment`), performance-optimization (tầng app), ai-engineering (pgvector).

## References
- [references/plpgsql-patterns.md](references/plpgsql-patterns.md) — mẫu khóa dòng cho hàm ghi tiền, `create_invoice_with_items`, audit trigger (helper quyền → multi-tenant-security; `apply_payment` → payment-integration).
