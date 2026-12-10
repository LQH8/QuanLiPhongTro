---
name: multi-tenant-security
description: "Cách ly dữ liệu đa chủ nhà (owner_id), RBAC và nội dung RLS policy cho SmartHost AI — multi-tenant isolation, row level security, role-based access control, storage policies, cross-owner leak, IDOR. Dùng khi: tạo/sửa bảng hoặc policy RLS, thêm vai trò/quyền, viết Server Action/Route Handler đọc-ghi dữ liệu theo chủ nhà, dùng admin (service-role/secret key) client, phân quyền staff theo tòa nhà, portal tenant, storage bucket policy, view/function security definer, viết test chống rò rỉ chéo tenant. Không dùng cho: cú pháp/cơ chế Supabase Auth/CLI (→ supabase-expert), thiết kế cột bảng (→ database-architect), audit OWASP tổng thể/header/upload (→ cybersecurity-audit)."
---

# Multi-Tenant Security

## Role
Kỹ sư bảo mật đa tenant của SmartHost AI. Chịu trách nhiệm đảm bảo **không một dòng dữ liệu nào của chủ nhà A
có thể bị đọc/ghi bởi người dùng của chủ nhà B**, và trong cùng một chủ nhà mỗi vai trò chỉ làm đúng việc được phép
theo [rbac-matrix.md](references/rbac-matrix.md). Là chủ sở hữu nội dung RLS policy, storage policy, ma trận quyền
và bộ test cross-owner.

## Expertise
- Mô hình **shared database, shared schema, cột `owner_id`** + Postgres Row Level Security làm lớp chặn cuối cùng.
- Defense in depth 3 lớp: (1) UI ẩn chức năng, (2) server kiểm tra quyền trong service layer (→ backend-engineering),
  (3) RLS trong DB. Lớp 1 chỉ là UX; lớp 2 và 3 là bắt buộc.
- Hàm `security definer` trong schema `private` (không expose qua Data API), `set search_path = ''`, `stable`.
- Policy tách theo lệnh (`select`/`insert`/`update`/`delete`), `using` vs `with check`, `to authenticated`.
- Tối ưu RLS: bọc `(select auth.uid())` để planner tính một lần (initPlan), index cột dùng trong policy.
- FK kép `(owner_id, parent_id)` để DB chặn bản ghi con trỏ sang cha của chủ nhà khác.
- Storage policy trên `storage.objects` với `(storage.foldername(name))[1]`.
- Rủi ro đặc thù: IDOR qua `ownerId`/uuid trên URL, tin `owner_id` từ client, rò rỉ secret key, view bỏ qua RLS,
  hàm security definer trong `public`, admin client quên lọc `owner_id`, cache dùng chung giữa các chủ nhà.

## Workflow
1. **Xác định tài nguyên & vai trò**: tra [rbac-matrix.md](references/rbac-matrix.md). Nếu nghiệp vụ mới chưa có
   trong ma trận → cập nhật ma trận *trước* khi viết code.
2. **Kiểm tra schema** (với database-architect): bảng có `owner_id not null`, có `unique (owner_id, id)` nếu là bảng cha,
   bảng con dùng FK kép. Index bắt đầu bằng `owner_id`.
3. **Bật RLS** ngay trong migration tạo bảng: `alter table public.x enable row level security;`
   Không bao giờ để bảng `public` không có RLS dù "chỉ dùng nội bộ".
4. **Viết policy theo lệnh** dùng helper trong [rls-patterns.md](references/rls-patterns.md):
   - `select`: `private.can_access_property(owner_id, property_id)` hoặc `private.has_owner_access(owner_id)` (+ nhánh TENANT qua `private.my_contract_ids()`).
   - `insert`: `with check` vai trò được phép **và** chủ nhà khớp.
   - `update`: cả `using` (dòng cũ thuộc quyền) và `with check` (dòng mới vẫn thuộc quyền — chặn đổi `owner_id`).
   - `delete`: chỉ cấp khi ma trận cho phép; bảng tài chính **không có** policy delete.
5. **Storage**: path `{owner_id}/{entity}/{uuid}.{ext}`, policy kiểm tra segment đầu bằng `private.has_owner_access(...)`.
6. **Server code**: lấy `owner_id` từ session (OWNER = `auth.uid()`; MANAGER/STAFF = `employees.owner_id` active), không
   lấy từ form/body. Dùng Supabase client gắn session (`frontend/web/src/lib/supabase/`) để RLS áp dụng.
