import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SessionUser } from "@smarthost/types";

/** Owner operations server actions: capability gate, demo read-only, Zod re-validation, DB errors mapped, ownerId from session. */
const state: { user: SessionUser | null; demo: boolean; rpcError: { code: string; message: string } | null; rpcData: unknown } = {
  user: null,
  demo: false,
  rpcError: null,
  rpcData: null,
};
const ID = "22222222-2222-4222-8222-222222222222";
const rpc = vi.fn(async (...call: [fn: string, args: Record<string, unknown>]) => (void call, state.rpcError ? { data: null, error: state.rpcError } : { data: state.rpcData, error: null }));
const fakeClient = { rpc };

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth/session", () => ({ getSessionUser: async () => state.user }));
vi.mock("@/lib/env", () => ({ isDemoMode: () => state.demo }));
vi.mock("@/lib/supabase/server", () => ({ createSupabaseServerClient: async () => fakeClient }));

const { matchWebhookEventAction, dismissWebhookEventAction } = await import("./payment-match-actions");
const { renewContractAction, setEmployeeLockedAction, respondContractRequestAction } = await import("./lifecycle-actions");
const { saveUtilityRatesAction, saveServicesAction, saveBankAccountAction } = await import("./setup-actions");

const OWNER_ID = "11111111-1111-4111-8111-111111111111";
const owner: SessionUser = { id: OWNER_ID, email: null, fullName: "Chủ", roles: ["OWNER"], ownerId: OWNER_ID };
const manager: SessionUser = { id: "33333333-3333-4333-8333-333333333333", email: null, fullName: "QL", roles: ["MANAGER"], ownerId: OWNER_ID };
const staff: SessionUser = { id: "44444444-4444-4444-8444-444444444444", email: null, fullName: "NV", roles: ["STAFF"], ownerId: OWNER_ID };
const tenant: SessionUser = { id: "77777777-7777-4777-8777-777777777777", email: null, fullName: "Thuê", roles: ["TENANT"], ownerId: null };

const match = { eventId: ID, invoiceId: "55555555-5555-4555-8555-555555555555" };
const renew = { contractId: ID, newEndDate: "2027-12-31" };
const lock = { employeeId: ID, locked: true, reason: "Nghỉ việc" };
const rates = { effectiveFrom: "2026-12-01", electricity: { pricingModel: "flat", unitPriceAmount: 3500 }, water: { pricingModel: "flat", unitPriceAmount: 20000 } };
const services = { services: [{ code: "wifi", name: "Wi-Fi", unit: "phòng", pricingType: "fixed", unitPriceAmount: 100000, enabled: true }] };
const bank = { bankBin: "970436", bankCode: "VCB", bankName: "Vietcombank", accountNumber: "0123456789", accountName: "NGUYEN VAN A", isDefault: true };

beforeEach(() => {
  state.user = owner;
  state.demo = false;
  state.rpcError = null;
  state.rpcData = ID;
  rpc.mockClear();
});

