import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const jar = new Map<string, string>();
const auth = {
  exchangeCodeForSession: vi.fn(),
  verifyOtp: vi.fn(),
  getUser: vi.fn(),
  updateUser: vi.fn(),
  signOut: vi.fn(),
  resetPasswordForEmail: vi.fn(),
};
const deleted = vi.fn();
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (k: string) => (jar.has(k) ? { name: k, value: jar.get(k) } : undefined),
    set: (k: string, v: string) => void jar.set(k, v),
    delete: (k: string) => void jar.delete(k),
  }),
  headers: async () => new Headers({ host: "preview.example" }),
}));
vi.mock("@/lib/env", () => ({ isDemoMode: () => false, serverEnv: () => ({ SITE_URL: "https://homi.example" }) }));
vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => ({
    auth,
    from: (table: string) => ({
      select: () => ({ eq: async () => ({ data: [{ role: "OWNER" }] }) }),
      delete: () => ({ eq: async (column: string, value: string) => (deleted(table, column, value), { error: null }) }),
    }),
  }),
}));
vi.mock("@/lib/observability/auth-events", () => ({ recordAuthEvent: vi.fn() }));
vi.mock("@/lib/observability/rate-limit", () => ({ RATE_LIMITS: {}, hashKey: () => "k", rateLimitAll: async () => ({ allowed: true }) }));
vi.mock("@/lib/observability/request-context", () => ({ getClientIp: async () => "ip" }));
vi.mock("@/lib/observability/logger", () => ({ logger: { warn: vi.fn() } }));

const leaked = vi.fn<(password: string) => Promise<boolean>>(async () => false);
vi.mock("./leaked-password", () => ({ isLeakedPassword: (p: string) => leaked(p) }));

import { GET } from "@/app/auth/confirm/route";
import { RECOVERY_COOKIE } from "@/lib/auth/recovery";
import { forgotPasswordAction, resetPasswordAction } from "./auth-actions";

const open = async (query: string) => (await GET(new NextRequest(`https://homi.example/auth/confirm${query}`))).headers.get("location");
const good = { password: "matkhau123", confirmPassword: "matkhau123" };

beforeEach(() => {
  jar.clear();
  vi.clearAllMocks();
  auth.getUser.mockResolvedValue({ data: { user: { id: "u1", email: "a@b.vn" } } });
  auth.updateUser.mockResolvedValue({ error: null });
  auth.signOut.mockResolvedValue({ error: null });
  auth.resetPasswordForEmail.mockResolvedValue({ error: null });
});

describe("forgot password, end to end", () => {
  it("refuses a password found in known leaks and keeps the link usable", async () => {
    jar.set(RECOVERY_COOKIE, "u1");
    leaked.mockResolvedValueOnce(true);
    const r = await resetPasswordAction(good);
    expect(r).toMatchObject({ ok: false, error: { code: "VALIDATION_ERROR", fieldErrors: { password: [expect.stringContaining("đã bị lộ")] } } });
    expect(auth.updateUser).not.toHaveBeenCalled();
    expect(jar.has(RECOVERY_COOKIE)).toBe(true);
  });

  it("the email link points at the public site's /auth/confirm, not at the host that asked", async () => {
    expect((await forgotPasswordAction({ email: "a@b.vn" })).ok).toBe(true);
    expect(auth.resetPasswordForEmail).toHaveBeenCalledWith("a@b.vn", { redirectTo: "https://homi.example/auth/confirm" });
  });

  it("answers the same when the email could not be sent (no account enumeration)", async () => {
    auth.resetPasswordForEmail.mockResolvedValue({ error: { code: "over_email_send_rate_limit" } });
    expect(await forgotPasswordAction({ email: "a@b.vn" })).toEqual({ ok: true, data: null });
  });

  it("a reset code opens the new-password form, then the password changes and other devices are signed out", async () => {
    auth.exchangeCodeForSession.mockResolvedValue({ data: { user: { id: "u1" }, redirectType: "recovery" }, error: null });
    expect(await open("?code=abc")).toBe("https://homi.example/reset-password");
    expect(await resetPasswordAction(good)).toEqual({ ok: true, data: { redirectTo: "/dashboard" } });
    expect(auth.updateUser).toHaveBeenCalledWith({ password: good.password });
    expect(auth.signOut).toHaveBeenCalledWith({ scope: "others" });
    // a lost phone stops receiving this account's notifications
    expect(deleted).toHaveBeenCalledWith("push_subscriptions", "user_id", "u1");
    // the marker is single use
    expect(await resetPasswordAction(good)).toMatchObject({ ok: false, error: { code: "UNAUTHENTICATED" } });
  });

  it("a token_hash link works too (any device)", async () => {
    auth.verifyOtp.mockResolvedValue({ data: { user: { id: "u1" } }, error: null });
    expect(await open("?token_hash=h&type=recovery")).toBe("https://homi.example/reset-password");
    expect(jar.get(RECOVERY_COOKIE)).toBe("u1");
  });

  it("a sign-up confirmation never opens the password form", async () => {
    auth.exchangeCodeForSession.mockResolvedValue({ data: { user: { id: "u1" }, redirectType: null }, error: null });
    expect(await open("?code=abc")).toBe("https://homi.example/login?link=confirmed");
    expect(jar.has(RECOVERY_COOKIE)).toBe(false);
  });

  it("expired, used or malformed links explain themselves on /login", async () => {
    auth.exchangeCodeForSession.mockResolvedValue({ data: {}, error: { code: "otp_expired" } });
    for (const q of ["?code=abc", "?error_code=otp_expired", "", "?token_hash=h&type=evil"]) expect(await open(q)).toBe("https://homi.example/login?link=failed");
  });

  it("an ordinary signed-in session, or a marker for another user, cannot change the password", async () => {
    expect(await resetPasswordAction(good)).toMatchObject({ ok: false, error: { code: "UNAUTHENTICATED" } });
    jar.set(RECOVERY_COOKIE, "someone-else");
    expect(await resetPasswordAction(good)).toMatchObject({ ok: false, error: { code: "UNAUTHENTICATED" } });
    expect(auth.updateUser).not.toHaveBeenCalled();
  });

  it("weak, mismatched and reused passwords get a field error", async () => {
    jar.set(RECOVERY_COOKIE, "u1");
    expect(await resetPasswordAction({ password: "short", confirmPassword: "x" })).toMatchObject({ ok: false, error: { code: "VALIDATION_ERROR" } });
    auth.updateUser.mockResolvedValue({ error: { code: "same_password" } });
    expect(await resetPasswordAction(good)).toMatchObject({ ok: false, error: { fieldErrors: { password: ["Mật khẩu mới phải khác mật khẩu cũ"] } } });
  });
});