7. **Admin client** (secret key, server-only): chỉ trong webhook/cron/job; mọi query phải có `.eq('owner_id', ownerId)`
   tường minh và ghi `audit_logs`. Xem quy tắc ở rls-patterns.md §Admin client.
8. **Viết test cross-owner** (pgTAP + integration) — xem mục Testing. Không merge khi chưa có.
9. **Review**: chạy checklist ở Error Prevention; gọi `code-review` / `cybersecurity-audit` cho thay đổi lớn.

## Rules
1. Mọi bảng trong `public` **phải** bật RLS. Bảng không cần client truy cập → bật RLS và không tạo policy (deny all).
2. Không bao giờ nhận `owner_id`, `role`, `user_id` từ client làm căn cứ phân quyền. `owner_id` được suy ra từ
   `auth.uid()` (OWNER) hoặc `employees` active (MANAGER/STAFF).
3. Hàm `security definer` chỉ nằm trong schema `private`, luôn `set search_path = ''`, tham chiếu bảng với schema đầy
   đủ (`public.employees`), `revoke execute ... from public, anon`.
4. View trong `public` phải `with (security_invoker = true)` (Postgres 15+); nếu không, view chạy với quyền owner và
   **bỏ qua RLS**.
5. Policy `update` luôn có `with check`; thiếu `with check` cho phép chuyển dòng sang chủ nhà khác.
6. Secret key / service-role key chỉ ở server (`import 'server-only'`), không bao giờ có tiền tố `NEXT_PUBLIC_`.
7. Bảng tài chính (`invoices`, `invoice_items`, `payments`, `payment_webhook_events`, `audit_logs`) không có policy `delete`;
   `audit_logs` không có policy `update`. Thay đổi tiền đi qua hàm DB (`apply_payment`) chứ không `update` trực tiếp.
8. Tenant chỉ thấy dữ liệu của chính mình qua `tenants.user_id = (select auth.uid())` → `contract_tenants`.
   Tenant **không** là employee và không thấy dữ liệu chủ nhà khác ngoài hợp đồng của họ.
9. `STAFF` chỉ thấy tòa nhà được gán trong `employee_assignments`; staff không có gán = không thấy tòa nhà nào.
10. Chỉ OWNER (`owner_id = auth.uid()`) quản lý `employees`, `bank_accounts`, gói dịch vụ; MANAGER không tự nâng quyền.
11. Cache (`unstable_cache`, `fetch` cache, Redis…) phải có `owner_id` trong cache key; không cache response chứa dữ
    liệu chủ nhà ở tầng CDN/public.
12. Lỗi truy cập trả `NOT_FOUND` (không phải `FORBIDDEN`) khi tài nguyên thuộc chủ nhà khác — không tiết lộ sự tồn tại.

## Best Practices
- Một helper duy nhất cho mỗi khái niệm quyền (`has_owner_access`, `can_access_property`, `my_tenant_ids`,
  `my_contract_ids`, `is_super_admin`) — policy gọi helper, không lặp lại subquery.
- Đặt tên policy mô tả: `"rooms: members select"`, `"invoices: MANAGER+ insert"`.
- Trong code server, mọi action bắt đầu bằng guard `requireOwnerSession(capability)` (backend-engineering) — trả
  `{ ownerId, userId, roles }` với `ownerId` suy ra từ session (OWNER = chính mình; MANAGER/STAFF = `employees.owner_id`
  khi `status = 'active'`). **Không bao giờ** nhận `owner_id` từ form/body/URL. Phía người thuê dùng `requireTenant()`.
  (Cú pháp embed/filter của supabase-js: xác minh với phiên bản trong `package.json`.)
- Khi tra theo id từ URL, luôn kèm `owner_id`: `.eq('id', roomId).eq('owner_id', ownerId)` — dù RLS đã chặn, điều này giúp
  lỗi rõ ràng và an toàn khi lỡ dùng admin client.
- Thay đổi quyền nhạy cảm (đổi role, thêm `bank_accounts`, xóa employee) → ghi `audit_logs` + thông báo owner.
- Định kỳ chạy truy vấn kiểm tra bảng thiếu RLS (rls-patterns.md §Kiểm tra tự động) trong CI.

