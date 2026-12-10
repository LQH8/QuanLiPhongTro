import { describe, expect, it } from "vitest";
import { homePathFor } from "@smarthost/shared";
import { demoSessionUser, isDemoRole } from "./demo";

describe("demo identities", () => {
  it("only accepts known demo roles", () => {
    expect(isDemoRole("OWNER")).toBe(true);
    expect(isDemoRole("STAFF")).toBe(false);
    expect(isDemoRole("SUPER_ADMIN ")).toBe(false);
    expect(isDemoRole(undefined)).toBe(false);
  });
  it("routes each role to its own area", () => {
    expect(homePathFor(demoSessionUser("OWNER").roles)).toBe("/dashboard");
    expect(homePathFor(demoSessionUser("MANAGER").roles)).toBe("/dashboard");
    expect(homePathFor(demoSessionUser("TENANT").roles)).toBe("/portal");
    expect(homePathFor(demoSessionUser("SUPER_ADMIN").roles)).toBe("/admin");
  });
  it("gives tenants and admins no owner scope", () => {
    expect(demoSessionUser("TENANT").ownerId).toBeNull();
    expect(demoSessionUser("SUPER_ADMIN").ownerId).toBeNull();
    expect(demoSessionUser("MANAGER").ownerId).toBe(demoSessionUser("OWNER").id);
  });
});
