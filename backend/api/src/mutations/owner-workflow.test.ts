import { beforeEach, describe, expect, it } from "vitest";
import { FakeDb } from "../testing/fake-supabase";
import { recordCashPayment, requestPlanChange, saveSepayKey, updateBuilding, updateDraftInvoice } from "./index";

const ID = "11111111-1111-4111-8111-111111111111";
let db: FakeDb;
beforeEach(() => {
  db = new FakeDb();
});

describe("owner workflow mutations", () => {
  it("sends the draft's extra lines and discount to the database, which owns the totals", async () => {
    db.rpcHandlers.update_draft_invoice = () => ({ data: ID });
    const r = await updateDraftInvoice(db.client(), "o", { invoiceId: ID, extras: [{ description: "Sửa khóa", amount: 150000 }], discountAmount: 50000 });
    expect(r).toEqual({ ok: true, data: { id: ID } });
    expect(db.rpcCalls[0]!.args).toEqual({ p_invoice_id: ID, p_extras: [{ description: "Sửa khóa", amount: 150000 }], p_discount_amount: 50000, p_discount_reason: null });
  });

  it.each([
    ["AMOUNT_EXCEEDS_REMAINING", /lớn hơn số còn phải thu/],
    ["INVOICE_LOCKED", /hóa đơn nháp/],
    ["DISCOUNT_TOO_LARGE", /giảm lớn hơn/],
    ["FLOOR_HAS_ROOMS", /đang có phòng/],
  ])("explains %s in Vietnamese", async (code, text) => {
    const error = () => ({ error: { code: "P0001", message: code } });
    Object.assign(db.rpcHandlers, { apply_payment: error, update_draft_invoice: error, update_building: error });
    const c = db.client();
    const r =
      code === "AMOUNT_EXCEEDS_REMAINING"
        ? await recordCashPayment(c, "o", { invoiceId: ID, amount: 9, paidAt: "2026-12-27T00:00:00Z", idempotencyKey: ID })
        : code === "FLOOR_HAS_ROOMS"
          ? await updateBuilding(c, "o", { buildingId: ID, name: "A", code: "A", floorsCount: 1 })
          : await updateDraftInvoice(c, "o", { invoiceId: ID, extras: [] });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.message).toMatch(text);
  });

  it("records a transfer the landlord saw themselves as a transfer, cash otherwise, never with a bank event", async () => {
    db.rpcHandlers.apply_payment = () => ({ data: { id: ID } });
    const base = { invoiceId: ID, amount: 9, paidAt: "2026-12-27T00:00:00Z", idempotencyKey: ID };
    await recordCashPayment(db.client(), "o", { ...base, method: "bank_transfer" });
    await recordCashPayment(db.client(), "o", base);
    expect(db.rpcCalls.map((c) => [c.args.p_method, c.args.p_webhook_event_id])).toEqual([["bank_transfer", null], ["cash", null]]);
  });

  it("only sends a well-formed hash, never a raw key", async () => {
    db.rpcHandlers.save_sepay_key = () => ({ data: null });
    expect((await saveSepayKey(db.client(), { keyHash: "raw-key", last4: "abcd" })).ok).toBe(false);
    expect(db.rpcCalls).toHaveLength(0);
    expect((await saveSepayKey(db.client(), { keyHash: "a".repeat(64), last4: "ab_-" })).ok).toBe(true);
  });

  it("says the database needs an update when the function is not there yet", async () => {
    db.rpcHandlers.request_plan_change = () => ({ error: { code: "PGRST202", message: "missing" } });
    const r = await requestPlanChange(db.client(), { planCode: "pro" });
    expect(!r.ok && r.error.code).toBe("NOT_CONFIGURED");
  });
});