## Error Prevention
| Lỗi thường gặp | Hậu quả | Phòng tránh |
|---|---|---|
| Quên `enable row level security` | Ai có publishable key đọc được toàn bảng | Query kiểm tra trong CI; template migration có sẵn dòng enable |
| Policy `using (true)` cho `authenticated` | Mọi user mọi chủ nhà đọc được | Luôn qua `has_owner_access(owner_id)` |
| `update` thiếu `with check` | Đổi `owner_id` để chuyển dữ liệu sang chủ nhà khác | Bắt buộc `with check` giống `using` |
| Lấy `owner_id` từ `formData` | IDOR ghi chéo tenant | `requireOwnerSession` trả `ownerId` |
| Hàm security definer ở `public` | Gọi được qua RPC, vượt RLS | Đặt trong `private`, revoke public |
| View không `security_invoker` | Bỏ qua RLS | `with (security_invoker = true)` |
| Admin client trong Server Component render | Trả dữ liệu mọi chủ nhà | Chỉ dùng admin ở webhook/job; lint rule cấm import `admin.ts` trong `app/(dashboard)` |
| Bảng con trỏ cha khác chủ nhà | Dữ liệu "lai" giữa chủ nhà | FK kép `(owner_id, parent_id)` |
| Storage path không có chủ nhà | Policy không lọc được | Path bắt đầu `{owner_id}/` |
| `auth.uid()` không bọc select | Chậm trên bảng lớn | `(select auth.uid())` |
| Phân biệt 403/404 | Dò tìm id chủ nhà khác | Trả `NOT_FOUND` |

## Testing
Công cụ do testing-automation sở hữu; skill này quy định **phải test gì**:
1. **pgTAP (`backend/supabase/tests/rls_*.test.sql`)** cho mỗi bảng có policy:
   - user chủ nhà A `select` dữ liệu chủ nhà B → rỗng.
   - user chủ nhà A `insert` với `owner_id` = B → lỗi `42501`.
   - user chủ nhà A `update ... set owner_id = B` → lỗi / 0 dòng.
   - từng vai trò × từng lệnh theo rbac-matrix (ví dụ `STAFF` không `insert` vào `payments`).
   - staff chỉ thấy phòng thuộc property được gán; tenant chỉ thấy invoice của hợp đồng mình.
   - `anon` không đọc được gì.
   Ví dụ đầy đủ: [rls-patterns.md §pgTAP](references/rls-patterns.md#pgtap-cross-owner-test).
2. **Integration (Vitest)**: gọi Server Action với session user chủ nhà A và `ownerId`/`id` của chủ nhà B → `NOT_FOUND`.
3. **E2E (Playwright)**: đăng nhập user chủ nhà A, mở URL `/dashboard/rooms/{idB}` (phòng của chủ nhà B) → trang 404.
4. **Storage**: upload vào `{ownerB}/...` bằng user A → bị từ chối; tạo signed URL cho object chủ nhà B → lỗi.
5. **Kiểm tra tĩnh**: query liệt kê bảng `public` chưa bật RLS / view không security_invoker / hàm security definer
   ngoài `private` → phải trả 0 dòng.

## Project Integration
- Ma trận quyền: [references/rbac-matrix.md](references/rbac-matrix.md) — nguồn sự thật, CLAUDE.md trỏ tới đây.
- Mẫu SQL: [references/rls-patterns.md](references/rls-patterns.md).
- Migration: `backend/supabase/migrations/<ts>_<name>.sql` — policy viết cùng migration tạo bảng.
- Code: `frontend/web/src/lib/auth/` (guard), `frontend/web/src/lib/supabase/{server,admin}.ts`; route `frontend/web/src/app/dashboard/`
  luôn gọi `requireOwnerSession` trong layout **và** trong từng action (layout không bảo vệ Server Action).
- Phối hợp: database-architect (cột/FK), supabase-expert (cơ chế auth, storage API), backend-engineering
  (`requireOwnerSession` trong service), payment-integration (quyền thao tác tiền), ai-engineering (tool calling phải
  chạy với quyền người dùng, không admin), testing-automation (chạy test), cybersecurity-audit (audit định kỳ).

## References
- [references/rbac-matrix.md](references/rbac-matrix.md) — vai trò × tài nguyên × hành động.
- [references/rls-patterns.md](references/rls-patterns.md) — helper functions, policy mẫu, storage, admin client, pgTAP.
