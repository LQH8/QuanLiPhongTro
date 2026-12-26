import { describe, expect, it } from "vitest";
import type { RoomService, Service, UtilityRate, UtilityReading } from "@smarthost/types";
import { FakeDb } from "../testing/fake-supabase";
import { fromPostgrestError, isSchemaMissing } from "../errors";
import { buildInvoiceDraftItems, createProperty, createRoomQrCode, createTenant, recordCashPayment, reversePayment, updateTenant, upsertUtilityReading } from "./index";

const uuid = "8b3c1c56-8f4e-4f0e-9d3e-1a2b3c4d5e6f";

describe("fromPostgrestError", () => {
  it("maps stable DB codes to Vietnamese messages", () => {
    expect(fromPostgrestError({ code: "P0001", message: "ROOM_NOT_AVAILABLE" }).error.code).toBe("CONFLICT");
    expect(fromPostgrestError({ code: "42501", message: "FORBIDDEN" }).error.code).toBe("FORBIDDEN");
    expect(fromPostgrestError({ code: "P0001", message: "PLAN_LIMIT_REACHED" }).error.code).toBe("PLAN_LIMIT_REACHED");
    expect(fromPostgrestError({ code: "23505", message: "duplicate key value" }).error.code).toBe("CONFLICT");
  });
  it("never leaks raw database messages", () => {
    const r = fromPostgrestError({ code: "XX000", message: 'relation "secret_table" does not exist' });
    expect(r.error.message).not.toContain("secret_table");
  });
});

describe("isSchemaMissing", () => {
  it("covers a missing column (Postgres 42703, PostgREST PGRST204)", () => {
    for (const code of ["42703", "PGRST204", "PGRST205"]) expect(isSchemaMissing({ code })).toBe(true);
    expect(isSchemaMissing({ code: "23505" })).toBe(false);
  });
});

describe("mutations", () => {
  it("validates before touching the database", async () => {
    const db = new FakeDb();
    const r = await createProperty(db.client(), "owner-a", { name: "", address: "", province: "" });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.error.code).toBe("VALIDATION_ERROR");
      expect(r.error.fieldErrors?.name?.[0]).toMatch(/không được để trống/);
    }
    expect(db.rows("properties")).toHaveLength(0);
  });

  it("keeps a meter photo inside the session owner's folder of that room", async () => {
    const db = new FakeDb();
    const room = "11111111-1111-4111-8111-111111111111";
    const input = { roomId: room, utilityType: "electricity" as const, period: "2026-12-01", previousValue: 100, currentValue: 150, meterReset: false, source: "ocr" as const, ocrConfidence: 0.9 };
    for (const photoPath of ["owner-b/meter/x/2026-12-01/a.jpg", `owner-a/meter/${"2".repeat(8)}/2026-12-01/a.jpg`, "owner-a/../owner-b/a.jpg"]) {
      const r = await upsertUtilityReading(db.client(), "owner-a", { ...input, photoPath });
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error.code).toBe("VALIDATION_ERROR");
    }
    expect(db.rows("utility_readings")).toHaveLength(0);
  });

  it("an OCR label needs the photo it was read from; a manual reading carries no OCR confidence", async () => {
    const db = new FakeDb();
    const room = "11111111-1111-4111-8111-111111111111";
    const base = { roomId: room, utilityType: "electricity" as const, period: "2026-12-01", previousValue: 100, currentValue: 150, meterReset: false };
    const noPhoto = await upsertUtilityReading(db.client(), "owner-a", { ...base, source: "ocr", ocrConfidence: 0.99 });
    expect(noPhoto.ok).toBe(false);
    if (!noPhoto.ok) expect(noPhoto.error.code).toBe("VALIDATION_ERROR");
    expect(db.rows("utility_readings")).toHaveLength(0);
    const manual = await upsertUtilityReading(db.client(), "owner-a", { ...base, source: "manual", ocrConfidence: 0.99 });
    expect(manual.ok).toBe(true);
    expect(db.rows("utility_readings")[0]).toMatchObject({ source: "manual", ocr_confidence: null });
  });

  it("forces owner_id from the session, not from input", async () => {
    const db = new FakeDb();
    const input = { name: "Khu A", address: "1 Xuân Thủy", province: "Hà Nội", owner_id: "attacker" } as never;
    const r = await createProperty(db.client(), "owner-a", input);
    expect(r.ok).toBe(true);
    expect(db.rows("properties")[0]).toMatchObject({ owner_id: "owner-a", name: "Khu A" });
  });

  it("stores only the CCCD hash and last 4 digits", async () => {
    const db = new FakeDb();
    const r = await createTenant(
      db.client(),
      "owner-a",
      { fullName: "Trần Thu Hà", phone: "0987000201", idNumber: "001099012345", idConsent: true },
      { hashIdNumber: async () => "a".repeat(64) },
    );
    expect(r.ok).toBe(true);
    const row = db.rows("tenants")[0]!;
    expect(row).toMatchObject({ id_number_hash: "a".repeat(64), id_number_last4: "2345" });
    expect(JSON.stringify(row)).not.toContain("001099012345");
  });

  it("maps a null apply_payment result to CONFLICT", async () => {
    const db = new FakeDb();
    db.rpcHandlers.apply_payment = () => ({ data: null });
    const r = await recordCashPayment(db.client(), "owner-a", {
      invoiceId: uuid, amount: 100000, paidAt: "2026-12-07T10:00:00+07:00", idempotencyKey: uuid,
    });
    expect(r.ok).toBe(false);
  });
});

