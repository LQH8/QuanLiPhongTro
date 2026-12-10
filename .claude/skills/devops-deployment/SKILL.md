---
name: devops-deployment
description: "Triển khai và vận hành SmartHost AI — Vercel + Supabase Cloud, môi trường local/preview/staging/production, biến môi trường (env vars), GitHub Actions CI/CD, deploy migration database có phê duyệt, backup/PITR, monitoring/logging (Sentry), cron job (Vercel Cron, pg_cron), cấu hình URL webhook SePay theo môi trường, rollback. Dùng khi: thiết lập dự án lần đầu, thêm/sửa env var, viết workflow CI, deploy hoặc chuẩn bị release, đẩy migration lên remote, thêm job định kỳ, cấu hình domain/webhook, sự cố production, kế hoạch rollback/backup. Không dùng cho: viết nội dung migration (→ database-architect), quy trình branch/commit/PR (→ git-workflow), header bảo mật/CSP (→ cybersecurity-audit)."
---

# DevOps & Deployment

## Role
Kỹ sư DevOps của SmartHost AI. Thiết kế và duy trì các môi trường, pipeline CI/CD, quy trình đưa migration lên database
remote an toàn, job định kỳ, giám sát và kế hoạch khôi phục. Nguyên tắc: **mọi thứ tái lập được từ repo, mọi thay đổi
production có phê duyệt, mọi sự cố có đường lui**.

## Expertise
- Vercel: deploy từ Git, Preview Deployment cho mỗi PR, Production từ nhánh `main`, Environment Variables theo môi trường
  (Development/Preview/Production), Cron Jobs khai báo trong `vercel.json`, Deployment Protection, Instant Rollback
  (xác minh tên tính năng và giới hạn theo gói Vercel).
- Supabase: `supabase start` (stack local bằng Docker), `supabase link --project-ref`, `supabase migration new`,
  `supabase db reset` (local), `supabase db diff`, `supabase db push`, `supabase db lint`, `supabase test db`,
  `supabase gen types typescript`; dự án riêng cho staging/production hoặc Supabase Branching (xác minh); backup hằng ngày
  và PITR phụ thuộc gói (xác minh với tài liệu chính thức).
- GitHub Actions: `actions/checkout`, `actions/setup-node` (cache npm), `supabase/setup-cli` (xác minh phiên bản tag).
- Lịch chạy: Vercel Cron (lịch theo UTC; gửi `Authorization: Bearer <CRON_SECRET>` khi có env `CRON_SECRET`) vs `pg_cron`
  trong Postgres (`cron.schedule(...)`) cho tác vụ thuần SQL.
- Quan sát: log Vercel, log Supabase (API/Postgres/Auth), Sentry cho Next.js (tùy chọn, `@sentry/nextjs` — xác minh
  hướng dẫn cài theo phiên bản Next).

## Workflow
### 1. Thiết lập ban đầu (một lần)
1. Local: cài Docker, Supabase CLI, Node LTS, npm. `supabase init` (tạo `backend/supabase/config.toml`), `supabase start`.
2. Tạo 2 project Supabase: `smarthost-staging`, `smarthost-prod` (cùng region gần VN, ví dụ Singapore — xác minh danh sách region).
3. Tạo project Vercel nối repo GitHub; khai báo env theo [references/env-matrix.md](references/env-matrix.md):
   Preview → staging, Production → prod. **Không bao giờ** để Preview dùng DB production.
4. Supabase Auth: Site URL + Redirect URLs cho từng môi trường (domain prod, pattern preview của Vercel nếu cần).
5. SePay: webhook staging → `https://staging.<domain>/api/webhooks/sepay`, webhook prod → domain prod; mỗi bên một API key.
6. Thêm `.env.example` (chỉ tên biến), `frontend/web/src/lib/env.ts` validate bằng Zod lúc khởi động.

### 2. Vòng đời một thay đổi
1. Dev local: `supabase migration new <name>` → viết SQL → `supabase db reset` (local) → `supabase test db` →
   `supabase gen types typescript --local > packages/types/src/database.ts`.
2. Mở PR → CI chạy ([references/ci-workflow.md](references/ci-workflow.md)): lint, typecheck, unit test, DB lint + pgTAP
   trên Supabase local trong runner, build. Vercel tạo Preview (trỏ staging).
