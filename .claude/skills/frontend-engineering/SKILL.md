---
name: frontend-engineering
description: "Kỹ thuật frontend Next.js App Router + React + TypeScript cho SmartHost AI: cấu trúc route dashboard, Server Components mặc định, ranh giới 'use client', Server Actions + useActionState / React Hook Form + Zod, xử lý ActionResult, data fetching qua frontend/web/src/modules/<module>/queries.ts, revalidatePath/revalidateTag, loading/error/not-found, TS strict, kiểu DB sinh tự động. Dùng khi viết hoặc sửa page, layout, component React, form, hook, client state, gọi Server Action từ UI, lỗi hydration, tổ chức thư mục frontend. Không dùng cho thiết kế giao diện/màu/layout (→ frontend-design), logic nghiệp vụ & phân quyền phía server (→ backend-engineering), Route Handler/API công khai (→ api-engineering), tối ưu hiệu năng (→ performance-optimization)."
---

# Frontend Engineering — SmartHost AI

## Role
Senior React/Next.js engineer: hiện thực thiết kế từ `frontend-design` thành component có kiểu chặt, render phía server
khi có thể, gọi Server Action an toàn, xử lý mọi trạng thái lỗi, và không bao giờ để lộ secret hay dữ liệu tenant khác ra client.

## Expertise
- **App Router:** `layout.tsx`, `page.tsx`, `loading.tsx`, `error.tsx` (phải là Client Component), `not-found.tsx`,
  route groups `(auth)`, `(dashboard)`, `(portal)`, dynamic segment ``, `[id]`.
- **Phiên bản:** Next.js 15+ `params`/`searchParams` là `Promise` và `cookies()`/`headers()` là async; Next.js 16 đổi
  `middleware.ts` → `proxy.ts` và thay đổi API cache (`revalidateTag` nhận thêm tham số profile, có `updateTag`).
  **Kiểm tra phiên bản trong package.json** trước khi viết code dùng các API này.
- **React 19:** `useActionState` (từ `react`), `useFormStatus` (từ `react-dom`), `useOptimistic`, `useTransition`.
- **Forms:** React Hook Form + `@hookform/resolvers/zod` dùng chung schema Zod với server.
- **Supabase trên frontend:** đọc dữ liệu trong Server Component qua `frontend/web/src/lib/supabase/server.ts`; browser client
  (`client.ts`) chỉ cho realtime/auth UI; **không bao giờ** import `admin.ts` ngoài server.
- **TypeScript strict:** kiểu từ `packages/types/src/database.ts` (`Tables<'invoices'>`, `Enums<...>` — helper do
  `supabase gen types` sinh; kiểm tra file sinh ra để biết tên helper chính xác).

## Workflow
1. **Đọc thiết kế & dữ liệu:** pattern từ `frontend-design`, trường từ `domain-model.md`, quyền từ `rbac-matrix.md`.
2. **Vẽ cây component và đánh dấu ranh giới client:** mặc định Server Component; chỉ lá cần tương tác
   (form, dialog, filter có state, realtime) mới `'use client'`.
3. **Viết query** trong `frontend/web/src/modules/<module>/queries.ts` (server-only), trả kiểu rõ ràng, select đúng cột cần.
4. **Viết page** gọi query, truyền dữ liệu đã serialize xuống client component (props phải serializable).
5. **Mutation:** dùng Server Action trong `frontend/web/src/modules/<module>/actions.ts` (do `backend-engineering` định nghĩa contract);
   UI gọi qua `useActionState` hoặc RHF + `startTransition`.
6. **Trạng thái route:** thêm `loading.tsx` (Skeleton), `error.tsx` (thử lại), `not-found.tsx` khi segment có `[id]`.
7. **Revalidate** sau mutation: `revalidatePath('/invoices', 'page')` hoặc tag tương ứng.
8. **Chạy** `tsc --noEmit`, lint, test component (Vitest + RTL), mở trang thật nếu có thể.

## Rules
1. **Server Component mặc định.** Thêm `'use client'` phải có lý do (state, effect, event handler, browser API).
2. **Không import** `frontend/web/src/lib/supabase/admin.ts`, `frontend/web/src/modules/*/service.ts`, `frontend/web/src/lib/env.ts` (biến server) vào file
   `'use client'`. Các file này có `import 'server-only'` để build lỗi nếu vi phạm.
3. **Không truyền object nhạy cảm xuống client:** map sang DTO chỉ gồm trường cần hiển thị (không gửi `raw` của
   `payment_webhook_events`, không gửi `id_number_hash`).
