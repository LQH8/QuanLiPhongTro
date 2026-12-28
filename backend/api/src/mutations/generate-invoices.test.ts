import { describe, expect, it } from "vitest";
import { FakeDb } from "../testing/fake-supabase";
import { generateInvoices } from "./index";

const PERIOD = "2026-12-01";
const OLD_ID = "6b0f7a52-3c1e-4d7a-9a51-1f2b3c4d5e6f";

function seed(db: FakeDb) {
  db.rows("rooms").push({ id: "room-1", owner_id: "o", property_id: "p1" });
  db.rows("services").push({ id: "svc-water", owner_id: "o", name: "Nước", unit: "người", pricing_type: "per_person", unit_price_amount: 100_000, is_active: true });
  // terminated on 20/12 — terminate_rental_contract sets left_at on every tenant
  db.rows("rental_contracts").push({
    id: "ct-1", owner_id: "o", room_id: "room-1", contract_no: "HD-1", status: "terminated",
    start_date: "2026-01-01", end_date: "2026-12-20", rent_amount: 3_100_000,
  });
  for (const id of ["t1", "t2", "t3"]) db.rows("contract_tenants").push({ id: `ct-${id}`, owner_id: "o", contract_id: "ct-1", tenant_id: id, left_at: "2026-12-20" });
  // someone who moved out before December is not billed
  db.rows("contract_tenants").push({ id: "ct-old", owner_id: "o", contract_id: "ct-1", tenant_id: "t0", left_at: "2026-10-31" });
}

