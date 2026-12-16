import { describe, expect, it } from "vitest";
import { safeRedirectPath } from "./safe-redirect";

const O = "https://app.smarthost.example";

describe("safeRedirectPath (SEC-003)", () => {
  it.each([
    "/\\evil.example",
    "/\t/evil.example",
    "/\n/evil.example",
    "//evil.example",
    "///evil.example",
    "https://evil.example",
    "http://app.smarthost.example.evil.example/dashboard",
    "javascript:alert(1)",
    "/%5Cevil.example",
    "/login",
    "/",
    "/dashboardx",
    "/invitationsx",
    "dashboard",
    "",
  ])("rejects %j", (next) => {
    expect(safeRedirectPath(next, O)).toBeNull();
  });

  it.each([
    ["/dashboard", "/dashboard"],
    ["/dashboard/invoices?status=issued#top", "/dashboard/invoices?status=issued#top"],
    ["/portal/invoices/abc", "/portal/invoices/abc"],
    ["/admin", "/admin"],
    ["/dashboard/../admin", "/admin"],
    ["/invitations", "/invitations"],
  ])("accepts %j", (next, expected) => {
    expect(safeRedirectPath(next, O)).toBe(expected);
  });

  it("never returns another origin even for encoded tricks", () => {
    for (const p of ["/%2F%2Fevil.example", "/dashboard/%2F%2Fevil.example"]) {
      const r = safeRedirectPath(p, O);
      if (r) expect(new URL(r, O).origin).toBe(O);
    }
  });
});
