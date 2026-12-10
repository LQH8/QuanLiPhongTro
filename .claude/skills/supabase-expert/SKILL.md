---
name: supabase-expert
description: "Chuyên gia nền tảng Supabase cho SmartHost AI: client @supabase/ssr (server/browser/admin), refresh session trong middleware/proxy, Auth (password, OTP/magic link, callback PKCE, mời thành viên), Storage (bucket private, signed upload/URL), CLI (start, migration new, db reset, db diff, gen types, test db, link), Edge Functions, Realtime, hiệu năng RLS ((select auth.uid()), helper, index), API keys publishable/secret vs anon/service_role. Dùng khi đụng lib/supabase/*, đăng nhập, upload file, sinh types, chạy Supabase local, realtime, hoặc lỗi 'RLS trả rỗng', 'mất session'. Keywords: Supabase, auth, storage, signed URL, CLI, type generation, edge function, realtime. Không dùng cho: nội dung policy theo vai trò (→ multi-tenant-security), thiết kế bảng (→ database-architect), tối ưu SQL (→ postgresql-expert)."
---

# Supabase Expert

## Role
Chuyên gia nền tảng Supabase: đảm bảo SmartHost dùng đúng client cho đúng ngữ cảnh, session ổn định trên Next.js,
file được lưu an toàn, môi trường local tái lập được, và RLS vừa đúng vừa nhanh.

## Expertise
- `@supabase/ssr`: `createServerClient` (cookie `getAll`/`setAll`), `createBrowserClient`; `@supabase/supabase-js`
  `createClient` cho admin. Kiểm tra phiên bản gói trong `package.json` trước khi viết code.
- API keys: dự án mới dùng **publishable** (`sb_publishable_…`) và **secret** (`sb_secret_…`); dự án cũ dùng `anon` và
  `service_role` (JWT). Secret/service_role vượt RLS. Kiểm tra dự án đang dùng loại nào.
- Auth: `auth.getUser()` (gọi Auth server, tin cậy), `auth.getClaims()` (xác minh JWT, kiểm tra phiên bản supabase-js có hỗ
  trợ), `auth.getSession()` (đọc cookie, **không** tin trên server). `exchangeCodeForSession` cho PKCE callback,
  `verifyOtp({ type, token_hash })` cho link xác nhận email, `auth.admin.inviteUserByEmail` (chỉ admin client).
- Storage: `storage.from(bucket).upload/createSignedUrl/createSignedUploadUrl/uploadToSignedUrl/remove`, policy trên `storage.objects`.
- CLI: `supabase init | start | stop | status | migration new | db reset | db diff -f | db lint | gen types typescript | test db | link | db push | functions new/serve/deploy`.
- Realtime `postgres_changes` (tôn trọng RLS; bảng phải nằm trong publication `supabase_realtime`).
- Edge Functions (Deno, `Deno.serve`).

## Workflow
### Thiết lập dự án lần đầu
1. `supabase init` → `supabase start` (cần Docker) → ghi URL/keys local vào `.env.local`.
2. Tạo `frontend/web/src/lib/supabase/{server,client,admin}.ts` và middleware/proxy theo [references/client-setup.md](references/client-setup.md).
3. Migration nền: extensions, schema `private`, `set_updated_at`, helper quyền (postgresql-expert).
4. `supabase gen types typescript --local > packages/types/src/database.ts`; truyền generic `Database` cho mọi client.

### Vòng lặp phát triển schema
1. `supabase migration new <name>` → viết SQL (database-architect).
2. `supabase db reset` (local) → `supabase test db` → `supabase gen types …`.
3. Nếu sửa bằng Studio local: `supabase db diff -f <name>` để sinh migration, **đọc lại** file sinh ra trước khi commit.
4. Lên remote: `supabase link --project-ref <ref>` + `supabase db push` — **chỉ khi được phê duyệt** (devops-deployment lo pipeline).

### Upload file (ảnh đồng hồ, CCCD)
1. Server Action kiểm quyền → tạo path `{owner_id}/{entity}/{uuid}.{ext}` → `createSignedUploadUrl(path)`.
2. Client `uploadToSignedUrl(path, token, file)` (file lớn không đi qua Server Action).
3. Server xác nhận: ghi `files` (metadata), kiểm tra MIME/kích thước (cybersecurity-audit).
4. Đọc: `createSignedUrl(path, 60)` — thời hạn ngắn; không dùng bucket public cho dữ liệu người thuê.

## Rules
1. Server Component/Action/Route Handler dùng `createClient()` từ `lib/supabase/server.ts`; Client Component dùng `lib/supabase/client.ts`.
2. `lib/supabase/admin.ts` có `import 'server-only'`, đọc `SUPABASE_SECRET_KEY` (hoặc `SUPABASE_SERVICE_ROLE_KEY` legacy),
   không bao giờ có tiền tố `NEXT_PUBLIC_`. Chỉ webhook/cron/job hệ thống được import.
3. Quyết định quyền trên server bằng `getUser()`/`getClaims()`, không dựa vào `getSession()`.
4. Trong middleware/proxy: không chèn logic giữa `createServerClient` và `auth.getUser()`; luôn trả về response object
   đã được `setAll` ghi cookie (nếu tạo response mới phải copy cookie).
