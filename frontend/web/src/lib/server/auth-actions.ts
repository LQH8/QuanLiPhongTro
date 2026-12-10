"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { signInSchema, signUpSchema, forgotPasswordSchema } from "@smarthost/schemas";
import { homePathFor } from "@smarthost/shared";
import type { ActionResult, AppRole } from "@smarthost/types";
import { fail, ok } from "@smarthost/api-client";
import { isDemoMode } from "@/lib/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { DEMO_ROLE_COOKIE, demoSessionUser, isDemoRole } from "@/lib/auth/demo";
import { zodFieldErrors } from "./action";
import { recordAuthEvent } from "@/lib/observability/auth-events";
import { RATE_LIMITS, hashKey, rateLimitAll } from "@/lib/observability/rate-limit";
import { getClientIp } from "@/lib/observability/request-context";

function tooMany(retryAfterSeconds: number) {
  const minutes = Math.max(1, Math.ceil(retryAfterSeconds / 60));
  return fail("RATE_LIMITED", `Bạn thao tác quá nhiều lần. Vui lòng thử lại sau khoảng ${minutes} phút.`);
}

/** Demo only: choose a sample role. Refused outright when DATA_MODE is not "demo". */
export async function enterDemoAction(formData: FormData): Promise<void> {
  if (!isDemoMode()) redirect("/login?error=demo-disabled");
  const role = String(formData.get("role") ?? "");
  if (!isDemoRole(role)) redirect("/login");
  (await cookies()).set(DEMO_ROLE_COOKIE, role, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 8, secure: process.env.NODE_ENV === "production" });
  redirect(homePathFor(demoSessionUser(role).roles));
}

export async function signOutAction(): Promise<void> {
  if (isDemoMode()) {
    (await cookies()).delete(DEMO_ROLE_COOKIE);
  } else {
    const supabase = await createSupabaseServerClient();
    const { data } = (await supabase?.auth.getUser()) ?? { data: { user: null } };
    await supabase?.auth.signOut();
    await recordAuthEvent("logout", { userId: data.user?.id ?? null });
  }
  redirect("/login");
}

export async function signInAction(input: unknown): Promise<ActionResult<{ redirectTo: string }>> {
  const parsed = signInSchema.safeParse(input);
  if (!parsed.success) return fail("VALIDATION_ERROR", "Vui lòng kiểm tra lại thông tin.", zodFieldErrors(parsed.error));
  // Brute-force protection: per IP and per account (hashed), checked BEFORE contacting Supabase Auth.
  const limited = await rateLimitAll([
    [RATE_LIMITS.loginPerIp, await getClientIp()],
    [RATE_LIMITS.loginPerAccount, hashKey(parsed.data.email)],
  ]);
  if (!limited.allowed) {
    await recordAuthEvent("rate_limited", { email: parsed.data.email, metadata: { action: "login" } });
    return tooMany(limited.retryAfterSeconds);
  }
  if (isDemoMode()) return fail("DEMO_READ_ONLY", "Bản demo không dùng tài khoản thật — chọn vai trò ở mục “Vào bản demo”.");
  const supabase = await createSupabaseServerClient();
  if (!supabase) return fail("NOT_CONFIGURED", "Hệ thống chưa kết nối Supabase Auth.");

  const { data, error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error || !data.user) {
    await recordAuthEvent("login_failure", { email: parsed.data.email, metadata: { reason: error?.code ?? "invalid_credentials" } });
    return fail("UNAUTHENTICATED", "Email hoặc mật khẩu không đúng.");
  }
  await recordAuthEvent("login_success", { userId: data.user.id, email: parsed.data.email });
  const { data: roles } = await supabase.from("user_roles").select("role").eq("user_id", data.user.id);
  return ok({ redirectTo: homePathFor(((roles ?? []) as Array<{ role: AppRole }>).map((r) => r.role)) });
}

export async function signUpAction(input: unknown): Promise<ActionResult<{ needsConfirmation: boolean }>> {
  const parsed = signUpSchema.safeParse(input);
  if (!parsed.success) return fail("VALIDATION_ERROR", "Vui lòng kiểm tra lại thông tin.", zodFieldErrors(parsed.error));
  const limited = await rateLimitAll([[RATE_LIMITS.signupPerIp, await getClientIp()]]);
  if (!limited.allowed) {
    await recordAuthEvent("rate_limited", { email: parsed.data.email, metadata: { action: "signup" } });
    return tooMany(limited.retryAfterSeconds);
  }
  if (isDemoMode()) return fail("DEMO_READ_ONLY", "Bản demo không tạo tài khoản thật.");
  const supabase = await createSupabaseServerClient();
  if (!supabase) return fail("NOT_CONFIGURED", "Hệ thống chưa kết nối Supabase Auth.");

  const { fullName, email, phone, password, accountType } = parsed.data;
  // The requested account type is stored as metadata; the DB trigger on auth.users decides which
  // role to grant (only OWNER or TENANT can be self-selected — never SUPER_ADMIN/MANAGER/STAFF).
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { data: { full_name: fullName, phone, account_type: accountType } },
  });
  if (error) {
    // SEC-020: an "already registered" answer would let anyone enumerate accounts. Reply exactly as for a new
    // sign-up ("check your email"); the real owner of the address can sign in or reset the password.
    if (error.message.toLowerCase().includes("registered")) return ok({ needsConfirmation: true });
    return fail("EXTERNAL_SERVICE_ERROR", "Không thể tạo tài khoản lúc này.");
  }
  await recordAuthEvent("signup", { userId: data.user?.id ?? null, email, metadata: { account_type: accountType } });
  return ok({ needsConfirmation: !data.session });
}

export async function forgotPasswordAction(input: unknown): Promise<ActionResult<null>> {
  const parsed = forgotPasswordSchema.safeParse(input);
  if (!parsed.success) return fail("VALIDATION_ERROR", "Email không hợp lệ.", zodFieldErrors(parsed.error));
  const limited = await rateLimitAll([
    [RATE_LIMITS.resetPerIp, await getClientIp()],
    [RATE_LIMITS.resetPerAccount, hashKey(parsed.data.email)],
  ]);
  if (!limited.allowed) {
    await recordAuthEvent("rate_limited", { email: parsed.data.email, metadata: { action: "password_reset" } });
    return tooMany(limited.retryAfterSeconds);
  }
  if (isDemoMode()) return fail("DEMO_READ_ONLY", "Bản demo không gửi email.");
  const supabase = await createSupabaseServerClient();
  if (!supabase) return fail("NOT_CONFIGURED", "Hệ thống chưa kết nối Supabase Auth.");
  await supabase.auth.resetPasswordForEmail(parsed.data.email);
  await recordAuthEvent("password_reset_requested", { email: parsed.data.email });
  // Same response whether or not the email exists (no account enumeration).
  return ok(null);
}
