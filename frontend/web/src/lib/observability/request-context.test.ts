import { describe, expect, it } from "vitest";
import { clientIpFrom } from "./request-context";

const H = (o: Record<string, string>) => new Headers(o);

describe("clientIpFrom (SEC-014)", () => {
  it("ignores the spoofable FIRST X-Forwarded-For value", () => {
    expect(clientIpFrom(H({ "x-forwarded-for": "6.6.6.6, 203.0.113.9" }), {})).toBe("203.0.113.9");
  });
  it("prefers the platform header on Vercel", () => {
    expect(clientIpFrom(H({ "x-forwarded-for": "6.6.6.6", "x-real-ip": "198.51.100.4" }), { VERCEL: "1" })).toBe("198.51.100.4");
  });
  it("uses an explicitly configured trusted header", () => {
    expect(clientIpFrom(H({ "cf-connecting-ip": "192.0.2.7", "x-forwarded-for": "6.6.6.6" }), { TRUSTED_IP_HEADER: "CF-Connecting-IP" })).toBe("192.0.2.7");
  });
  it("is bounded and falls back to 'unknown'", () => {
    expect(clientIpFrom(H({}), {})).toBe("unknown");
    expect(clientIpFrom(H({ "x-forwarded-for": "x".repeat(500) }), {})).toHaveLength(64);
  });
});