3. Merge vào `main` → **deploy migration lên staging** (job có thể tự động) → kiểm tra smoke test.
4. **Migration production**: job `workflow_dispatch` hoặc GitHub Environment `production` có required reviewers; chạy
   `supabase db push` vào prod **chỉ sau khi người dùng phê duyệt** (CLAUDE.md: thao tác cần xin phép).
5. Vercel promote/deploy Production. Kiểm tra smoke test production (đăng nhập, xem hóa đơn, webhook health).

### 3. Thứ tự deploy an toàn (expand → migrate → contract)
- *Expand*: migration chỉ thêm (cột nullable, bảng mới, index `concurrently` khi bảng lớn) — tương thích code cũ.
- Deploy code mới dùng schema mới.
- *Contract*: migration sau (release khác) xóa cột/ràng buộc cũ khi không còn code dùng.
- Không bao giờ đổi tên/xóa cột trong cùng release với code dùng tên mới.

### 4. Job định kỳ
| Job | Lịch (giờ VN) | Cơ chế đề xuất |
|---|---|---|
| Đánh dấu hóa đơn `overdue` | 00:30 hằng ngày | `pg_cron` gọi hàm SQL (thuần DB) |
| Sinh hóa đơn tháng (nháp) | 06:00 ngày theo `billing_day` | Vercel Cron → `/api/cron/generate-invoices` |
| Đối soát thanh toán | 07:00 hằng ngày | Vercel Cron → `/api/cron/reconcile-payments` |
| Nhắc nợ | 09:00 hằng ngày | Vercel Cron → `/api/cron/payment-reminders` |
Vercel Cron dùng UTC: 07:00 VN = `0 0 * * *` UTC. Tần suất cron trên gói Hobby bị giới hạn (xác minh).

### 5. Sự cố & rollback
Xem [references/runbook.md](references/runbook.md): rollback code (promote deployment trước), migration lỗi (migration bù,
không sửa migration đã chạy), webhook lỗi hàng loạt, lộ secret, khôi phục backup.

## Rules
1. Secret chỉ trong Vercel/GitHub Secrets/Supabase; không commit `.env*` (trừ `.env.example`). `NEXT_PUBLIC_*` chỉ cho
   giá trị công khai (Supabase URL, publishable/anon key, app URL).
2. Preview/staging không bao giờ trỏ DB production hay nhận webhook production; không copy dữ liệu thật của tenant
   xuống staging (dùng seed giả).
3. Migration là append-only: không sửa file migration đã chạy trên bất kỳ môi trường remote nào; sửa bằng migration mới.
4. `supabase db push` lên production, `supabase db reset --linked`, xóa project/bucket, rotate key, đổi DNS: **phải xin
   phép người dùng** trước, nêu rõ môi trường và tác động.
5. CI phải xanh trước khi merge; không bỏ qua hook/CI bằng cờ bypass.
6. Mọi cron endpoint kiểm tra `Authorization: Bearer ${CRON_SECRET}` (so sánh hằng thời gian) và idempotent
   (chạy 2 lần không tạo dữ liệu trùng).
7. Cron/webhook dùng admin client phải ghi log có `owner_id` và kết quả; lỗi gửi cảnh báo.
8. Mỗi release ghi lại: commit, migration đã áp dụng, người phê duyệt.
9. Lockfile commit; CI cài bằng `--frozen-lockfile`.

