import { beforeEach, describe, expect, it } from "vitest";
import { __resetMemoryRateLimits, hashKey, memoryHit, RATE_LIMITS } from "./rate-limit";

describe("in-memory rate limit fallback", () => {
  beforeEach(() => __resetMemoryRateLimits());

  it("allows up to the limit, then blocks with Retry-After", () => {
    const rule = RATE_LIMITS.loginPerAccount; // 5 / 900 s
    const t0 = Date.UTC(2026, 11, 8, 10, 0, 0);
    for (let i = 1; i <= rule.limit; i++) expect(memoryHit("login:acct:x", rule, t0).allowed).toBe(true);
    const blocked = memoryHit("login:acct:x", rule, t0 + 1000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBeGreaterThan(0);
    expect(blocked.retryAfterSeconds).toBeLessThanOrEqual(rule.windowSeconds);
  });

  it("resets in the next window and isolates buckets", () => {
    const rule = { name: "t", limit: 1, windowSeconds: 60 };
    const t0 = Date.UTC(2026, 11, 8, 10, 0, 0);
    expect(memoryHit("a", rule, t0).allowed).toBe(true);
    expect(memoryHit("a", rule, t0 + 1).allowed).toBe(false);
    expect(memoryHit("b", rule, t0 + 1).allowed).toBe(true); // another IP/account is unaffected
    expect(memoryHit("a", rule, t0 + 60_000).allowed).toBe(true);
  });

  it("hashes account keys (no raw email in bucket names)", () => {
    expect(hashKey("  User@Example.com ")).toBe(hashKey("user@example.com"));
    expect(hashKey("user@example.com")).not.toContain("@");
  });
});