describe("updateTenant: residence dates", () => {
  it("an emptied date is cleared; a form without the fields leaves them alone", async () => {
    const db = new FakeDb();
    db.tables.tenants = [{ id: uuid, owner_id: "owner-a", residence_registered_on: "2026-01-01", residence_expires_on: "2027-01-01" }];
    const data = { fullName: "Lê Văn A", phone: "0912345678" };
    const hash = { hashIdNumber: async () => "h" };
    expect((await updateTenant(db.client(), "owner-a", uuid, data, hash)).ok).toBe(true);
    expect(db.rows("tenants")[0]).toMatchObject({ residence_registered_on: "2026-01-01" });
    expect((await updateTenant(db.client(), "owner-a", uuid, { ...data, residenceRegisteredOn: "", residenceExpiresOn: "" }, hash)).ok).toBe(true);
    expect(db.rows("tenants")[0]).toMatchObject({ residence_registered_on: null, residence_expires_on: null });
  });
});

describe("room QR codes", () => {
  it("stores only the token hash, with owner_id from the session", async () => {
    const db = new FakeDb();
    const hash = "b".repeat(64);
    const r = await createRoomQrCode(db.client(), "owner-a", { roomId: uuid, tokenHash: hash, owner_id: "attacker" } as never);
    expect(r.ok).toBe(true);
    expect(db.rows("room_qr_codes")[0]).toMatchObject({ owner_id: "owner-a", room_id: uuid, token_hash: hash, purpose: "room_info" });
  });
  it("rejects anything that is not a sha256 hex hash (a raw token must never be stored)", async () => {
    const db = new FakeDb();
    const r = await createRoomQrCode(db.client(), "owner-a", { roomId: uuid, tokenHash: "raw-token-value" });
    expect(r.ok).toBe(false);
    expect(db.rows("room_qr_codes")).toHaveLength(0);
  });
});

describe("reversePayment", () => {
  it("goes through reverse_payment() with a trimmed reason (no direct row update)", async () => {
    const db = new FakeDb();
    let args: unknown;
    db.rpcHandlers.reverse_payment = (a: unknown) => {
      args = a;
      return { data: uuid };
    };
    const r = await reversePayment(db.client(), "owner-a", { paymentId: uuid, reason: "  Nhầm phòng  " });
    expect(r.ok).toBe(true);
    expect(args).toEqual({ p_payment_id: uuid, p_reason: "Nhầm phòng" });
    expect(db.rows("payments")).toHaveLength(0);
  });
});

