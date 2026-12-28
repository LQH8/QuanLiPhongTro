import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SessionUser } from "@smarthost/types";

/** Renter portal + platform admin server actions: role gate, validation, demo read-only, DB errors mapped. */
const state: { user: SessionUser | null; demo: boolean; rpcError: { code: string; message: string } | null } = { user: null, demo: false, rpcError: null };
const ID = "22222222-2222-4222-8222-222222222222";
const rpc = vi.fn(async (...call: [fn: string, args: unknown]) => (void call, state.rpcError ? { data: null, error: state.rpcError } : { data: ID, error: null }));
const single = vi.fn(async () => ({ data: { id: ID }, error: null }));
const fakeClient = {
  rpc,
  from: () => {
    const q = { insert: () => q, update: () => q, eq: () => q, select: () => q, single, maybeSingle: single };
    return q;
  },
};

function withoutCode<T extends { code: unknown }>(p: T): Omit<T, "code"> {
  const copy: Partial<T> = { ...p };
  delete copy.code;
  return copy as Omit<T, "code">;
}

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth/session", () => ({ getSessionUser: async () => state.user }));
vi.mock("@/lib/env", () => ({ isDemoMode: () => state.demo }));
vi.mock("@/lib/supabase/server", () => ({ createSupabaseServerClient: async () => fakeClient }));

const { createContractRequestAction, rateMaintenanceAction } = await import("./portal-actions");
const { setOwnerLockAction, createPlanAction, updatePlanAction } = await import("./admin-actions");

const tenant: SessionUser = { id: "77777777-7777-4777-8777-777777777777", email: null, fullName: "Thuê", roles: ["TENANT"], ownerId: null };
const owner: SessionUser = { id: "11111111-1111-4111-8111-111111111111", email: null, fullName: "Chủ", roles: ["OWNER"], ownerId: "11111111-1111-4111-8111-111111111111" };
const admin: SessionUser = { id: "88888888-8888-4888-8888-888888888888", email: null, fullName: "QT", roles: ["SUPER_ADMIN"], ownerId: null };

const contractReq = { contractId: ID, type: "move_out", desiredDate: "2027-02-01", note: "Chuyển công tác" };
const rating = { requestId: ID, rating: 5, comment: "Nhanh" };
const lock = { ownerId: ID, locked: true, reason: "Vi phạm điều khoản sử dụng" };
const plan = {
  code: "starter", name: "Khởi đầu", priceMonthlyAmount: 99000, priceYearlyAmount: 990000, maxProperties: 1, maxRooms: 20,
  maxEmployees: 0, aiMonthlyQuota: 100, features: [], isActive: true, sortOrder: 4,
};

beforeEach(() => {
  state.user = tenant;
  state.demo = false;
  state.rpcError = null;
  rpc.mockClear();
  single.mockClear();
});

describe("renter actions", () => {
  it("tenant files a contract request through the DB function", async () => {
    expect(await createContractRequestAction(contractReq)).toEqual({ ok: true, data: { id: ID } });
    expect(rpc).toHaveBeenCalledWith("create_contract_request", expect.objectContaining({ p_contract_id: ID, p_type: "move_out" }));
  });

  it("a request on someone else's contract comes back NOT_FOUND from the DB", async () => {
    state.rpcError = { code: "P0001", message: "CONTRACT_NOT_FOUND" };
    expect(await createContractRequestAction(contractReq)).toMatchObject({ ok: false, error: { code: "NOT_FOUND" } });
  });

  it("tenant cannot rate another renter's request (DB says NOT_FOUND)", async () => {
    state.rpcError = { code: "P0001", message: "MAINTENANCE_NOT_FOUND" };
    expect(await rateMaintenanceAction(rating)).toMatchObject({ ok: false, error: { code: "NOT_FOUND" } });
  });

  it("owner-side / admin users cannot use renter actions", async () => {
    for (const u of [owner, admin]) {
      state.user = u;
      expect(await createContractRequestAction(contractReq)).toMatchObject({ ok: false, error: { code: "FORBIDDEN" } });
      expect(await rateMaintenanceAction(rating)).toMatchObject({ ok: false, error: { code: "FORBIDDEN" } });
    }
    expect(rpc).not.toHaveBeenCalled();
  });

  it("invalid stars are rejected before the database", async () => {
    expect(await rateMaintenanceAction({ ...rating, rating: 7 })).toMatchObject({ ok: false, error: { code: "VALIDATION_ERROR" } });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("demo mode is read-only", async () => {
    state.demo = true;
    expect(await createContractRequestAction(contractReq)).toMatchObject({ ok: false, error: { code: "DEMO_READ_ONLY" } });
    expect(await rateMaintenanceAction(rating)).toMatchObject({ ok: false, error: { code: "DEMO_READ_ONLY" } });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("anonymous → UNAUTHENTICATED", async () => {
    state.user = null;
    expect(await rateMaintenanceAction(rating)).toMatchObject({ ok: false, error: { code: "UNAUTHENTICATED" } });
  });
});

describe("admin actions", () => {
  it("non-admins cannot lock owners or create/edit plans", async () => {
    for (const u of [owner, tenant]) {
      state.user = u;
      expect(await setOwnerLockAction(lock)).toMatchObject({ ok: false, error: { code: "FORBIDDEN" } });
      expect(await createPlanAction(plan)).toMatchObject({ ok: false, error: { code: "FORBIDDEN" } });
      const data = withoutCode(plan);
      expect(await updatePlanAction({ planId: ID, data })).toMatchObject({ ok: false, error: { code: "FORBIDDEN" } });
    }
    expect(rpc).not.toHaveBeenCalled();
    expect(single).not.toHaveBeenCalled();
  });

  it("admin locks with a reason; a missing reason is rejected", async () => {
    state.user = admin;
    expect(await setOwnerLockAction({ ...lock, reason: "" })).toMatchObject({ ok: false, error: { code: "VALIDATION_ERROR" } });
    expect(await setOwnerLockAction(lock)).toEqual({ ok: true, data: { id: ID } });
    expect(rpc).toHaveBeenCalledWith("admin_set_owner_lock", { p_owner_id: ID, p_locked: true, p_reason: "Vi phạm điều khoản sử dụng" });
  });

  it("admin creates and edits plans; demo refuses", async () => {
    state.user = admin;
    expect(await createPlanAction(plan)).toEqual({ ok: true, data: { id: ID } });
    const data = withoutCode(plan);
    expect(await updatePlanAction({ planId: ID, data: { ...data, aiMonthlyQuota: 200 } })).toEqual({ ok: true, data: { id: ID } });
    state.demo = true;
    expect(await createPlanAction(plan)).toMatchObject({ ok: false, error: { code: "DEMO_READ_ONLY" } });
    expect(await setOwnerLockAction(lock)).toMatchObject({ ok: false, error: { code: "DEMO_READ_ONLY" } });
  });
});
