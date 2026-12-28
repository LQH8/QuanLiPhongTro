import { describe, expect, it } from "vitest";
import { FakeDb } from "../testing/fake-supabase";
import { baselineAfterMoveOut, meterSegmentsFor } from "./meter-split";
import { generateInvoices, settleMoveOut } from "./index";
import { createSupplementaryInvoice, moveOutExtraUsage } from "./supplementary";

const C = "55555555-5555-4555-8555-555555555555";
const PERIOD = "2026-12-01";
type Items = Array<{ item_type: string; quantity: number; amount: number; description: string }>;

/** December invoice sent with the meter at 1500; the renter leaves on the 27th at 1540. */
function seed(db: FakeDb, opts: { status?: string; tiers?: boolean } = {}) {
  db.rows("rooms").push({ id: "room-1", owner_id: "o", property_id: "p1", code: "101" });
  db.rows("rental_contracts").push({
    id: C, owner_id: "o", room_id: "room-1", contract_no: "HD-1", status: "terminated",
    start_date: "2026-01-01", end_date: "2026-12-27", rent_amount: 3_000_000, deposit_amount: 3_000_000,
  });
  db.rows("utility_rates").push(
    opts.tiers
      ? {
          id: "r", owner_id: "o", property_id: null, utility_type: "electricity", pricing_model: "tiered", unit_price_amount: null, effective_from: "2026-01-01", effective_to: null,
          tiers: [{ from: 0, to: 100, unit_price_amount: 2_000 }, { from: 100, to: null, unit_price_amount: 3_000 }],
        }
      : { id: "r", owner_id: "o", property_id: null, utility_type: "electricity", pricing_model: "flat", unit_price_amount: 3_500, tiers: null, effective_from: "2026-01-01", effective_to: null },
  );
  db.rows("utility_readings").push({ id: "rd", owner_id: "o", room_id: "room-1", utility_type: "electricity", period: PERIOD, previous_value: 1_420, current_value: 1_500, meter_reset: false });
  db.rows("invoices").push({ id: "m", owner_id: "o", contract_id: C, period: PERIOD, kind: "monthly", status: opts.status ?? "paid", total_amount: 3_280_000, paid_amount: 3_280_000 });
  db.rows("invoice_items").push({ id: "it", owner_id: "o", invoice_id: "m", item_type: "electricity", quantity: 80, amount: 280_000, utility_reading_id: "rd" });
  db.rows("meter_handovers").push({ id: "h", owner_id: "o", contract_id: C, room_id: "room-1", utility_type: "electricity", reading_value: 1_540, read_on: "2026-12-27", created_at: "2026-12-27T10:00:00Z" });
}
const extra = (db: FakeDb) => moveOutExtraUsage(db.client(), "o", { contractId: C, period: PERIOD });