describe("buildInvoiceDraftItems", () => {
  const base = { owner_id: "o", created_at: "", updated_at: "" };
  const readings: UtilityReading[] = [
    { ...base, id: "r-e", room_id: "room", utility_type: "electricity", period: "2026-11-01", previous_value: 1000, current_value: 1120,
      meter_reset: false, photo_path: null, source: "manual", ocr_confidence: null, recorded_by: null, confirmed_by: null, confirmed_at: null },
  ];
  const rates: UtilityRate[] = [
    { ...base, id: "rate-default", property_id: null, utility_type: "electricity", pricing_model: "flat", unit_price_amount: 3500, tiers: null, effective_from: "2025-01-01", effective_to: null },
    { ...base, id: "rate-prop", property_id: "prop", utility_type: "electricity", pricing_model: "flat", unit_price_amount: 3800, tiers: null, effective_from: "2025-06-01", effective_to: null },
  ];
  const services: Service[] = [
    { ...base, id: "wifi", name: "Wi-Fi", code: "wifi", unit: "tháng", pricing_type: "fixed", unit_price_amount: 100000, is_active: true },
    { ...base, id: "trash", name: "Rác", code: "trash", unit: "người", pricing_type: "per_person", unit_price_amount: 30000, is_active: true },
  ];
  const roomServices: RoomService[] = services.map((s) => ({
    ...base, id: `rs-${s.id}`, room_id: "room", service_id: s.id, unit_price_amount: null, quantity: 1, is_active: true,
  }));

  it("prorates rent, prefers the property rate and counts per-person services", () => {
    const items = buildInvoiceDraftItems({
      contract: { rent_amount: 3_000_000, start_date: "2026-11-16", end_date: "2027-11-15" },
      period: "2026-11-01",
      occupants: 2,
      readings,
      rates,
      propertyId: "prop",
      roomServices,
      services,
    });
    expect(items.find((i) => i.item_type === "rent")?.amount).toBe(1_500_000);
    expect(items.find((i) => i.item_type === "electricity")?.amount).toBe(120 * 3800);
    // moved in on 16/11: services pay the 15 days lived, like rent
    expect(items.find((i) => i.service_id === "trash")).toMatchObject({ quantity: 2, amount: 30000 });
    for (const i of items) expect(Number.isInteger(i.amount)).toBe(true);
  });

  const args = (over: Partial<Parameters<typeof buildInvoiceDraftItems>[0]> = {}) => ({
    contract: { rent_amount: 3_000_000, start_date: "2026-01-01", end_date: "2027-12-31" },
    period: "2026-11-01",
    occupants: 1,
    readings,
    rates,
    propertyId: "prop",
    roomServices: [],
    services,
    ...over,
  });

  it("refuses a recorded reading that has no price for the period instead of dropping it", () => {
    expect(() => buildInvoiceDraftItems(args({ rates: [] }))).toThrow(/chưa có bảng giá điện/);
  });

  it("bills the prorated final month of a contract that ends mid-month (terminated on move-out)", () => {
    const items = buildInvoiceDraftItems(args({ contract: { rent_amount: 3_000_000, start_date: "2026-01-01", end_date: "2026-11-15" } }));
    expect(items.find((i) => i.item_type === "rent")?.amount).toBe(1_500_000);
  });

  it("an annex's new rent from mid-month: two rent lines, old rent before the day, new rent from it", () => {
    const items = buildInvoiceDraftItems(
      args({ contract: { rent_amount: 3_000_000, start_date: "2026-01-01", end_date: "2027-12-31", next_rent_amount: 3_600_000, next_rent_from: "2026-11-16" } }),
    );
    const rent = items.filter((i) => i.item_type === "rent");
    expect(rent.map((i) => i.amount)).toEqual([1_500_000, 1_800_000]);
    expect(rent[1]!.description).toContain("giá mới từ 16/11/2026");
  });

  it("a new rent that started before the month bills the whole month at it, in one line", () => {
    const items = buildInvoiceDraftItems(
      args({ contract: { rent_amount: 3_000_000, start_date: "2026-01-01", end_date: "2027-12-31", next_rent_amount: 3_600_000, next_rent_from: "2026-10-01" } }),
    );
    expect(items.filter((i) => i.item_type === "rent").map((i) => [i.amount, i.description])).toEqual([[3_600_000, "Tiền phòng"]]);
  });

  it("a second annex keeps the first change: the month is billed at each rent in force", () => {
    const items = buildInvoiceDraftItems(
      args({
        contract: {
          rent_amount: 3_300_000, start_date: "2026-01-01", end_date: "2027-12-31", next_rent_amount: 3_600_000, next_rent_from: "2026-11-21",
          prev_rents: [{ amount: 3_000_000, until: "2026-11-11" }],
        },
      }),
    );
    expect(items.filter((i) => i.item_type === "rent").map((i) => i.amount)).toEqual([1_000_000, 1_100_000, 1_200_000]);
  });

  it("stores an average unit price for tiered electricity so quantity × price ≈ amount", () => {
    const tiered: UtilityRate = {
      ...base, id: "rate-tier", property_id: "prop", utility_type: "electricity", pricing_model: "tiered", unit_price_amount: null,
      tiers: [{ from: 0, to: 50, unit_price_amount: 2000 }, { from: 50, to: null, unit_price_amount: 3000 }],
      effective_from: "2026-01-01", effective_to: null,
    };
    const line = buildInvoiceDraftItems(args({ rates: [tiered] })).find((i) => i.item_type === "electricity");
    // 120 kWh: 50 × 2000 + 70 × 3000 = 310.000
    expect(line).toMatchObject({ quantity: 120, amount: 310_000, unit_price_amount: 2583 });
    expect(line?.description).toMatch(/giá bậc thang/);
  });

  it("bills a replaced meter from 0", () => {
    const reset = [{ ...readings[0]!, previous_value: 1000, current_value: 40, meter_reset: true }];
    expect(buildInvoiceDraftItems(args({ readings: reset })).find((i) => i.item_type === "electricity")?.amount).toBe(40 * 3800);
  });
});
