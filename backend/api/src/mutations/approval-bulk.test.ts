import { describe, expect, it } from "vitest";
import { addDays, todayVN } from "@smarthost/shared";
import { FakeDb } from "../testing/fake-supabase";
import { confirmReadings, generateInvoices, issueInvoices, restoreProperty, revokeRoomQrCodes } from "./index";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const PERIOD = "2026-12-01";

function billing() {
  const db = new FakeDb();
  db.rows("rooms").push({ id: "r1", owner_id: "o", property_id: "p", code: "P101" }, { id: "r2", owner_id: "o", property_id: "p", code: "P102" });
  db.rows("utility_rates").push({ id: "rate", owner_id: "o", property_id: null, utility_type: "electricity", pricing_model: "flat", unit_price_amount: 3_000, tiers: null, effective_from: "2025-01-01", effective_to: null });
  for (const [n, room] of [[1, "r1"], [2, "r2"]] as const) {
    db.rows("rental_contracts").push({ id: id(n), owner_id: "o", room_id: room, contract_no: `HD-${n}`, status: "active", start_date: "2026-01-01", end_date: "2027-12-31", rent_amount: 3_000_000 });
    db.rows("utility_readings").push({ id: `rd-${n}`, owner_id: "o", room_id: room, utility_type: "electricity", period: PERIOD, previous_value: 100, current_value: 150, meter_reset: false, confirmed_at: n === 1 ? "2026-12-25T00:00:00Z" : null });
  }
  const billed: unknown[] = [];
  db.rpcHandlers.create_invoice_with_items = (args) => {
    billed.push(args.p_contract_id);
    return { data: { created: true } };
  };
  return { db, billed };
}

describe("readings waiting for approval", () => {
  it("the monthly run leaves out a room whose reading is not approved, even with includeMissingReadings", async () => {
    for (const includeMissingReadings of [false, true]) {
      const { db, billed } = billing();
      const r = await generateInvoices(db.client(), "o", { period: PERIOD, includeMissingReadings });
      expect(r).toMatchObject({ ok: true, data: { created: 1, missingReadings: [], unconfirmed: [{ roomCode: "P102", types: ["electricity"] }] } });
      expect(billed).toEqual([id(1)]);
    }
  });

  it("a move-out (single contract) is still billed", async () => {
    const { db, billed } = billing();
    expect(await generateInvoices(db.client(), "o", { period: PERIOD, contractId: id(2) })).toMatchObject({ ok: true, data: { created: 1, unconfirmed: [] } });
    expect(billed).toEqual([id(2)]);
  });

  it("a room already invoiced is not reported as waiting", async () => {
    const { db } = billing();
    db.rows("invoices").push({ id: "i2", owner_id: "o", contract_id: id(2), period: PERIOD, status: "issued" });
    expect(await generateInvoices(db.client(), "o", { period: PERIOD })).toMatchObject({ ok: true, data: { unconfirmed: [] } });
  });
});

describe("confirmReadings", () => {
  it("approves own waiting readings only and leaves out one changed after it was shown", async () => {
    const db = new FakeDb();
    const old = "2026-12-20T00:00:00+00:00";
    db.rows("utility_readings").push(
      { id: id(1), owner_id: "o", confirmed_at: null, updated_at: old },
      { id: id(2), owner_id: "o", confirmed_at: null, updated_at: "2026-12-21T00:00:00+00:00" },
      { id: id(3), owner_id: "other", confirmed_at: null, updated_at: old },
    );
    const r = await confirmReadings(db.client(), "o", { readingIds: [id(1), id(2), id(3)], seenAt: old });
    expect(r).toEqual({ ok: true, data: { confirmed: 1, changed: 2 } });
    expect(db.rows("utility_readings").map((x) => x.confirmed_at !== null)).toEqual([true, false, false]);
  });
});

describe("issueInvoices", () => {
  it("issues drafts only, each with its contract's days, and reports the ones that failed", async () => {
    const db = new FakeDb();
    db.rows("rental_contracts").push({ id: "c5", owner_id: "o", payment_due_days: 5 }, { id: "c10", owner_id: "o", payment_due_days: 10 });
    db.rows("invoices").push(
      { id: id(1), owner_id: "o", contract_id: "c5", invoice_no: "INV-1", status: "draft" },
      { id: id(2), owner_id: "o", contract_id: "c10", invoice_no: "INV-2", status: "draft" },
      { id: id(3), owner_id: "o", contract_id: "c5", invoice_no: "INV-3", status: "issued" },
      { id: id(4), owner_id: "other", contract_id: "c5", invoice_no: "INV-4", status: "draft" },
    );
    db.rpcHandlers.issue_invoice = (a) => (a.p_invoice_id === id(2) ? { error: { code: "P0001", message: "INVALID_STATE" } } : { data: a.p_invoice_id });
    const r = await issueInvoices(db.client(), "o", { invoiceIds: [id(1), id(2), id(3), id(4)] });
    expect(r).toMatchObject({ ok: true, data: { issued: 1, failed: [{ invoiceNo: "INV-2" }] } });
    expect(db.rpcCalls.map((x) => x.args)).toEqual([
      { p_invoice_id: id(1), p_due_date: addDays(todayVN(), 5) },
      { p_invoice_id: id(2), p_due_date: addDays(todayVN(), 10) },
    ]);
  });
});

describe("restoreProperty / revokeRoomQrCodes", () => {
  it("restores an own archived property only", async () => {
    const db = new FakeDb();
    db.rows("properties").push({ id: "p", owner_id: "o", status: "archived" });
    expect((await restoreProperty(db.client(), "someone", "p")).ok).toBe(false);
    expect(await restoreProperty(db.client(), "o", "p")).toEqual({ ok: true, data: { id: "p" } });
    expect(db.rows("properties")[0]!.status).toBe("active");
  });

  it("revokes the other live codes of the room and keeps the new one", async () => {
    const db = new FakeDb();
    db.rows("room_qr_codes").push(
      { id: id(1), owner_id: "o", room_id: id(9), revoked_at: null },
      { id: id(2), owner_id: "o", room_id: id(9), revoked_at: null },
      { id: id(3), owner_id: "o", room_id: id(8), revoked_at: null },
    );
    expect(await revokeRoomQrCodes(db.client(), "o", { roomId: id(9), keepId: id(2) })).toEqual({ ok: true, data: { revoked: 1 } });
    expect(db.rows("room_qr_codes").map((x) => x.revoked_at === null)).toEqual([false, true, true]);
    expect(await revokeRoomQrCodes(db.client(), "o", { roomId: id(9), keepId: id(2) })).toEqual({ ok: true, data: { revoked: 0 } });
  });
});