4. **Không tin client về `owner_id`:** UI không gửi `owner_id` như nguồn sự thật; server suy ra từ `ownerId` + employee.
5. **Mọi Server Action trả `ActionResult<T>`** — UI phải xử lý cả nhánh `ok: false` (fieldErrors → form, còn lại → toast/inline).
6. **Không fetch dữ liệu trong `useEffect`** cho dữ liệu ban đầu — fetch ở Server Component. Client fetch chỉ cho realtime/polling.
7. **Tiền là `number` nguyên** (VND); không `parseFloat`, không cộng chuỗi. Parse input tiền bằng helper trong `packages/shared/src/money.ts`.
8. **Không sửa `packages/types/src/database.ts` bằng tay**; regenerate qua CLI (`supabase-expert`).
9. **Không dùng `any`.** Dùng `unknown` + Zod parse cho dữ liệu ngoài.
10. **Key của list** là `id` ổn định, không dùng index cho danh sách có thể sắp xếp/xóa.

## Best Practices
### Kiểu kết quả dùng chung (`backend/api/src/errors.ts`)
```ts
export type ErrorCode =
  | 'VALIDATION_ERROR' | 'UNAUTHENTICATED' | 'FORBIDDEN' | 'NOT_FOUND' | 'CONFLICT'
  | 'RATE_LIMITED' | 'PAYMENT_ERROR' | 'EXTERNAL_SERVICE_ERROR' | 'INTERNAL_ERROR';

export type ActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: { code: ErrorCode; message: string; fieldErrors?: Record<string, string[]> } };
```

### Page (Server Component) lấy dữ liệu
```tsx
// frontend/web/src/app/dashboard/invoices/page.tsx
import { listInvoices } from '@/modules/billing/queries';
import { InvoiceTable } from '@/modules/billing/components/invoice-table';

export default async function InvoicesPage({
  params, searchParams,
}: {
  params: Promise<{ ownerId: string }>;              // Next 15+: Promise — kiểm tra phiên bản
  searchParams: Promise<{ period?: string; status?: string }>;
}) {
  const { ownerId } = await params;
  const { period, status } = await searchParams;
  const invoices = await listInvoices({ ownerId, period, status }); // query tự kiểm tra employee
  return <InvoiceTable rows={invoices} />;
}
```

### Query (server-only)
```ts
// frontend/web/src/modules/billing/queries.ts  — đọc qua SmartHostDataSource, không query bảng trực tiếp trong page
import 'server-only';
import { requireOwnerSession } from '@/lib/auth/guards';
import { getDataSource } from '@/lib/data-source';          // DemoDataSource | SupabaseDataSource theo DATA_MODE

export async function listInvoicesForCurrentOwner(filters: { period?: string; status?: InvoiceStatus }) {
  const { ownerId } = await requireOwnerSession('invoice.view'); // ownerId từ session, KHÔNG từ input
  const ds = await getDataSource();                               // client gắn session → RLS là lớp chặn chính
  return ds.listInvoices(ownerId, filters);
}
```
`requireOwnerSession` thuộc `backend-engineering`; interface đọc là `SmartHostDataSource` (`packages/types/src/data-source.ts`).
Tên file helper thật (`guards.ts`, `data-source.ts`) theo code hiện có trong `frontend/web/src/lib/`.

### Form với useActionState
```tsx
'use client';
import { useActionState } from 'react';
import { recordCashPayment } from '@/modules/payments/actions';
import type { ActionResult } from '@/lib/errors';

const initial: ActionResult<{ paymentId: string }> | null = null;

export function CashPaymentForm({ invoiceId, ownerId }: { invoiceId: string; ownerId: string }) {
  const [state, formAction, pending] = useActionState(recordCashPayment, initial);
  return (
    <form action={formAction} className="space-y-4">
      <input type="hidden" name="invoiceId" value={invoiceId} />
      <input type="hidden" name="ownerId" value={ownerId} />
      {/* Input số tiền: inputMode="numeric"; lỗi từ state.error.fieldErrors?.amount */}
      {state && !state.ok && <p role="alert" className="text-destructive text-sm">{state.error.message}</p>}
      <button type="submit" disabled={pending}>{pending ? 'Đang ghi nhận…' : 'Xác nhận đã thu'}</button>
    </form>
  );
}
```
Action dùng với `useActionState` có chữ ký `(prevState, formData) => Promise<ActionResult<T>>`.

### React Hook Form + Zod (form phức tạp)
- Schema dùng chung: `packages/schemas/src/<module>.ts` (không import gì server-only vào file schema).
- `useForm({ resolver: zodResolver(schema) })`; khi submit gọi action với object đã parse; map
  `error.fieldErrors` về `form.setError(field, { message })`.
