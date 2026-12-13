# Homi (trước đây: SmartHost AI) — Project Guide for Claude

**Homi** (tên cũ SmartHost AI; package nội bộ vẫn `@smarthost/*`) là nền tảng SaaS quản lý nhà trọ: Website (Next.js) + Mobile App (Expo)
dùng chung backend Supabase. Chủ nhà quản lý khu trọ, tòa nhà, tầng, phòng, người thuê, hợp đồng, điện nước, dịch vụ,
hóa đơn, thanh toán VietQR + SePay, sửa chữa, nhân viên, báo cáo, gói dịch vụ, AI Assistant, OCR.

Quy tắc phối hợp nhiều AI: [AGENTS.md](AGENTS.md). Tài liệu: `docs/`. Claude Code = Lead Developer (backend, DB, auth, payment, API).

> Next.js 16 và Expo SDK 58 có breaking changes. Trước khi dùng API: đọc `frontend/web/AGENTS.md` (docs trong
> `node_modules/next/dist/docs/`) và `frontend/mobile/AGENTS.md`. Kiểm tra phiên bản thật trong `package-lock.json`.

## Stack
- Web: Next.js 16.5 (App Router, `cacheComponents`, `proxy.ts` thay `middleware.ts`), React 19.3, TypeScript 6 strict,
  Tailwind CSS 4, component kiểu shadcn trên `radix-ui`, Lucide, React Hook Form + Zod 4, Recharts, Sonner.
- Mobile: Expo SDK 58, React Native 0.88, Expo Router (routes ở `frontend/mobile/src/app`), TanStack Query.
- Backend: Supabase (Postgres, Auth, Storage, RLS, Database Functions). Webhook SePay chạy trên Next.js Route Handler.
- Test: Vitest 5, Playwright, PGlite (`npm run db:validate`), pgTAP (`backend/supabase/tests`).
- Package manager: **npm workspaces** (không pnpm). Docker/Supabase CLI chưa cài — dùng `npx supabase`.

## Cấu trúc
```
frontend/web/src/{app,components,modules,lib,hooks}   frontend/mobile/src/{app,components,modules,services,hooks}
packages/config     tsconfig.base.json, design-tokens.ts, motion-tokens.ts
packages/types      Row types 29 bảng, enums, view models, SmartHostDataSource, ActionResult  ← HỢP ĐỒNG
packages/schemas    Zod input schemas                packages/shared  money, dates, status, permissions, vietqr, billing
backend/api         (@smarthost/api-client) DemoDataSource, SupabaseDataSource, mutations, server/ (SePay)
backend/supabase/{migrations,tests,functions,seed.sql}    scripts/validate-migrations.mjs    docs/
```
Chia 3 khối: `frontend/` (web, mobile) · `backend/` (api, supabase) · `packages/` (dùng chung). Tên package `@smarthost/*`
không đổi. Supabase CLI chạy với `--workdir backend` (vd. `npm run supabase -- migration new <name>`).
Package dùng chung xuất TS source (`exports → ./src/index.ts`) — không có bước build.

## Quy ước bắt buộc
1. **Thuật ngữ & cách ly:** `owner_id` (= `profiles.id` của OWNER) là khóa cách ly trên mọi bảng nghiệp vụ.
   `tenants` = **người thuê phòng**. Không có bảng `organizations`.
2. **Vai trò:** `SUPER_ADMIN`, `OWNER`, `MANAGER`, `STAFF`, `TENANT` (`user_roles`). MANAGER/STAFF thuộc OWNER qua `employees`,
   phạm vi qua `employee_assignments`. TENANT qua `tenants.user_id` + `contract_tenants`.
   Capability (chỉ để gating UI): `packages/shared/src/permissions.ts`; thực thi thật ở server + RLS.
3. **Schema:** `packages/types/src/database.ts` là hợp đồng; migration phải khớp; đổi schema = migration + types + `docs/DATABASE_DESIGN.md` cùng PR.
4. **Tiền:** VND số nguyên, cột `bigint`, hậu tố `_amount`; hiển thị `formatVND()`. Công thức hóa đơn **chỉ** ở `packages/shared/src/billing.ts`.
5. **Thời gian:** `timestamptz` (UTC); hiển thị `Asia/Ho_Chi_Minh`; kỳ `period` = `YYYY-MM-01` (`periodOf()`).
6. **Tài chính:** không DELETE (`void`/`reversed`); `paid_amount` chỉ đổi qua `apply_payment()`/`reverse_payment()`;
   webhook idempotent theo `unique (provider, provider_event_id)` trên `payment_webhook_events`.
7. **Đọc dữ liệu:** qua `SmartHostDataSource` (`createDataSource`). **Ghi:** `mutations.*` của `@smarthost/api-client`
   (web gọi qua Server Actions). `ownerId` luôn lấy từ session phía server.
