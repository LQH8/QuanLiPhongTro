import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { z } from "zod";
import type { ActionResult, SessionUser } from "@smarthost/types";
import { can, redactString, type Capability } from "@smarthost/shared";
import { fail } from "@smarthost/api-client";
import { isDemoMode } from "@/lib/env";
import { getSessionUser } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export interface ActionContext {
  user: SessionUser;
  supabase: SupabaseClient;
}

export function zodFieldErrors(error: z.ZodError): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".") || "_form";
    (out[key] ??= []).push(issue.message);
  }
  return out;
}

/**
 * Standard guarded server action:
 * authenticate → authorize (capability) → validate (Zod) → refuse in demo mode → run with RLS client.
 * The validated raw input is passed on; mutations re-validate and derive owner_id server-side.
 */
export async function guardedAction<S extends z.ZodType, T>(
  opts: { capability: Capability | ((user: SessionUser) => boolean); schema: S; input: unknown },
  run: (ctx: ActionContext, input: z.input<S>, parsed: z.output<S>) => Promise<ActionResult<T>>,
): Promise<ActionResult<T>> {
  const user = await getSessionUser();
  if (!user) return fail("UNAUTHENTICATED", "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.");
  const allowed = typeof opts.capability === "function" ? opts.capability(user) : can(user.roles, opts.capability);
  if (!allowed) return fail("FORBIDDEN", "Bạn không có quyền thực hiện thao tác này.");

  const parsed = opts.schema.safeParse(opts.input);
  if (!parsed.success) return fail("VALIDATION_ERROR", "Dữ liệu chưa hợp lệ, vui lòng kiểm tra lại.", zodFieldErrors(parsed.error));

  if (isDemoMode()) {
    return fail("DEMO_READ_ONLY", "Bản demo chỉ để xem — dữ liệu không được lưu. Kết nối Supabase để sử dụng thật.");
  }
  const supabase = await createSupabaseServerClient();
  if (!supabase) return fail("NOT_CONFIGURED", "Hệ thống chưa kết nối cơ sở dữ liệu.");

  try {
    return await run({ user, supabase }, opts.input as z.input<S>, parsed.data as z.output<S>);
  } catch (error) {
    console.error("[action] unexpected error", error instanceof Error ? redactString(error.message, 300) : "unknown");
    return fail("INTERNAL_ERROR", "Đã có lỗi xảy ra. Vui lòng thử lại.");
  }
}

export function requireOwnerId(user: SessionUser): string {
  if (!user.ownerId) throw new Error("Owner context missing");
  return user.ownerId;
}
