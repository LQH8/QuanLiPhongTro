# Environment Variables Matrix — SmartHost AI

Tên khóa Supabase: dự án mới dùng **publishable key** (`sb_publishable_...`) và **secret key** (`sb_secret_...`); dự án cũ
dùng `anon` và `service_role` (JWT). Chọn một bộ và đặt tên biến nhất quán (xác minh với tài liệu Supabase "API keys").

| Biến | Phạm vi | Local | Preview | Staging | Production | Ghi chú |
|---|---|---|---|---|---|---|
| `NEXT_PUBLIC_APP_URL` | public | `http://localhost:3000` | URL preview | `https://staging.<domain>` | `https://<domain>` | link trong email, QR phòng |
| `NEXT_PUBLIC_SUPABASE_URL` | public | `http://127.0.0.1:54321` | staging | staging | prod | port local theo `supabase status` |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | public | từ `supabase status` | staging | staging | prod | hoặc `..._ANON_KEY` (legacy) |
| `SUPABASE_SECRET_KEY` | **server-only** | từ `supabase status` | staging | staging | prod | hoặc `SUPABASE_SERVICE_ROLE_KEY`; chỉ `lib/supabase/admin.ts` |
| `SEPAY_WEBHOOK_API_KEY` | **server-only** | giá trị giả | staging key | staging key | prod key | khác nhau mỗi môi trường |
| `CRON_SECRET` | **server-only** | ngẫu nhiên | ngẫu nhiên | ngẫu nhiên | ngẫu nhiên | ≥ 32 ký tự |
| `ANTHROPIC_API_KEY` (hoặc key AI provider khác) | **server-only** | dev key | staging key | staging key | prod key | giới hạn chi tiêu theo key |
| `AI_MODEL` | server | | | | | id model, không hardcode trong code |
| `OCR_PROVIDER` / key OCR | **server-only** | | | | | theo ocr-engineering |
| `SENTRY_DSN` / `NEXT_PUBLIC_SENTRY_DSN` | public DSN | trống | staging | staging | prod | tùy chọn |
| `SENTRY_AUTH_TOKEN` | **CI-only** | — | — | CI | CI | upload sourcemap |
| `SUPABASE_ACCESS_TOKEN` | **CI-only** | — | — | GitHub Secret | GitHub Secret | cho `supabase link/db push` |
| `SUPABASE_DB_PASSWORD` | **CI-only** | — | — | GitHub Secret | GitHub Environment `production` | |
| `SUPABASE_PROJECT_REF` | CI | — | — | staging ref | prod ref | |

## Quy tắc
- Preview dùng chung staging Supabase (hoặc Supabase Branching nếu bật — xác minh chi phí/giới hạn).
- `frontend/web/src/lib/env.ts`:
```ts
import { z } from 'zod';
const serverSchema = z.object({
  SUPABASE_SECRET_KEY: z.string().min(20),
  SEPAY_WEBHOOK_API_KEY: z.string().min(16),
  CRON_SECRET: z.string().min(32),
  AI_MODEL: z.string().optional(),
});
const clientSchema = z.object({
  NEXT_PUBLIC_APP_URL: z.string().url(),
  NEXT_PUBLIC_SUPABASE_URL: z.string().url(),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z.string().min(20),
});
export const clientEnv = clientSchema.parse({
  NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
  NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
});
// serverEnv đặt trong file riêng `frontend/web/src/lib/env.server.ts` có `import 'server-only'`
```
  Biến `NEXT_PUBLIC_*` phải được tham chiếu trực tiếp (`process.env.NEXT_PUBLIC_X`) để Next.js inline lúc build.
- Đổi giá trị env trên Vercel cần redeploy để có hiệu lực.
- `.env.example` liệt kê đủ tên biến, giá trị để trống hoặc giả.