8. **DATA_MODE:** `supabase` mặc định; `demo` chỉ đọc, bắt buộc banner "Dữ liệu mẫu", ghi trả `DEMO_READ_ONLY`, cấm ở production.
9. **Validation:** Zod schema trong `packages/schemas`; server luôn validate lại.
10. **Lỗi:** `ActionResult<T>` và `ERROR_CODES` trong `packages/types/src/result.ts`; map lỗi Postgres bằng `fromPostgrestError()`.
    DB function báo lỗi nghiệp vụ: `raise exception 'CODE' using errcode = 'P0001'`.
11. **Supabase client:** session-bound (RLS áp dụng) cho hầu hết việc; secret/admin client chỉ ở server (`import 'server-only'`)
    cho webhook, cron, tác vụ hệ thống — tự lọc `owner_id`, ghi audit log. Server xác thực bằng `auth.getUser()`/`getClaims()`.
12. **Ngôn ngữ:** identifier, commit, tên file tiếng Anh; nội dung UI tiếng Việt.
13. **Secrets:** chỉ ở env server; `NEXT_PUBLIC_*`/`EXPO_PUBLIC_*` coi như công khai. Biến: `NEXT_PUBLIC_SUPABASE_URL`,
    `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `NEXT_PUBLIC_DATA_MODE`, `SUPABASE_SECRET_KEY`, `SEPAY_WEBHOOK_API_KEY`, `CRON_SECRET`,
    `ID_NUMBER_HMAC_KEY`, `AI_PROVIDER` (gemini|anthropic), `GEMINI_API_KEY`, `ANTHROPIC_API_KEY`, `AI_MODEL_DEFAULT`, `OCR_ENGINE`; mobile: `EXPO_PUBLIC_SUPABASE_URL`,
    `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `EXPO_PUBLIC_DATA_MODE`.
14. **CCCD:** chỉ lưu `id_number_hash` (HMAC-SHA256, `ID_NUMBER_HMAC_KEY`) + `id_number_last4`; cần `id_consent_at`; ảnh ở bucket private.

## Lệnh (chạy ở root)
`npm run dev:web` · `npm run dev:mobile` · `npm run build:web` · `npm run typecheck` · `npm run lint` · `npm test` ·
`npm run db:validate`. Mobile: `npx expo install <pkg>` trong `frontend/mobile` (nếu npm lỗi workspace, ghi version vào
`frontend/mobile/package.json` rồi `npm install` ở root). Windows: chạy vitest từ PowerShell nếu Git Bash lỗi.

## Thứ tự ưu tiên khi quy tắc mâu thuẫn
Bảo mật & cách ly dữ liệu → Toàn vẹn dữ liệu tài chính → Tính đúng nghiệp vụ → Quy ước dự án → Hiệu năng → Thẩm mỹ/phong cách.

## Cơ chế phối hợp Skill
Trước khi làm một nhiệm vụ: (1) xác định module, (2) chọn skill theo bảng dưới, (3) đọc SKILL.md liên quan
(chỉ đọc `references/` khi cần), (4) triển khai, (5) kiểm thử theo mục *Testing* của từng skill, (6) tự revi ew bằng `code-review`.

| Loại nhiệm vụ | Skill chính | Skill phối hợp |
|---|---|---|
| Trang/UI/dashboard (web, mobile) | frontend-design, frontend-engineering | accessibility-engineering, performance-optimization |
| Server Action / mutation / logic nghiệp vụ | backend-engineering | database-architect, multi-tenant-security, testing-automation |
| Route Handler / webhook / cron | api-engineering | backend-engineering, cybersecurity-audit |
| Bảng mới / migration | database-architect | postgresql-expert, supabase-expert, multi-tenant-security |
| Truy vấn chậm / index | postgresql-expert | performance-optimization |
| Auth, Storage, RLS mechanics, CLI | supabase-expert | multi-tenant-security |
| Hóa đơn & thanh toán | payment-integration | backend-engineering, database-architect, multi-tenant-security, qr-code-engineering, testing-automation |
| Gói dịch vụ, onboarding, giới hạn, xác minh chủ nhà | saas-architecture | backend-engineering, database-architect |
| Tính năng AI / RAG / tool calling | ai-engineering | multi-tenant-security, testing-automation |
| OCR đồng hồ / CCCD | ocr-engineering | ai-engineering, cybersecurity-audit |
| Lỗi / bug | debugging-expert | testing-automation (regression test) |
| Review / trước khi merge | code-review | cybersecurity-audit |
| Deploy / CI / env | devops-deployment | git-workflow |
| Tài liệu / báo cáo đồ án | technical-documentation | — |

Danh sách đầy đủ và cách gọi: `.claude/skills/README.md`.

## Thao tác cần xin phép trước
`npx supabase db push`/migration lên môi trường remote, `supabase db reset --linked`, xóa bucket/bảng/dữ liệu, đổi/rotate key,
`git push --force`, push thẳng `main`, deploy production, đổi URL/API key webhook SePay, đổi DNS/domain,
gửi dữ liệu thật của người thuê tới dịch vụ ngoài (AI/OCR) chưa được cấu hình.