describe("supplementary invoices", () => {
  it("charges only the units used after the reading on the sent invoice", async () => {
    const db = new FakeDb();
    seed(db);
    expect(await extra(db)).toMatchObject({ ok: true, data: [{ item_type: "electricity", quantity: 40, unit_price_amount: 3_500, amount: 140_000, description: "Tiền điện dùng thêm (1500 → 1540, chốt khi trả phòng)" }] });
  });

  it("continues on the month's price tiers instead of starting again from the cheapest", async () => {
    const db = new FakeDb();
    seed(db, { tiers: true });
    // 80 used before: 20 units left at 2000, then 20 at 3000
    expect(await extra(db)).toMatchObject({ ok: true, data: [{ quantity: 40, amount: 100_000 }] });
  });

  it("has nothing to charge when the invoice is a draft, already ends on the move-out value, or the units are billed", async () => {
    const draft = new FakeDb();
    seed(draft, { status: "draft" });
    expect(await extra(draft)).toEqual({ ok: true, data: [] });
    const ended = new FakeDb();
    seed(ended);
    ended.rows("invoice_items")[0]!.utility_reading_id = null;
    expect(await extra(ended)).toEqual({ ok: true, data: [] });
    const billed = new FakeDb();
    seed(billed);
    billed.rows("invoices").push({ id: "s", owner_id: "o", contract_id: C, period: PERIOD, kind: "supplementary", status: "issued" });
    billed.rows("invoice_items").push({ id: "is", owner_id: "o", invoice_id: "s", item_type: "electricity", quantity: 40 });
    expect(await extra(billed)).toEqual({ ok: true, data: [] });
    billed.rows("invoices")[1]!.status = "void";
    expect(await extra(billed)).toMatchObject({ ok: true, data: [{ quantity: 40 }] });
  });

  it("charges the whole usage when the sent invoice had no electricity line", async () => {
    const db = new FakeDb();
    seed(db);
    db.tables.invoice_items = [];
    expect(await extra(db)).toMatchObject({ ok: true, data: [{ quantity: 120, description: "Tiền điện (1420 → 1540, chốt khi trả phòng)" }] });
  });

  it("sends the meter lines and the typed ones together; refuses an empty invoice", async () => {
    const db = new FakeDb();
    seed(db);
    db.rpcHandlers.create_supplementary_invoice = () => ({ data: "new" });
    const r = await createSupplementaryInvoice(db.client(), "o", { contractId: C, period: PERIOD, includeMeters: true, extras: [{ description: "Sửa khóa", amount: 150_000 }] });
    expect(r).toEqual({ ok: true, data: { id: "new" } });
    expect((db.rpcCalls[0]!.args.p_items as Items).map((i) => [i.item_type, i.amount])).toEqual([["electricity", 140_000], ["other", 150_000]]);
    expect(await createSupplementaryInvoice(db.client(), "o", { contractId: C, period: PERIOD })).toMatchObject({ ok: false, error: { code: "VALIDATION_ERROR" } });
    db.tables.meter_handovers = [];
    expect(await createSupplementaryInvoice(db.client(), "o", { contractId: C, period: PERIOD, includeMeters: true })).toMatchObject({ ok: false, error: { code: "CONFLICT" } });
    expect(db.rpcCalls).toHaveLength(1);
  });

  it("move-out: the sent invoice stays, the extra units become a draft counted in what is owed", async () => {
    const db = new FakeDb();
    seed(db);
    db.rows("rental_contracts")[0]!.status = "active";
    db.rpcHandlers.terminate_rental_contract = () => ({ data: C });
    db.rpcHandlers.create_invoice_with_items = () => ({ data: { created: false, invoice_id: "m" } });
    db.rpcHandlers.create_supplementary_invoice = (args) => {
      const total = (args.p_items as Items).reduce((s, i) => s + i.amount, 0);
      db.rows("invoices").push({ id: "s", owner_id: "o", contract_id: C, period: PERIOD, kind: "supplementary", status: "draft", total_amount: total, paid_amount: 0 });
      return { data: "s" };
    };
    const r = await settleMoveOut(db.client(), "o", { contractId: C, terminatedOn: "2026-12-27", reason: "Khách chuyển đi", finalReadings: [{ utilityType: "electricity", value: 1_540 }] });
    expect(r).toMatchObject({
      ok: true,
      data: { finalInvoice: { id: "m", created: false, status: "paid" }, supplementary: { id: "s", totalAmount: 140_000 }, supplementaryError: null, owedAmount: 140_000, balance: 2_860_000 },
    });
  });

  it("a supplementary invoice does not stand in for the month's invoice", async () => {
    const db = new FakeDb();
    seed(db);
    db.tables.utility_readings = [];
    db.tables.meter_handovers = [];
    Object.assign(db.rows("rental_contracts")[0]!, { status: "active", end_date: "2027-12-31" });
    db.rows("invoices")[0]!.kind = "supplementary";
    // no reading: the room is reported as missing, not skipped as "already invoiced"
    expect(await generateInvoices(db.client(), "o", { period: PERIOD })).toMatchObject({ ok: true, data: { missingReadings: [{ roomCode: "101", billed: false }] } });
  });
});

describe("the next renter starts from the move-out value", () => {
  const handover = { id: "h", owner_id: "o", contract_id: C, room_id: "room-1", utility_type: "electricity" as const, reading_value: 1_540, read_on: "2026-12-27", recorded_by: null, created_at: "2026-12-27T10:00:00Z" };
  const last = { room_id: "room-1", utility_type: "electricity" as const, period: PERIOD, current_value: 1_500, meter_reset: false };

  it("raises the old value of the next reading, but not after a newer reading or a meter swap", () => {
    expect(baselineAfterMoveOut(last, [handover])).toBe(1_540);
    expect(baselineAfterMoveOut({ ...last, period: "2027-01-01", current_value: 1_520 }, [handover])).toBe(1_520);
    expect(baselineAfterMoveOut({ ...last, meter_reset: true }, [handover])).toBe(1_500);
    expect(baselineAfterMoveOut(last, [{ ...handover, room_id: "room-2" }])).toBe(1_500);
    expect(baselineAfterMoveOut({ ...last, current_value: 1_600 }, [handover])).toBe(1_600);
  });

  it("same month: a reading taken before the move-out charges the new renter nothing; a later lower one stays an error", () => {
    const reading = { id: "rd", owner_id: "o", ...last, previous_value: 1_420, photo_path: null, source: "manual", ocr_confidence: null, recorded_by: null, confirmed_by: null, confirmed_at: null, created_at: "2026-12-25T00:00:00Z", updated_at: "2026-12-25T00:00:00Z" } as never as Parameters<typeof meterSegmentsFor>[0]["readings"][number];
    const contract = { id: "new", start_date: "2026-12-28", end_date: "2027-12-28" };
    const old = { id: C, start_date: "2026-01-01", end_date: "2026-12-27" };
    const run = (created_at: string) => meterSegmentsFor({ contract, roomContracts: [contract, old], readings: [{ ...reading, created_at }], previousReadings: [], handovers: [handover] });
    expect(run("2026-12-25T00:00:00Z")).toMatchObject([{ start: 1_540, end: 1_540, reading_id: null }]);
    expect(run("2026-12-31T00:00:00Z")).toMatchObject([{ start: 1_540, end: 1_500, reading_id: "rd" }]);
  });
});
