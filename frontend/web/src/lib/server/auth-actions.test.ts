import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// Demo mode, no Supabase: rate limits fall back to the in-memory limiter, auth events go to the log only.
beforeAll(() => {
  process.env.DATA_MODE = "demo";
});
vi.spyOn(console, "log").mockImplementation(() => {});
vi.spyOn(console, "error").mockImplementation(() => {});

describe("auth actions — brute-force protection (SEC-012)", () => {
  beforeEach(async () => {
    const { __resetMemoryRateLimits } = await import("@/lib/observability/rate-limit");
    __resetMemoryRateLimits();
  });

  it("locks an account after 5 attempts in 15 minutes, before contacting the auth provider", async () => {
    const { signInAction } = await import("./auth-actions");
    const codes: string[] = [];
    for (let i = 0; i < 7; i++) {
      const r = await signInAction({ email: "victim@example.com", password: "wrong-password-1" });
      codes.push(r.ok ? "ok" : r.error.code);
    }
    expect(codes.slice(0, 5).every((c) => c === "DEMO_READ_ONLY")).toBe(true);
    expect(codes.slice(5)).toEqual(["RATE_LIMITED", "RATE_LIMITED"]);
  });

  it("limits sign-ups per IP and password resets per account", async () => {
    const { signUpAction, forgotPasswordAction } = await import("./auth-actions");
    const signup = (i: number) =>
      signUpAction({ fullName: "Nguyễn Văn A", email: `a${i}@example.com`, phone: "0912345678", password: "abc12345", confirmPassword: "abc12345", accountType: "OWNER", acceptTerms: true });
    const s: string[] = [];
    for (let i = 0; i < 6; i++) {
      const r = await signup(i);
      s.push(r.ok ? "ok" : r.error.code);
    }
    expect(s.slice(0, 5).every((c) => c === "DEMO_READ_ONLY")).toBe(true);
    expect(s[5]).toBe("RATE_LIMITED");

    const f: string[] = [];
    for (let i = 0; i < 4; i++) {
      const r = await forgotPasswordAction({ email: "victim@example.com" });
      f.push(r.ok ? "ok" : r.error.code);
    }
    expect(f.at(-1)).toBe("RATE_LIMITED");
  });
});
