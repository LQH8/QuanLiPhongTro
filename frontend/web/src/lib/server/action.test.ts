import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import type { SessionUser } from "@smarthost/types";

const state: { user: SessionUser | null; demo: boolean } = { user: null, demo: false };

vi.mock("@/lib/auth/session", () => ({ getSessionUser: async () => state.user }));
vi.mock("@/lib/env", () => ({ isDemoMode: () => state.demo }));
vi.mock("@/lib/supabase/server", () => ({ createSupabaseServerClient: async () => ({}) }));

const { guardedAction } = await import("./action");

const schema = z.object({ name: z.string().min(1, "Bắt buộc") });
const ok = vi.fn(async () => ({ ok: true as const, data: { id: "x" } }));
const owner: SessionUser = { id: "u1", email: null, fullName: "Chủ", roles: ["OWNER"], ownerId: "u1" };
const staff: SessionUser = { ...owner, id: "u2", roles: ["STAFF"] };

describe("guardedAction", () => {
  beforeEach(() => {
    state.user = owner;
    state.demo = false;
    ok.mockClear();
  });

  it("rejects anonymous users", async () => {
    state.user = null;
    const r = await guardedAction({ capability: "property.manage", schema, input: { name: "A" } }, ok);
    expect(r).toMatchObject({ ok: false, error: { code: "UNAUTHENTICATED" } });
    expect(ok).not.toHaveBeenCalled();
  });

  it("enforces role capabilities server-side", async () => {
    state.user = staff;
    const r = await guardedAction({ capability: "employee.manage", schema, input: { name: "A" } }, ok);
    expect(r).toMatchObject({ ok: false, error: { code: "FORBIDDEN" } });
  });

  it("returns field errors for invalid input", async () => {
    const r = await guardedAction({ capability: "property.manage", schema, input: { name: "" } }, ok);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.fieldErrors?.name?.[0]).toBe("Bắt buộc");
  });

  it("refuses every write in demo mode", async () => {
    state.demo = true;
    const r = await guardedAction({ capability: "property.manage", schema, input: { name: "A" } }, ok);
    expect(r).toMatchObject({ ok: false, error: { code: "DEMO_READ_ONLY" } });
    expect(ok).not.toHaveBeenCalled();
  });

  it("runs the mutation when everything is valid", async () => {
    const r = await guardedAction({ capability: "property.manage", schema, input: { name: "A" } }, ok);
    expect(r).toEqual({ ok: true, data: { id: "x" } });
  });
});
