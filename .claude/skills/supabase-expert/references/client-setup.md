# Supabase Client Setup (Next.js App Router)

Dựa trên mẫu chính thức của `@supabase/ssr`. Đối chiếu tài liệu Supabase cho phiên bản đang cài trước khi dùng.
Tên biến key: dùng `PUBLISHABLE_KEY`/`SECRET_KEY` (key mới) hoặc `ANON_KEY`/`SERVICE_ROLE_KEY` (legacy) — chọn một, nhất quán.

## `frontend/web/src/lib/supabase/server.ts`
```ts
import 'server-only';
import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import type { Database } from '@/types/database.types';

export async function createClient() {
  const cookieStore = await cookies(); // Next 15+: async

  return createServerClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
          } catch {
            // Gọi từ Server Component (không ghi cookie được) — middleware/proxy sẽ refresh session.
          }
        },
      },
    },
  );
}
```

## `frontend/web/src/lib/supabase/client.ts`
```ts
import { createBrowserClient } from '@supabase/ssr';
import type { Database } from '@/types/database.types';

export function createClient() {
  return createBrowserClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
  );
}
```

## `frontend/web/src/lib/supabase/admin.ts`
```ts
import 'server-only';
import { createClient } from '@supabase/supabase-js';
import type { Database } from '@/types/database.types';

/** VƯỢT RLS. Chỉ dùng trong webhook, cron, job hệ thống. Luôn tự lọc owner_id + ghi audit_logs. */
export function createAdminClient() {
  return createClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SECRET_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
}
```

## Refresh session: `frontend/web/src/lib/supabase/middleware.ts`
```ts
import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';

export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        },
      },
    },
  );

  // KHÔNG chèn code giữa createServerClient và getUser()
  const { data: { user } } = await supabase.auth.getUser();

  const path = request.nextUrl.pathname;
  const isPublic = path === '/' || path.startsWith('/login') || path.startsWith('/auth') || path.startsWith('/api/webhooks');
  if (!user && !isPublic) {
    const url = request.nextUrl.clone();
    url.pathname = '/login';
    url.searchParams.set('next', path);
    return NextResponse.redirect(url);
  }

  return response; // trả đúng object này để giữ cookie đã refresh
}
```

## Entry: `src/middleware.ts` (Next ≤ 15) hoặc `src/proxy.ts` (Next 16+ — kiểm tra phiên bản và tên hàm export)
```ts
import type { NextRequest } from 'next/server';
import { updateSession } from '@/lib/supabase/middleware';

export async function middleware(request: NextRequest) {
  return updateSession(request);
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)'],
};
```
Middleware chỉ làm mới session và redirect thô. **Phân quyền thật** vẫn ở guard (`requireOwnerSession`) và RLS.

## Auth callback (PKCE): `frontend/web/src/app/(auth)/auth/callback/route.ts`
```ts
import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get('code');
  const next = searchParams.get('next') ?? '/';
  const safeNext = next.startsWith('/') && !next.startsWith('//') ? next : '/'; // chống open redirect

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(`${origin}${safeNext}`);
  }
  return NextResponse.redirect(`${origin}/login?error=auth_callback`);
}
```

## Storage: upload qua signed upload URL
```ts
// Server Action
'use server';
import { randomUUID } from 'node:crypto';
import { requireOwnerSession } from '@/lib/auth/guards';

const ALLOWED = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' } as const;

export async function createMeterPhotoUpload(ownerId: string, mime: string) {
  const ctx = await requireOwnerSession('dashboard.view');
  const ext = ALLOWED[mime as keyof typeof ALLOWED];
  if (!ext) return { ok: false as const, error: { code: 'VALIDATION_ERROR' as const, message: 'Định dạng ảnh không hỗ trợ.' } };
  const path = `${ctx.ownerId}/meter-readings/${randomUUID()}.${ext}`;
  const { data, error } = await ctx.supabase.storage.from('meter-photos').createSignedUploadUrl(path);
  if (error) return { ok: false as const, error: { code: 'INTERNAL_ERROR' as const, message: 'Không tạo được liên kết tải lên.' } };
  return { ok: true as const, data: { path: data.path, token: data.token } };
}

// Client
// await createClient().storage.from('meter-photos').uploadToSignedUrl(path, token, file, { contentType: file.type });

// Đọc
// const { data } = await ctx.supabase.storage.from('meter-photos').createSignedUrl(path, 60);
```
Giới hạn kích thước & MIME nên đặt thêm ở cấu hình bucket (`file_size_limit`, `allowed_mime_types` trong
`backend/supabase/config.toml` hoặc Dashboard — xác minh với tài liệu chính thức).

## Realtime (Client Component)
```ts
useEffect(() => {
  const supabase = createClient();
  const channel = supabase
    .channel(`invoice-${invoiceId}`)
    .on('postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'payments', filter: `invoice_id=eq.${invoiceId}` },
      () => router.refresh())
    .subscribe();
  return () => { supabase.removeChannel(channel); };
}, [invoiceId, router]);
```
Cần: `alter publication supabase_realtime add table public.payments;` (migration) và policy SELECT phù hợp.

## Edge Function tối thiểu
```ts
// backend/supabase/functions/<name>/index.ts
Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('Method Not Allowed', { status: 405 });
  const body = await req.json();
  return Response.json({ received: true });
});
```
`supabase functions serve <name>` (local) · `supabase functions deploy <name>` (remote — xin phép).
