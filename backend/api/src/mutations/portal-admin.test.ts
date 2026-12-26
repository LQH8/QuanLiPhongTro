import { describe, expect, it } from "vitest";
import { FakeDb } from "../testing/fake-supabase";
import {
  createContractRequest,
  createSubscriptionPlan,
  mapPortalAdminError,
  rateMaintenanceRequest,
  setOwnerLock,
  setOwnerPlan,
  updateMaintenanceRequest,
  updateSubscriptionPlan,
} from "./index";

const CONTRACT = "8b3c1c56-8f4e-4f0e-9d3e-1a2b3c4d5e6f";
const REQUEST = "9c4d2d67-9f5e-4a1f-8e4f-2b3c4d5e6f70";
const OWNER = "1a2b3c4d-1111-4222-8333-444455556666";

const plan = {
  code: "Starter",
  name: "Khởi đầu",
  priceMonthlyAmount: 99_000,
  priceYearlyAmount: 990_000,
  maxProperties: 1,
  maxRooms: 20,
  maxEmployees: null,
  aiMonthlyQuota: 100,
  features: ["Hóa đơn điện nước"],
  isActive: false,
  sortOrder: 4,
};

describe("contract requests", () => {
  it("sends only what the renter chose; ownership is derived in the DB", async () => {
    const db = new FakeDb();
    db.rpcHandlers.create_contract_request = () => ({ data: REQUEST });
    const r = await createContractRequest(db.client(), {
      contractId: CONTRACT, type: "move_out", desiredDate: "2027-01-15", note: "  Chuyển công tác  ", owner_id: "attacker",
    } as never);
    expect(r).toEqual({ ok: true, data: { id: REQUEST } });
    expect(db.rpcCalls[0]).toEqual({
      fn: "create_contract_request",
      args: { p_contract_id: CONTRACT, p_type: "move_out", p_desired_date: "2027-01-15", p_note: "Chuyển công tác" },
    });
  });

  it("validates before calling the database", async () => {
    const db = new FakeDb();
    const r = await createContractRequest(db.client(), { contractId: "nope", type: "sublet" as never, desiredDate: "15/01/2027" });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.error.code).toBe("VALIDATION_ERROR");
      expect(Object.keys(r.error.fieldErrors ?? {})).toEqual(expect.arrayContaining(["contractId", "type", "desiredDate"]));
    }
    expect(db.rpcCalls).toHaveLength(0);
  });

  it("someone else's contract → NOT_FOUND (no existence oracle); duplicate → CONFLICT", async () => {
    const db = new FakeDb();
    db.rpcHandlers.create_contract_request = () => ({ error: { code: "P0001", message: "CONTRACT_NOT_FOUND" } });
    const r = await createContractRequest(db.client(), { contractId: CONTRACT, type: "renewal", desiredDate: "2027-12-31" });
    expect(r).toMatchObject({ ok: false, error: { code: "NOT_FOUND" } });
    db.rpcHandlers.create_contract_request = () => ({ error: { code: "P0001", message: "CONTRACT_REQUEST_PENDING" } });
    const again = await createContractRequest(db.client(), { contractId: CONTRACT, type: "renewal", desiredDate: "2027-12-31" });
    expect(again).toMatchObject({ ok: false, error: { code: "CONFLICT" } });
  });
});

describe("maintenance rating", () => {
  it("passes 1–5 stars + trimmed comment", async () => {
    const db = new FakeDb();
    db.rpcHandlers.rate_maintenance_request = () => ({ data: REQUEST });
    const r = await rateMaintenanceRequest(db.client(), { requestId: REQUEST, rating: 5, comment: " Rất nhanh " });
    expect(r.ok).toBe(true);
    expect(db.rpcCalls[0]?.args).toEqual({ p_request_id: REQUEST, p_rating: 5, p_comment: "Rất nhanh" });
  });

  it("rejects out-of-range stars without a DB call", async () => {
    const db = new FakeDb();
    for (const rating of [0, 6, 3.5]) {
      const r = await rateMaintenanceRequest(db.client(), { requestId: REQUEST, rating });
      expect(r).toMatchObject({ ok: false, error: { code: "VALIDATION_ERROR" } });
    }
    expect(db.rpcCalls).toHaveLength(0);
  });

  it("another renter's request → NOT_FOUND; rated twice / unfinished → CONFLICT", async () => {
    const db = new FakeDb();
    const cases: Array<[string, string]> = [
      ["MAINTENANCE_NOT_FOUND", "NOT_FOUND"],
      ["MAINTENANCE_ALREADY_RATED", "CONFLICT"],
      ["MAINTENANCE_NOT_COMPLETED", "CONFLICT"],
    ];
    for (const [dbCode, code] of cases) {
      db.rpcHandlers.rate_maintenance_request = () => ({ error: { code: "P0001", message: dbCode } });
      expect(await rateMaintenanceRequest(db.client(), { requestId: REQUEST, rating: 3 })).toMatchObject({ ok: false, error: { code } });
    }
  });
});

