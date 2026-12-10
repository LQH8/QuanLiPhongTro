# Backend Code Templates

Mẫu tham chiếu — điều chỉnh theo phiên bản thư viện thực tế trong `package.json`.

## `backend/api/src/errors.ts`
```ts
export type ErrorCode =
  | 'VALIDATION_ERROR' | 'UNAUTHENTICATED' | 'FORBIDDEN' | 'NOT_FOUND' | 'CONFLICT'
  | 'RATE_LIMITED' | 'PAYMENT_ERROR' | 'EXTERNAL_SERVICE_ERROR' | 'INTERNAL_ERROR';

export type FieldErrors = Record<string, string[] | undefined>;

export type ActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: { code: ErrorCode; message: string; fieldErrors?: FieldErrors } };

export class AppError extends Error {
  constructor(
    public code: ErrorCode,
    message: string,
    public fieldErrors?: FieldErrors,
    public cause?: unknown,
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export const HTTP_STATUS: Record<ErrorCode, number> = {
  VALIDATION_ERROR: 422, UNAUTHENTICATED: 401, FORBIDDEN: 403, NOT_FOUND: 404, CONFLICT: 409,
  RATE_LIMITED: 429, PAYMENT_ERROR: 402, EXTERNAL_SERVICE_ERROR: 502, INTERNAL_ERROR: 500,
};

/** Map lỗi PostgREST/Postgres sang AppError. Không lộ message gốc. */
export function mapDbError(error: { code?: string; message?: string } | null): AppError {
  switch (error?.code) {
    case '23505': return new AppError('CONFLICT', 'Dữ liệu đã tồn tại.', undefined, error);
    case '23503': return new AppError('VALIDATION_ERROR', 'Dữ liệu liên kết không hợp lệ.', undefined, error);
    case '23514': return new AppError('VALIDATION_ERROR', 'Dữ liệu vi phạm ràng buộc.', undefined, error);
    case '23P01': return new AppError('CONFLICT', 'Bị trùng thời gian với bản ghi khác.', undefined, error);
    case 'PGRST116': return new AppError('NOT_FOUND', 'Không tìm thấy dữ liệu.', undefined, error);
    case '42501': return new AppError('FORBIDDEN', 'Bạn không có quyền thực hiện thao tác này.', undefined, error);
    default: return new AppError('INTERNAL_ERROR', 'Đã có lỗi xảy ra, vui lòng thử lại.', undefined, error);
  }
}

export function toActionResult(err: unknown): ActionResult<never> {
  const e = err instanceof AppError ? err : new AppError('INTERNAL_ERROR', 'Đã có lỗi xảy ra, vui lòng thử lại.', undefined, err);
  if (e.code === 'INTERNAL_ERROR') {
    // log có cấu trúc, không PII
    console.error(JSON.stringify({ level: 'error', code: e.code, cause: String((e.cause as Error)?.message ?? e.cause) }));
  }
  return { ok: false, error: { code: e.code, message: e.message, fieldErrors: e.fieldErrors } };
}
```
> Postgres function có thể `raise exception using errcode = 'P0001', message = 'INVOICE_NOT_PAYABLE'` — map thêm theo message
> mã hóa (không hiển thị message gốc cho người dùng).

## `frontend/web/src/lib/auth/guards.ts` (mẫu — tên file thật theo code web)
```ts
import 'server-only';
import { cache } from 'react';
import type { AppRole } from '@smarthost/types';
import { can, type Capability } from '@smarthost/shared';
import { createClient } from '@/lib/supabase/server';
import { AppError } from '@/lib/errors';

export type SessionContext = {
  supabase: Awaited<ReturnType<typeof createClient>>;
  userId: string;
  roles: AppRole[];
  /** OWNER: chính mình; MANAGER/STAFF: owner_id của chủ thuê mình (employees). Null với TENANT/SUPER_ADMIN. */
  ownerId: string | null;
};

const loadSession = cache(async (): Promise<SessionContext> => {
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser(); // không dùng getSession() trên server
  if (error || !user) throw new AppError('UNAUTHENTICATED', 'Vui lòng đăng nhập.');

  const { data: roleRows } = await supabase.from('user_roles').select('role').eq('user_id', user.id);
  const roles = (roleRows ?? []).map((r) => r.role as AppRole);

  let ownerId: string | null = roles.includes('OWNER') ? user.id : null;
  if (!ownerId && roles.some((r) => r === 'MANAGER' || r === 'STAFF')) {
    const { data: emp } = await supabase
      .from('employees').select('owner_id')
      .eq('user_id', user.id).eq('status', 'active').maybeSingle();
    ownerId = emp?.owner_id ?? null; // nhân viên bị khóa/chưa nhận lời mời → không có owner
  }
  return { supabase, userId: user.id, roles, ownerId };
});

/** Guard cho mọi server action phía chủ nhà. ownerId lấy từ session — không bao giờ từ input. */
export async function requireOwnerSession(capability: Capability): Promise<SessionContext & { ownerId: string }> {
  const ctx = await loadSession();
  if (!ctx.ownerId || !can(ctx.roles, capability)) {
    throw new AppError('FORBIDDEN', 'Bạn không có quyền thực hiện thao tác này.');
  }
  return ctx as SessionContext & { ownerId: string };
}
```
`requireTenant()` tương tự: kiểm tra vai trò `TENANT`, tra `tenants` theo `user_id = user.id` và trả `{ tenantIds }`.
Capability chỉ là lớp UX/guard sớm — RLS (`private.has_owner_access`, `can_access_property`) vẫn là lớp chặn chính.