describe("manual matching actions", () => {
  it("owner and manager can match; the DB gets no amount and no owner", async () => {
    state.rpcData = { id: ID, amount: 1_500_000 };
    for (const u of [owner, manager]) {
      state.user = u;
      expect(await matchWebhookEventAction(match)).toEqual({ ok: true, data: { paymentId: ID, appliedAmount: 1_500_000 } });
    }
    expect(rpc).toHaveBeenLastCalledWith("match_webhook_event", { p_event_id: ID, p_invoice_id: match.invoiceId, p_note: null });
  });

  it("double match → CONFLICT; other owner's invoice → FORBIDDEN", async () => {
    state.rpcError = { code: "P0001", message: "EVENT_ALREADY_MATCHED" };
    expect(await matchWebhookEventAction(match)).toMatchObject({ ok: false, error: { code: "CONFLICT" } });
    state.rpcError = { code: "42501", message: "FORBIDDEN" };
    expect(await matchWebhookEventAction(match)).toMatchObject({ ok: false, error: { code: "FORBIDDEN" } });
  });

  it("tenant / signed-out users are refused before the DB", async () => {
    state.user = tenant;
    expect(await matchWebhookEventAction(match)).toMatchObject({ ok: false, error: { code: "FORBIDDEN" } });
    expect(await dismissWebhookEventAction({ eventId: ID, reason: "Tiền riêng" })).toMatchObject({ ok: false, error: { code: "FORBIDDEN" } });
    state.user = null;
    expect((await matchWebhookEventAction(match)).ok).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("demo mode is read-only", async () => {
    state.demo = true;
    expect(await matchWebhookEventAction(match)).toMatchObject({ ok: false, error: { code: "DEMO_READ_ONLY" } });
    expect(await dismissWebhookEventAction({ eventId: ID, reason: "Tiền riêng" })).toMatchObject({ ok: false, error: { code: "DEMO_READ_ONLY" } });
    expect(rpc).not.toHaveBeenCalled();
  });
});

describe("contract renewal + employee lock actions", () => {
  it("renew: owner ok, staff forbidden, invalid date rejected", async () => {
    expect(await renewContractAction(renew)).toEqual({ ok: true, data: { id: ID } });
    state.user = staff;
    expect(await renewContractAction(renew)).toMatchObject({ ok: false, error: { code: "FORBIDDEN" } });
    state.user = owner;
    expect(await renewContractAction({ ...renew, newEndDate: "31/12/2027" })).toMatchObject({ ok: false, error: { code: "VALIDATION_ERROR" } });
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it("lock: owner only (manager forbidden), reason required, demo read-only", async () => {
    state.rpcData = "disabled";
    expect(await setEmployeeLockedAction(lock)).toEqual({ ok: true, data: { status: "disabled" } });
    state.user = manager;
    expect(await setEmployeeLockedAction(lock)).toMatchObject({ ok: false, error: { code: "FORBIDDEN" } });
    state.user = owner;
    expect(await setEmployeeLockedAction({ ...lock, reason: "" })).toMatchObject({ ok: false, error: { code: "VALIDATION_ERROR" } });
    state.demo = true;
    expect(await setEmployeeLockedAction(lock)).toMatchObject({ ok: false, error: { code: "DEMO_READ_ONLY" } });
    expect(rpc).toHaveBeenCalledTimes(1);
  });
});

describe("setup actions", () => {
  it("owner id comes from the session, never from the input", async () => {
    await saveUtilityRatesAction({ ...rates, ownerId: "99999999-9999-4999-8999-999999999999" });
    await saveServicesAction({ ...services, p_owner_id: "99999999-9999-4999-8999-999999999999" });
    await saveBankAccountAction(bank);
    expect(rpc.mock.calls.map(([fn, args]) => [fn, args.p_owner_id])).toEqual([
      ["set_utility_rate", OWNER_ID],
      ["set_utility_rate", OWNER_ID],
      ["save_services", OWNER_ID],
      ["save_bank_account", OWNER_ID],
    ]);
  });

  it("manager cannot change the receiving bank account or setup (settings.manage is owner-only)", async () => {
    state.user = manager;
    expect(await saveBankAccountAction(bank)).toMatchObject({ ok: false, error: { code: "FORBIDDEN" } });
    expect(await saveUtilityRatesAction(rates)).toMatchObject({ ok: false, error: { code: "FORBIDDEN" } });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("bad tiers and demo mode", async () => {
    const bad = { ...rates, electricity: { pricingModel: "tiered", tiers: [{ from: 0, to: 50, unit_price_amount: 2000 }, { from: 50, to: 100, unit_price_amount: 3000 }] } };
    expect(await saveUtilityRatesAction(bad)).toMatchObject({ ok: false, error: { code: "VALIDATION_ERROR" } });
    state.demo = true;
    expect(await saveServicesAction(services)).toMatchObject({ ok: false, error: { code: "DEMO_READ_ONLY" } });
    expect(rpc).not.toHaveBeenCalled();
  });
});

describe("respond to renter contract requests", () => {
  const answer = { requestId: ID, decision: "accepted", note: "Mình gửi hợp đồng mới tuần này" };

  it("owner and manager can answer; only request id, decision and note reach the DB", async () => {
    for (const u of [owner, manager]) {
      state.user = u;
      expect(await respondContractRequestAction(answer)).toMatchObject({ ok: true });
    }
    expect(rpc).toHaveBeenLastCalledWith("respond_contract_request", { p_request_id: ID, p_decision: "accepted", p_note: answer.note });
  });

  it("tenant, staff and signed-out users are refused before the DB", async () => {
    for (const u of [tenant, staff, null]) {
      state.user = u;
      expect((await respondContractRequestAction(answer)).ok).toBe(false);
    }
    expect(rpc).not.toHaveBeenCalled();
  });

  it("invalid decision → VALIDATION_ERROR; demo → DEMO_READ_ONLY; already answered → mapped error", async () => {
    expect(await respondContractRequestAction({ ...answer, decision: "maybe" })).toMatchObject({ ok: false, error: { code: "VALIDATION_ERROR" } });
    state.demo = true;
    expect(await respondContractRequestAction(answer)).toMatchObject({ ok: false, error: { code: "DEMO_READ_ONLY" } });
    state.demo = false;
    state.rpcError = { code: "P0001", message: "REQUEST_NOT_PENDING" };
    expect((await respondContractRequestAction(answer)).ok).toBe(false);
    expect(rpc).toHaveBeenCalledTimes(1);
  });
});