describe("owner lock (admin)", () => {
  it("requires a reason of at least 5 characters", async () => {
    const db = new FakeDb();
    const r = await setOwnerLock(db.client(), { ownerId: OWNER, locked: true, reason: "abc" });
    expect(r).toMatchObject({ ok: false, error: { code: "VALIDATION_ERROR" } });
    expect(db.rpcCalls).toHaveLength(0);
  });

  it("calls admin_set_owner_lock; a non-admin is refused by the DB (FORBIDDEN)", async () => {
    const db = new FakeDb();
    db.rpcHandlers.admin_set_owner_lock = () => ({ data: OWNER });
    expect(await setOwnerLock(db.client(), { ownerId: OWNER, locked: true, reason: "Vi phạm điều khoản" })).toEqual({ ok: true, data: { id: OWNER } });
    expect(db.rpcCalls[0]?.args).toEqual({ p_owner_id: OWNER, p_locked: true, p_reason: "Vi phạm điều khoản" });
    db.rpcHandlers.admin_set_owner_lock = () => ({ error: { code: "42501", message: "FORBIDDEN" } });
    expect(await setOwnerLock(db.client(), { ownerId: OWNER, locked: false, reason: "Đã xử lý xong" })).toMatchObject({ ok: false, error: { code: "FORBIDDEN" } });
  });
});

describe("assign a plan (admin)", () => {
  const input = { ownerId: OWNER, planId: REQUEST, months: 6, reason: "Đã chuyển khoản" };
  it("calls admin_set_owner_plan and maps its errors", async () => {
    const db = new FakeDb();
    db.rpcHandlers.admin_set_owner_plan = () => ({ data: OWNER });
    expect(await setOwnerPlan(db.client(), input)).toEqual({ ok: true, data: { id: OWNER } });
    expect(db.rpcCalls[0]?.args).toEqual({ p_owner_id: OWNER, p_plan_id: REQUEST, p_months: 6, p_reason: "Đã chuyển khoản" });
    db.rpcHandlers.admin_set_owner_plan = () => ({ error: { code: "P0001", message: "PLAN_NOT_FOUND" } });
    expect(await setOwnerPlan(db.client(), input)).toMatchObject({ ok: false, error: { code: "NOT_FOUND" } });
  });
  it("refuses 0 or 37 months before calling the database", async () => {
    const db = new FakeDb();
    for (const months of [0, 37, 1.5]) expect(await setOwnerPlan(db.client(), { ...input, months })).toMatchObject({ ok: false, error: { code: "VALIDATION_ERROR" } });
    expect(db.rpcCalls).toHaveLength(0);
  });
});

describe("updating a repair", () => {
  const stored = () => ({ id: REQUEST, owner_id: "o", status: "assigned", assigned_employee_id: "e1", cost_amount: 150_000, resolution_note: "Đã gọi thợ" });
  it("changes only what was sent", async () => {
    const db = new FakeDb();
    db.rows("maintenance_requests").push(stored());
    expect(await updateMaintenanceRequest(db.client(), "o", { requestId: REQUEST, status: "in_progress" })).toMatchObject({ ok: true });
    expect(db.rows("maintenance_requests")[0]).toEqual({ ...stored(), status: "in_progress" });
    expect(await updateMaintenanceRequest(db.client(), "o", { requestId: REQUEST, note: "Thay vòi mới" })).toMatchObject({ ok: true });
    expect(db.rows("maintenance_requests")[0]).toEqual({ ...stored(), status: "in_progress", resolution_note: "Thay vòi mới" });
  });
  it("says so when nothing changed", async () => {
    expect(await updateMaintenanceRequest(new FakeDb().client(), "o", { requestId: REQUEST })).toMatchObject({ ok: false, error: { code: "VALIDATION_ERROR" } });
  });
});

describe("subscription plans (admin)", () => {
  it("creates a plan with normalized code and snake_case columns", async () => {
    const db = new FakeDb();
    const r = await createSubscriptionPlan(db.client(), plan);
    expect(r.ok).toBe(true);
    expect(db.rows("subscription_plans")[0]).toMatchObject({
      code: "starter", name: "Khởi đầu", price_monthly_amount: 99_000, max_employees: null, ai_monthly_quota: 100, is_active: false,
    });
  });

  it("rejects fractional money and negative limits", async () => {
    const db = new FakeDb();
    const r = await createSubscriptionPlan(db.client(), { ...plan, priceMonthlyAmount: 99_000.5, maxRooms: -1 });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(Object.keys(r.error.fieldErrors ?? {})).toEqual(expect.arrayContaining(["priceMonthlyAmount", "maxRooms"]));
    expect(db.rows("subscription_plans")).toHaveLength(0);
  });

  it("update never touches the code; 0 rows (RLS: not an admin) → NOT_FOUND", async () => {
    const db = new FakeDb();
    db.rows("subscription_plans").push({ id: REQUEST, code: "starter", name: "Cũ" });
    const { code: _code, ...data } = plan;
    const r = await updateSubscriptionPlan(db.client(), { planId: REQUEST, data: { ...data, name: "Mới", code: "hacked" } as never });
    expect(r.ok).toBe(true);
    expect(db.rows("subscription_plans")[0]).toMatchObject({ code: "starter", name: "Mới" });
    const missing = await updateSubscriptionPlan(db.client(), { planId: CONTRACT, data });
    expect(missing).toMatchObject({ ok: false, error: { code: "NOT_FOUND" } });
  });
});

describe("mapPortalAdminError", () => {
  it("never leaks raw DB text", () => {
    const r = mapPortalAdminError({ code: "XX000", message: "relation secret does not exist" });
    expect(r.error.code).toBe("INTERNAL_ERROR");
    expect(r.error.message).not.toContain("secret");
  });
});