describe("generateInvoices", () => {
  it("bills per-person services for everyone who lived there in the final month of a terminated contract", async () => {
    const db = new FakeDb();
    seed(db);
    db.rows("room_services").push({ id: "rs-1", owner_id: "o", room_id: "room-1", service_id: "svc-water", is_active: true, quantity: 1, unit_price_amount: null });
    let items: Array<{ item_type: string; quantity: number; amount: number }> = [];
    db.rpcHandlers.create_invoice_with_items = (args) => {
      items = args.p_items as typeof items;
      return { data: { created: true } };
    };
    const r = await generateInvoices(db.client(), "o", { period: PERIOD });
    expect(r).toEqual({ ok: true, data: { created: 1, skipped: 0, invoiceIds: [], missingReadings: [], unconfirmed: [], lapsed: [] } });
    const water = items.find((i) => i.item_type === "service");
    // 3 people, final month lived 1→20/12: 300k × 20/31 (a partial month pays the days lived, like rent)
    expect(water).toMatchObject({ quantity: 3, amount: Math.round((300_000 * 20) / 31) });
  });

  it("reads every page: a service row past the first 1000 room_services rows is still billed", async () => {
    const db = new FakeDb();
    seed(db);
    // 1200 rows of other rooms sort before this room's row (ids "a…" < "z…")
    for (let i = 0; i < 1200; i++) db.rows("room_services").push({ id: `a${String(i).padStart(4, "0")}`, owner_id: "o", room_id: `other-${i}`, service_id: "svc-water", is_active: true, quantity: 1 });
    db.rows("room_services").push({ id: "zz-room-1", owner_id: "o", room_id: "room-1", service_id: "svc-water", is_active: true, quantity: 1, unit_price_amount: null });
    let items: Array<{ item_type: string }> = [];
    db.rpcHandlers.create_invoice_with_items = (args) => {
      items = args.p_items as typeof items;
      return { data: { created: true } };
    };
    await generateInvoices(db.client(), "o", { period: PERIOD });
    expect(items.some((i) => i.item_type === "service")).toBe(true);
  });

  it("a mid-month changeover bills each kWh and the room's services once in total", async () => {
    const db = new FakeDb();
    db.rows("rooms").push({ id: "room-1", owner_id: "o", property_id: "p1" });
    db.rows("services").push({ id: "wifi", owner_id: "o", name: "Wi-Fi", unit: "phòng", pricing_type: "fixed", unit_price_amount: 100_000, is_active: true });
    db.rows("room_services").push({ id: "rs-1", owner_id: "o", room_id: "room-1", service_id: "wifi", is_active: true, quantity: 1, unit_price_amount: null });
    db.rows("utility_rates").push({ id: "rate", owner_id: "o", property_id: null, utility_type: "electricity", pricing_model: "flat", unit_price_amount: 3_000, tiers: null, effective_from: "2025-01-01", effective_to: null });
    db.rows("rental_contracts").push(
      { id: "ct-old", owner_id: "o", room_id: "room-1", contract_no: "HD-OLD", status: "terminated", start_date: "2026-01-01", end_date: "2026-12-15", rent_amount: 3_100_000 },
      { id: "ct-new", owner_id: "o", room_id: "room-1", contract_no: "HD-NEW", status: "active", start_date: "2026-12-16", end_date: "2027-12-15", rent_amount: 3_100_000 },
    );
    db.rows("utility_readings").push({ id: "rd-12", owner_id: "o", room_id: "room-1", utility_type: "electricity", period: PERIOD, previous_value: 1_200, current_value: 1_400, meter_reset: false });
    db.rows("meter_handovers").push({ id: "mh-1", owner_id: "o", contract_id: "ct-old", room_id: "room-1", utility_type: "electricity", reading_value: 1_250, read_on: "2026-12-15" });
    const byContract: Record<string, Array<{ item_type: string; quantity: number; amount: number; utility_reading_id?: string | null }>> = {};
    db.rpcHandlers.create_invoice_with_items = (args) => {
      byContract[args.p_contract_id as string] = args.p_items as (typeof byContract)[string];
      return { data: { created: true, invoice_id: `inv-${args.p_contract_id as string}` } };
    };
    const r = await generateInvoices(db.client(), "o", { period: PERIOD });
    expect(r).toMatchObject({ ok: true, data: { created: 2, skipped: 0 } });
    const elec = (id: string) => byContract[id]?.find((i) => i.item_type === "electricity");
    expect(elec("ct-old")).toMatchObject({ quantity: 50, amount: 150_000, utility_reading_id: null });
    expect(elec("ct-new")).toMatchObject({ quantity: 150, amount: 450_000, utility_reading_id: "rd-12" });
    const wifi = (id: string) => byContract[id]?.find((i) => i.item_type === "service")?.amount ?? 0;
    expect(wifi("ct-old") + wifi("ct-new")).toBeGreaterThanOrEqual(99_999);
    expect(wifi("ct-old") + wifi("ct-new")).toBeLessThanOrEqual(100_001);
  });

  it("without a move-out value the month's reading goes to the arriving contract only, never to both", async () => {
    const db = new FakeDb();
    db.rows("rooms").push({ id: "room-1", owner_id: "o", property_id: "p1" });
    db.rows("utility_rates").push({ id: "rate", owner_id: "o", property_id: null, utility_type: "electricity", pricing_model: "flat", unit_price_amount: 3_000, tiers: null, effective_from: "2025-01-01", effective_to: null });
    db.rows("rental_contracts").push(
      { id: "ct-old", owner_id: "o", room_id: "room-1", contract_no: "HD-OLD", status: "terminated", start_date: "2026-01-01", end_date: "2026-12-15", rent_amount: 3_100_000 },
      { id: "ct-new", owner_id: "o", room_id: "room-1", contract_no: "HD-NEW", status: "active", start_date: "2026-12-16", end_date: "2027-12-15", rent_amount: 3_100_000 },
    );
    db.rows("utility_readings").push({ id: "rd-12", owner_id: "o", room_id: "room-1", utility_type: "electricity", period: PERIOD, previous_value: 1_200, current_value: 1_400, meter_reset: false });
    const lines: string[] = [];
    db.rpcHandlers.create_invoice_with_items = (args) => {
      for (const i of args.p_items as Array<{ item_type: string }>) if (i.item_type === "electricity") lines.push(args.p_contract_id as string);
      return { data: { created: true } };
    };
    await generateInvoices(db.client(), "o", { period: PERIOD });
    expect(lines).toEqual(["ct-new"]);
  });

  it("a final invoice made on the move-out day (no month reading yet) bills last month's value → move-out value", async () => {
    const db = new FakeDb();
    db.rows("rooms").push({ id: "room-1", owner_id: "o", property_id: "p1" });
    db.rows("utility_rates").push({ id: "rate", owner_id: "o", property_id: null, utility_type: "electricity", pricing_model: "flat", unit_price_amount: 3_000, tiers: null, effective_from: "2025-01-01", effective_to: null });
    db.rows("rental_contracts").push(
      { id: OLD_ID, owner_id: "o", room_id: "room-1", contract_no: "HD-OLD", status: "terminated", start_date: "2026-01-01", end_date: "2026-12-15", rent_amount: 3_100_000 },
    );
    db.rows("utility_readings").push({ id: "rd-11", owner_id: "o", room_id: "room-1", utility_type: "electricity", period: "2026-11-01", previous_value: 1_000, current_value: 1_200, meter_reset: false });
    db.rows("meter_handovers").push({ id: "mh-1", owner_id: "o", contract_id: OLD_ID, room_id: "room-1", utility_type: "electricity", reading_value: 1_260, read_on: "2026-12-15" });
    let items: Array<{ item_type: string; quantity: number; description: string }> = [];
    db.rpcHandlers.create_invoice_with_items = (args) => {
      items = args.p_items as typeof items;
      return { data: { created: true } };
    };
    const r = await generateInvoices(db.client(), "o", { period: PERIOD, contractId: OLD_ID });
    expect(r.ok, JSON.stringify(r)).toBe(true);
    expect(items.find((i) => i.item_type === "electricity")).toMatchObject({ quantity: 60 });
    expect(items.find((i) => i.item_type === "rent")?.description).toBe("Tiền phòng (15/31 ngày)");
  });

  describe("rooms without a meter reading", () => {
    const rate = (utility_type: string) => ({ id: `rate-${utility_type}`, owner_id: "o", property_id: null, utility_type, pricing_model: "flat", unit_price_amount: 3_000, tiers: null, effective_from: "2025-01-01", effective_to: null });
    function two(db: FakeDb) {
      for (const n of [1, 2]) {
        db.rows("rooms").push({ id: `room-${n}`, owner_id: "o", property_id: "p1", code: `P10${n}` });
        db.rows("rental_contracts").push({ id: `ct-${n}`, owner_id: "o", room_id: `room-${n}`, contract_no: `HD-${n}`, status: "active", start_date: "2026-01-01", end_date: "2027-01-01", rent_amount: 3_000_000 });
      }
      db.rows("utility_rates").push(rate("electricity"));
      db.rows("utility_readings").push({ id: "rd-1", owner_id: "o", room_id: "room-1", utility_type: "electricity", period: PERIOD, previous_value: 100, current_value: 200, meter_reset: false });
      const billed: string[] = [];
      db.rpcHandlers.create_invoice_with_items = (args) => {
        billed.push(args.p_contract_id as string);
        return { data: { created: true } };
      };
      return billed;
    }

    it("are left out and reported by default, so a later run bills them in full", async () => {
      const db = new FakeDb();
      const billed = two(db);
      const r = await generateInvoices(db.client(), "o", { period: PERIOD });
      expect(billed).toEqual(["ct-1"]);
      expect(r).toMatchObject({ ok: true, data: { created: 1, missingReadings: [{ roomCode: "P102", types: ["electricity"], billed: false }] } });
    });

    it("are billed without the utility line only when the owner asks for it", async () => {
      const db = new FakeDb();
      const billed = two(db);
      const r = await generateInvoices(db.client(), "o", { period: PERIOD, includeMissingReadings: true });
      expect(billed).toEqual(["ct-1", "ct-2"]);
      expect(r).toMatchObject({ ok: true, data: { created: 2, missingReadings: [{ roomCode: "P102", billed: true }] } });
    });

    it("are not reported again once they have an invoice; a void invoice does not count", async () => {
      const db = new FakeDb();
      two(db);
      db.rows("invoices").push({ id: "i", owner_id: "o", contract_id: "ct-2", period: PERIOD, status: "issued" });
      db.rpcHandlers.create_invoice_with_items = (args) => ({ data: { created: args.p_contract_id === "ct-1" } });
      expect(await generateInvoices(db.client(), "o", { period: PERIOD })).toMatchObject({ ok: true, data: { created: 1, skipped: 1, missingReadings: [] } });
      db.rows("invoices")[0]!.status = "void";
      expect(await generateInvoices(db.client(), "o", { period: PERIOD })).toMatchObject({ ok: true, data: { missingReadings: [{ roomCode: "P102" }] } });
    });

    it("water charged per head as a service needs no water meter", async () => {
      const db = new FakeDb();
      const billed = two(db);
      db.rows("utility_rates").push(rate("water"));
      db.rows("services").push({ id: "w", owner_id: "o", name: "Nước sinh hoạt", unit: "người", pricing_type: "per_person", unit_price_amount: 100_000, is_active: true });
      db.rows("room_services").push({ id: "rs", owner_id: "o", room_id: "room-1", service_id: "w", is_active: true, quantity: 1, unit_price_amount: null });
      const r = await generateInvoices(db.client(), "o", { period: PERIOD });
      expect(billed).toEqual(["ct-1"]);
      expect(r).toMatchObject({ ok: true, data: { missingReadings: [{ roomCode: "P102", types: ["electricity", "water"] }] } });
    });
  });

  it("reports contracts still active after their end date instead of dropping them silently", async () => {
    const db = new FakeDb();
    db.rows("rooms").push({ id: "room-1", owner_id: "o", property_id: "p1", code: "P101" });
    db.rows("rental_contracts").push(
      { id: "ct-1", owner_id: "o", room_id: "room-1", contract_no: "HD-1", status: "active", start_date: "2025-01-01", end_date: "2026-11-30", rent_amount: 3_000_000 },
      { id: "ct-0", owner_id: "o", room_id: "room-1", contract_no: "HD-0", status: "terminated", start_date: "2024-01-01", end_date: "2024-11-30", rent_amount: 3_000_000 },
    );
    expect(await generateInvoices(db.client(), "o", { period: PERIOD })).toMatchObject({
      ok: true, data: { created: 0, lapsed: [{ roomCode: "P101", contractNo: "HD-1", endDate: "2026-11-30" }] },
    });
    expect(await generateInvoices(db.client(), "o", { period: PERIOD, propertyId: "6b0f7a52-3c1e-4d7a-9a51-1f2b3c4d5e6f" })).toMatchObject({ ok: true, data: { lapsed: [] } });
  });
});