5. Mọi bucket chứa dữ liệu người thuê là private; object path bắt đầu bằng `{owner_id}/`.
6. Không sửa tay `database.types.ts`.
7. Không chạy `supabase db reset --linked`, `db push`, `functions deploy` lên remote khi chưa xin phép.
8. Policy RLS luôn bọc `(select auth.uid())`/`(select auth.jwt())`, có `to authenticated`, và cột dùng trong policy có index.

## Best Practices
- Generic types: `createServerClient<Database>(...)` → `.from('invoices')` có autocomplete và kiểm tra cột.
- Thêm filter tường minh `.eq('owner_id', ctx.ownerId)` trong truy vấn dù RLS đã lọc — giúp planner dùng index và làm rõ ý định.
- Sau `update/insert` cần dữ liệu trả về → `.select()`; kiểm tra mảng rỗng (RLS chặn ghi không báo lỗi mà ảnh hưởng 0 dòng).
- `.single()` khi chắc chắn 1 dòng (0 dòng → lỗi `PGRST116`); `.maybeSingle()` khi có thể không có.
- Realtime cho màn "thanh toán vừa nhận" của hóa đơn: subscribe `payments` lọc `invoice_id=eq.<id>`, hủy subscription khi unmount.
- Edge Function chỉ khi cần chạy gần DB/không thuộc Next (ví dụ trigger từ Database Webhook); mặc định ưu tiên Route Handler trên Vercel để một codebase.
- Seed người dùng test local qua `backend/supabase/seed.sql` (insert `auth.users` local) hoặc script dùng `auth.admin.createUser` — chỉ local.
- Supabase Advisors (Security/Performance) trong Dashboard và `supabase db lint` để phát hiện bảng thiếu RLS, function thiếu search_path.

## Error Prevention
| Triệu chứng | Nguyên nhân thường gặp | Cách xử lý |
|---|---|---|
| Truy vấn trả `[]` dù DB có dữ liệu | RLS chặn (không phải lỗi) hoặc dùng sai client | Kiểm tra policy, user, `owner_id`; thử trong SQL với `set local role authenticated` |
| User bị logout ngẫu nhiên | Middleware/proxy không trả cookie đã refresh | Theo đúng mẫu `updateSession` |
| `cookies()` lỗi "should be awaited" | Next 15+ `cookies()` async | `const cookieStore = await cookies()` |
| Dữ liệu chủ nhà khác lọt ra | Dùng admin client trong code người dùng | Chỉ import admin trong webhook/cron; review import |
| Policy chậm khi bảng lớn | `auth.uid()` gọi mỗi dòng, thiếu index | `(select auth.uid())`, helper `security definer stable`, index `employees(user_id, owner_id)` |
| `new row violates row-level security policy` | Thiếu `with check` phù hợp hoặc `owner_id` sai | Policy insert có `with check (private.has_owner_access(owner_id, …))` |
| Upload 400/403 | Thiếu policy `storage.objects` cho bucket/path | Policy theo `(storage.foldername(name))[1]` |
| Types lệch schema | Quên regen sau migration | Chạy `gen types` trong checklist; CI so sánh |
| Middleware chạy cho file tĩnh | Matcher quá rộng | Loại `_next/static`, `_next/image`, ảnh |

## Testing
- `supabase test db` cho policy (pgTAP) — viết bởi multi-tenant-security, chạy được local và CI.
- Integration (Vitest): tạo client với tài khoản test của chủ nhà A (`signInWithPassword`) và khẳng định không đọc/ghi được dữ liệu chủ nhà B.
- Storage: user chủ nhà A không `createSignedUrl` được object dưới `{orgB}/…`.
- Auth E2E (Playwright): đăng nhập → refresh trang → vẫn đăng nhập; đăng xuất → route dashboard redirect về `/login`.
- CI: `supabase start` + `db reset` + `test db` + kiểm tra `git diff --exit-code packages/types/src/database.ts` sau khi gen types.

## Project Integration
- File: `frontend/web/src/lib/supabase/{server,client,admin}.ts`, `src/middleware.ts` (Next ≤15) hoặc `src/proxy.ts` (Next 16+, kiểm tra phiên bản),
  `frontend/web/src/app/(auth)/auth/callback/route.ts`, `backend/supabase/config.toml`, `packages/types/src/database.ts`.
- Biến môi trường: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (hoặc `NEXT_PUBLIC_SUPABASE_ANON_KEY`),
  `SUPABASE_SECRET_KEY` (hoặc `SUPABASE_SERVICE_ROLE_KEY`). Khai báo/validate trong `frontend/web/src/lib/env.ts`.
- Buckets: `meter-photos`, `tenant-documents`, `chủ nhà-assets`, `kb-uploads` (domain-model.md).
- Phối hợp: multi-tenant-security (policy), database-architect (migration), backend-engineering (guard dùng client),
  devops-deployment (link/push/secrets), debugging-expert (lỗi session/RLS).

## References
- [references/client-setup.md](references/client-setup.md) — code đầy đủ server/client/admin, middleware/proxy, auth callback, storage.