## `frontend/web/src/modules/billing/schemas.ts`
```ts
import { z } from 'zod';

export const voidInvoiceSchema = z.object({
  invoiceId: z.string().uuid(),
  reason: z.string().trim().min(5, 'Lý do tối thiểu 5 ký tự').max(500),
}).strict();
export type VoidInvoiceInput = z.infer<typeof voidInvoiceSchema>;

export const periodSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])-01$/, 'Kỳ phải là ngày 1 của tháng');
```

## `packages/shared/src/billing.ts` (pure, unit-test được)
```ts
export function daysInMonth(period: string): number {
  const [y, m] = period.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** occupiedDays tính cả ngày đầu và cuối, đã kẹp trong tháng. */
export function prorateRent(rentAmount: number, occupiedDays: number, totalDays: number): number {
  if (occupiedDays >= totalDays) return rentAmount;
  return Math.round((rentAmount * occupiedDays) / totalDays);
}

/** previous/current là numeric(12,2) từ DB (string hoặc number). */
export function meterAmount(previous: number | string, current: number | string, unitPrice: number): number {
  const deltaHundredths = Math.round(Number(current) * 100) - Math.round(Number(previous) * 100);
  if (deltaHundredths < 0) throw new Error('NEGATIVE_METER_DELTA');
  return Math.round((deltaHundredths * unitPrice) / 100);
}

export function perPersonAmount(unitPrice: number, occupantCount: number): number {
  return unitPrice * occupantCount;
}
```

## `frontend/web/src/modules/billing/service.ts`
```ts
import 'server-only';
import type { SessionContext } from '@/lib/auth/guards';
import { AppError, mapDbError } from '@/lib/errors';
import type { VoidInvoiceInput } from './schemas';

export async function voidInvoice(ctx: SessionContext, input: VoidInvoiceInput) {
  // Quy tắc kiểm tra + ghi trong một function DB để nguyên tử (khóa dòng, kiểm tra paid_amount = 0, ghi audit)
  const { data, error } = await ctx.supabase.rpc('void_invoice', {
    p_invoice_id: input.invoiceId,
    p_reason: input.reason,
  });
  if (error) {
    if (error.message?.includes('INVOICE_HAS_PAYMENTS')) {
      throw new AppError('CONFLICT', 'Hóa đơn đã có thanh toán, không thể hủy.');
    }
    throw mapDbError(error);
  }
  return data;
}
```
Function `void_invoice` phải tự kiểm tra `owner_id` thuộc về `auth.uid()` (nếu `security definer`) — xem postgresql-expert.

## `frontend/web/src/modules/billing/actions.ts`
```ts
'use server';
import { revalidatePath } from 'next/cache';
import { requireOwnerSession } from '@/lib/auth/guards';
import { AppError, toActionResult, type ActionResult } from '@/lib/errors';
import { voidInvoiceSchema } from './schemas';
import { voidInvoice } from './service';

export async function voidInvoiceAction(ownerId: string, raw: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const ctx = await requireOwnerSession('invoice.manage');
    const parsed = voidInvoiceSchema.safeParse(raw);
    if (!parsed.success) {
      throw new AppError('VALIDATION_ERROR', 'Dữ liệu không hợp lệ.', parsed.error.flatten().fieldErrors);
    }
    await voidInvoice(ctx, parsed.data);
    revalidatePath(`/${ownerId}/invoices`);
    return { ok: true, data: { id: parsed.data.invoiceId } };
  } catch (err) {
    return toActionResult(err);
  }
}
```
Ghi chú: `ownerId` từ params là *gợi ý*, quyền thật được xác minh trong guard. Nếu cần `redirect()`, gọi sau `try/catch`.

## Logging
```ts
export function logEvent(event: string, data: { ownerId?: string; entityId?: string; code?: string; ms?: number }) {
  console.info(JSON.stringify({ level: 'info', event, ...data, at: new Date().toISOString() }));
}
```
Không đưa `phone`, `id_number_*`, `content` chuyển khoản đầy đủ, token vào log.