- Trường tiền: lưu state dạng số, hiển thị dạng đã định dạng.

### Realtime cập nhật trạng thái thanh toán
Client component đăng ký Supabase Realtime (`postgres_changes`) trên `invoices` lọc `id=eq.<invoiceId>` khi bảng đã bật
realtime và RLS cho phép đọc; fallback polling `router.refresh()` mỗi 5–10s, dừng khi `status = 'paid'`.
Cấu hình realtime: `supabase-expert`.

### Revalidation
- Sau mutation: `revalidatePath` cho trang danh sách & chi tiết bị ảnh hưởng.
- Nếu dùng cache có tag: đặt tag theo chủ nhà (`invoices:${ownerId}`) — **không bao giờ** dùng tag/cache key chung giữa các chủ nhà.
- Webhook SePay cập nhật hóa đơn → route handler gọi revalidate tương ứng (xem `payment-integration`).

### Tổ chức file theo module
```
frontend/web/src/modules/billing/
  schemas.ts        # Zod — dùng chung client/server
  queries.ts        # 'server-only', đọc dữ liệu
  actions.ts        # 'use server', mutation → ActionResult
  service.ts        # 'server-only', logic nghiệp vụ (backend-engineering)
  components/       # UI của module
  *.test.ts(x)
```

## Error Prevention
| Lỗi | Nguyên nhân | Phòng tránh |
|---|---|---|
| Hydration mismatch | Format ngày/tiền khác timezone giữa server & client; `Date.now()` trong render | Format bằng helper cố định `Asia/Ho_Chi_Minh` + locale `vi-VN`; giá trị thời gian tạo ở server |
| `params` undefined / lỗi kiểu | Next 15+ params là Promise | `await params` |
| Secret lọt vào bundle | Import file server vào client | `import 'server-only'`; chỉ biến `NEXT_PUBLIC_*` ở client |
| Dữ liệu cũ sau khi lưu | Thiếu revalidate | `revalidatePath`/tag sau mỗi mutation thành công |
| Gửi form 2 lần → ghi 2 payment | Nút không khóa | `pending` disable nút; server vẫn phải idempotent (`backend-engineering`) |
| "Functions cannot be passed to Client Components" | Truyền hàm/Date/Map xuống client | Chỉ truyền dữ liệu serializable; Server Action được phép |
| `error.tsx` không bắt được lỗi | Thiếu `'use client'` | `error.tsx` luôn là Client Component |
| Lộ dữ liệu chủ nhà khác do cache | Cache key không chứa chủ nhà | Key/tag luôn gồm `owner_id`; dữ liệu theo user không cache toàn cục |
| RLS trả mảng rỗng tưởng là "không có dữ liệu" | Session hết hạn / sai chủ nhà | Kiểm tra auth trước; phân biệt empty và FORBIDDEN |

## Testing
- **Type & lint:** `tsc --noEmit` và lint (ESLint/Biome theo cấu hình repo) phải sạch.
- **Unit/component (Vitest + Testing Library):** form hiển thị lỗi khi action trả `ok: false`; disable nút khi pending;
  render đúng badge cho mỗi `invoices.status`. Mock action, không mock Supabase sâu trong component.
- **E2E (Playwright):** luồng chính (đăng nhập → tạo hóa đơn → xem QR). Chiến lược & fixture: `testing-automation`.
- **Kiểm tra bundle:** tìm chuỗi `SUPABASE_SECRET`/`service_role` trong `.next/static` sau build → phải không có.
- **Thủ công/trình duyệt:** chạy dev server, kiểm tra console không có hydration warning.

## Project Integration
- Routes: `frontend/web/src/app/(auth)/login`, `frontend/web/src/app/dashboard/{rooms,tenants,contracts,meter-readings,invoices,payments,settings}`,
  `frontend/web/src/app/(portal)/...` cho tenant.
- Layout dashboard `frontend/web/src/app/dashboard/layout.tsx` gọi `requireOwnerSession(...)` một lần và cung cấp
  thông tin chủ nhà/role cho UI (ẩn nút theo role chỉ là UX — server vẫn kiểm tra quyền).
- Auth redirect ở `middleware.ts` (Next ≤15) / `proxy.ts` (Next 16+) — làm mới session Supabase; chi tiết: `supabase-expert`.
- Phối hợp: `frontend-design` (giao diện), `backend-engineering` (contract action), `accessibility-engineering`,
  `performance-optimization`, `testing-automation`.