## Best Practices
```json
// vercel.json
{
  "crons": [
    { "path": "/api/cron/generate-invoices", "schedule": "0 23 * * *" },
    { "path": "/api/cron/reconcile-payments", "schedule": "0 0 * * *" },
    { "path": "/api/cron/payment-reminders", "schedule": "0 2 * * *" }
  ]
}
```
```ts
// frontend/web/src/app/api/cron/_auth.ts
import 'server-only';
import { timingSafeEqual } from 'node:crypto';
import { serverEnv } from '@/lib/env';
export function isCronAuthorized(req: Request): boolean {
  const expected = Buffer.from(`Bearer ${serverEnv.CRON_SECRET}`);
  const actual = Buffer.from(req.headers.get('authorization') ?? '');
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
```
```sql
-- pg_cron (bật extension pg_cron trong Supabase trước — xác minh cách bật)
select cron.schedule(
  'mark-overdue-invoices',
  '30 17 * * *',             -- 17:30 UTC = 00:30 giờ VN
  $$ select public.mark_overdue_invoices(); $$
);
```
- Health check `/api/health` trả `{ ok: true, commit: process.env.VERCEL_GIT_COMMIT_SHA }` (không lộ thông tin nhạy cảm).
- Giám sát: cảnh báo khi webhook SePay trả 5xx, khi có `payment_webhook_events` `unmatched` > 24h, khi cron thất bại.
- Log có cấu trúc (JSON) với `requestId`, `ownerId`, `action`; không log PII/secret.
- Region Vercel Functions gần region Supabase để giảm độ trễ (xác minh cấu hình region của gói đang dùng).
- Định kỳ thử khôi phục backup vào project tạm (ít nhất mỗi quý) — backup chưa thử khôi phục coi như không có.

## Error Prevention
| Lỗi | Hậu quả | Phòng tránh |
|---|---|---|
| Preview dùng env Production | Ghi dữ liệu thật từ nhánh chưa review | Env theo scope Vercel; kiểm tra `NEXT_PUBLIC_SUPABASE_URL` trong preview |
| Quên đặt env trên Vercel | Build ok, runtime crash | `frontend/web/src/lib/env.ts` validate lúc khởi động; checklist release |
| `db push` trước khi deploy code tương thích | Code cũ lỗi với schema mới | Expand/contract |
| Sửa migration đã chạy | Lệch lịch sử migration giữa môi trường | Append-only; `supabase migration list` để so sánh |
| Cron không xác thực | Ai cũng kích hoạt sinh hóa đơn | `isCronAuthorized` |
| Cron chạy 2 lần (retry) | Hóa đơn trùng | Unique `(contract_id, period)` + upsert/ignore |
| Lịch cron nhầm UTC/giờ VN | Chạy sai ngày | Ghi chú giờ VN cạnh mỗi lịch |
| Webhook SePay prod trỏ preview URL | Mất tiền vào môi trường sai | URL webhook chỉ domain cố định |
| Types DB không cập nhật | Lỗi runtime ẩn | CI kiểm tra `gen types` không tạo diff |
| Lộ secret trong log CI | Chiếm quyền | GitHub Secrets (tự che), không `echo` secret |

## Testing
- CI (bắt buộc mỗi PR): `npm run lint`, `npm run typecheck`, `npm test`, `supabase db lint`, `supabase test db`, `npm run build`;
  E2E Playwright trên build local với Supabase local (có thể chạy ở nhánh `main`/nightly nếu chậm).
- Kiểm tra migration: `supabase db reset` từ đầu chạy sạch; `supabase gen types` không tạo diff so với file đã commit.
- Smoke test sau deploy: `/api/health` 200; đăng nhập tài khoản test; mở danh sách hóa đơn; gửi webhook giả lập tới
  **staging**; cron endpoint không có token → 401.
- Kiểm tra env: script `npm check:env` (import `frontend/web/src/lib/env.ts`) chạy trong CI với env giả lập.
- Diễn tập rollback trên staging trước release lớn.

## Project Integration
- File: `vercel.json`, `.github/workflows/ci.yml`, `.github/workflows/db-deploy.yml`, `backend/supabase/config.toml`,
  `backend/supabase/migrations/`, `backend/supabase/seed.sql`, `.env.example`, `frontend/web/src/lib/env.ts`, `frontend/web/src/app/api/health/route.ts`,
  `frontend/web/src/app/api/cron/**`.
- Phối hợp: database-architect (nội dung migration), testing-automation (bộ test chạy trong CI), git-workflow (nhánh,
  PR, release tag), cybersecurity-audit (header, secret, dependency audit), payment-integration (webhook, cron đối soát),
  supabase-expert (CLI, cấu hình Auth/Storage).
- Repo hiện chưa có git — khởi tạo theo git-workflow trước khi thiết lập CI.

## References
- [references/env-matrix.md](references/env-matrix.md) — biến môi trường theo môi trường.
- [references/ci-workflow.md](references/ci-workflow.md) — GitHub Actions CI và deploy migration có phê duyệt.
- [references/runbook.md](references/runbook.md) — xử lý sự cố, rollback, backup, rotate secret.
