# Backend — máy chủ & dữ liệu

| Thư mục | Là gì |
|---|---|
| `api/` | Package `@smarthost/api-client`: đọc dữ liệu (`SupabaseDataSource`, `DemoDataSource`), ghi dữ liệu (`mutations`), xử lý webhook SePay (`server/`) |
| `supabase/` | Database PostgreSQL trên Supabase: `migrations/` (bảng, RLS, hàm nghiệp vụ như `apply_payment`), `seed.sql`, `tests/` (pgTAP), `functions/` |

Lệnh (chạy ở thư mục gốc):
- `npm run db:validate` — chạy toàn bộ migration + kiểm tra RLS bằng PGlite (không cần Docker).
- `npm run supabase -- <lệnh>` — Supabase CLI trỏ vào `backend/supabase` (vd. `npm run supabase -- migration new ten_migration`).
  `db push` / migration lên môi trường thật **phải xin phép trước**.

Kiểu dữ liệu, schema Zod và công thức tính tiền dùng chung nằm ở `packages/` (types, schemas, shared).
