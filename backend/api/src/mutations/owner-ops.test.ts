import { describe, expect, it } from "vitest";
import { FakeDb } from "../testing/fake-supabase";
import { dismissWebhookEvent, matchWebhookEvent, renewContract, saveBankAccount, saveServices, saveUtilityRates, setEmployeeLocked } from "./index";

const OWNER = "1a2b3c4d-1111-4222-8333-444455556666";
const EVENT = "00000000-0000-4000-8e10-000000000001";
const INVOICE = "9c4d2d67-9f5e-4a1f-8e4f-2b3c4d5e6f70";
const CONTRACT = "8b3c1c56-8f4e-4f0e-9d3e-1a2b3c4d5e6f";
const EMPLOYEE = "5d6e7f80-1234-4abc-8def-0123456789ab";
const PAYMENT = "6e7f8091-2345-4bcd-9ef0-123456789abc";

describe("manual SePay matching", () => {
  it("calls match_webhook_event with only event, invoice and note (no amount, no owner from the client)", async () => {
    const db = new FakeDb();
    db.rpcHandlers.match_webhook_event = () => ({ data: { id: PAYMENT, amount: "1500000" } });
    const r = await matchWebhookEvent(db.client(), OWNER, { eventId: EVENT, invoiceId: INVOICE, note: "  Khách ghi sai nội dung ", amount: 1, paid_amount: 9e9 } as never);
    expect(r).toEqual({ ok: true, data: { paymentId: PAYMENT, appliedAmount: 1_500_000 } });
    expect(db.rpcCalls).toEqual([{ fn: "match_webhook_event", args: { p_event_id: EVENT, p_invoice_id: INVOICE, p_note: "Khách ghi sai nội dung" } }]);
  });

  it("double match → CONFLICT; another owner's invoice → FORBIDDEN; closed invoice → CONFLICT", async () => {
    const db = new FakeDb();
    db.rpcHandlers.match_webhook_event = () => ({ error: { code: "P0001", message: "EVENT_ALREADY_MATCHED" } });
    expect(await matchWebhookEvent(db.client(), OWNER, { eventId: EVENT, invoiceId: INVOICE })).toMatchObject({ ok: false, error: { code: "CONFLICT" } });
    db.rpcHandlers.match_webhook_event = () => ({ error: { code: "42501", message: "FORBIDDEN" } });
    expect(await matchWebhookEvent(db.client(), OWNER, { eventId: EVENT, invoiceId: INVOICE })).toMatchObject({ ok: false, error: { code: "FORBIDDEN" } });
    db.rpcHandlers.match_webhook_event = () => ({ error: { code: "P0001", message: "INVOICE_NOT_PAYABLE" } });
    const closed = await matchWebhookEvent(db.client(), OWNER, { eventId: EVENT, invoiceId: INVOICE });
    expect(closed.ok).toBe(false);
  });

  it("validates ids before touching the database", async () => {
    const db = new FakeDb();
    const r = await matchWebhookEvent(db.client(), OWNER, { eventId: "x", invoiceId: INVOICE });
    expect(r).toMatchObject({ ok: false, error: { code: "VALIDATION_ERROR", fieldErrors: { eventId: expect.any(Array) } } });
    expect(db.rpcCalls).toHaveLength(0);
  });

  it("dismiss needs a reason", async () => {
    const db = new FakeDb();
    expect(await dismissWebhookEvent(db.client(), OWNER, { eventId: EVENT, reason: " " })).toMatchObject({ ok: false, error: { code: "VALIDATION_ERROR" } });
    db.rpcHandlers.dismiss_webhook_event = () => ({ data: EVENT });
    expect(await dismissWebhookEvent(db.client(), OWNER, { eventId: EVENT, reason: "Tiền cá nhân" })).toEqual({ ok: true, data: { id: EVENT } });
    expect(db.rpcCalls[0]).toEqual({ fn: "dismiss_webhook_event", args: { p_event_id: EVENT, p_reason: "Tiền cá nhân" } });
  });
});

describe("contract renewal", () => {
  it("keeps amounts unchanged when omitted and maps the date rule", async () => {
    const db = new FakeDb();
    db.rpcHandlers.renew_rental_contract = () => ({ data: CONTRACT });
    expect(await renewContract(db.client(), OWNER, { contractId: CONTRACT, newEndDate: "2027-12-31" })).toEqual({ ok: true, data: { id: CONTRACT } });
    expect(db.rpcCalls[0]?.args).toEqual({ p_contract_id: CONTRACT, p_new_end_date: "2027-12-31", p_rent_amount: null, p_deposit_amount: null, p_note: null });
    db.rpcHandlers.renew_rental_contract = () => ({ error: { code: "P0001", message: "RENEWAL_END_DATE_INVALID" } });
    expect(await renewContract(db.client(), OWNER, { contractId: CONTRACT, newEndDate: "2026-01-01", rentAmount: 3_000_000 })).toMatchObject({
      ok: false,
      error: { code: "VALIDATION_ERROR" },
    });
    expect(db.rpcCalls[1]?.args).toMatchObject({ p_rent_amount: 3_000_000 });
  });

  it("rejects fractional / negative money before the database", async () => {
    const db = new FakeDb();
    expect((await renewContract(db.client(), OWNER, { contractId: CONTRACT, newEndDate: "2027-12-31", rentAmount: 1.5 })).ok).toBe(false);
    expect((await renewContract(db.client(), OWNER, { contractId: CONTRACT, newEndDate: "2027-12-31", depositAmount: -1 })).ok).toBe(false);
    expect(db.rpcCalls).toHaveLength(0);
  });
});

describe("employee lock", () => {
  it("lock requires a reason; unlock does not", async () => {
    const db = new FakeDb();
    expect(await setEmployeeLocked(db.client(), OWNER, { employeeId: EMPLOYEE, locked: true })).toMatchObject({
      ok: false,
      error: { code: "VALIDATION_ERROR", fieldErrors: { reason: expect.any(Array) } },
    });
    db.rpcHandlers.set_employee_locked = () => ({ data: "active" });
    expect(await setEmployeeLocked(db.client(), OWNER, { employeeId: EMPLOYEE, locked: false })).toEqual({ ok: true, data: { status: "active" } });
    expect(db.rpcCalls[0]).toEqual({ fn: "set_employee_locked", args: { p_employee_id: EMPLOYEE, p_locked: false, p_reason: null } });
  });

  it("a manager / another owner is refused by the DB", async () => {
    const db = new FakeDb();
    db.rpcHandlers.set_employee_locked = () => ({ error: { code: "42501", message: "FORBIDDEN" } });
    expect(await setEmployeeLocked(db.client(), OWNER, { employeeId: EMPLOYEE, locked: true, reason: "Nghỉ việc" })).toMatchObject({ ok: false, error: { code: "FORBIDDEN" } });
  });
});

describe("first-run setup", () => {
  const rates = {
    effectiveFrom: "2026-12-01",
    electricity: { pricingModel: "tiered", tiers: [{ from: 0, to: 50, unit_price_amount: 2000 }, { from: 50, to: null, unit_price_amount: 3500 }] },
    water: { pricingModel: "flat", unitPriceAmount: 20000 },
  };

  it("writes electricity then water with the session owner", async () => {
    const db = new FakeDb();
    let n = 0;
    db.rpcHandlers.set_utility_rate = () => ({ data: `rate-${++n}` });
    expect(await saveUtilityRates(db.client(), OWNER, rates)).toEqual({ ok: true, data: { ids: ["rate-1", "rate-2"] } });
    expect(db.rpcCalls.map((c) => [c.args.p_utility_type, c.args.p_owner_id, c.args.p_pricing_model, c.args.p_unit_price_amount])).toEqual([
      ["electricity", OWNER, "tiered", null],
      ["water", OWNER, "flat", 20000],
    ]);
    expect(db.rpcCalls[0]?.args.p_tiers).toEqual(rates.electricity.tiers);
  });

  it("gaps between tiers are rejected client- and server-side", async () => {
    const db = new FakeDb();
    const bad = { ...rates, electricity: { pricingModel: "tiered", tiers: [{ from: 0, to: 50, unit_price_amount: 2000 }, { from: 60, to: null, unit_price_amount: 3500 }] } };
    expect(await saveUtilityRates(db.client(), OWNER, bad)).toMatchObject({ ok: false, error: { code: "VALIDATION_ERROR" } });
    expect(db.rpcCalls).toHaveLength(0);
    db.rpcHandlers.set_utility_rate = () => ({ error: { code: "P0001", message: "INVALID_TIERS" } });
    expect(await saveUtilityRates(db.client(), OWNER, rates)).toMatchObject({ ok: false, error: { code: "VALIDATION_ERROR" } });
  });

  it("services map to snake_case rows; duplicates rejected", async () => {
    const db = new FakeDb();
    db.rpcHandlers.save_services = () => ({ data: 2 });
    const wifi = { code: "wifi", name: "Wi-Fi", unit: "phòng", pricingType: "fixed", unitPriceAmount: 100000, enabled: true };
    expect(await saveServices(db.client(), OWNER, { services: [wifi, { ...wifi, code: "trash", name: "Rác", enabled: false }] })).toEqual({ ok: true, data: { count: 2 } });
    expect(db.rpcCalls[0]?.args).toEqual({
      p_owner_id: OWNER,
      p_services: [
        { code: "wifi", name: "Wi-Fi", unit: "phòng", pricing_type: "fixed", unit_price_amount: 100000, is_active: true },
        { code: "trash", name: "Rác", unit: "phòng", pricing_type: "fixed", unit_price_amount: 100000, is_active: false },
      ],
      p_apply_to_all_rooms: true,
    });
    expect((await saveServices(db.client(), OWNER, { services: [wifi, wifi] })).ok).toBe(false);
  });

  it("bank account taken by another owner → CONFLICT", async () => {
    const db = new FakeDb();
    db.rpcHandlers.save_bank_account = () => ({ error: { code: "P0001", message: "BANK_ACCOUNT_TAKEN" } });
    const r = await saveBankAccount(db.client(), OWNER, { bankBin: "970436", bankCode: "VCB", bankName: "Vietcombank", accountNumber: "0123456789", accountName: "NGUYEN VAN A" });
    expect(r).toMatchObject({ ok: false, error: { code: "CONFLICT" } });
    expect(db.rpcCalls[0]?.args).toMatchObject({ p_owner_id: OWNER, p_make_default: false });
  });
});
