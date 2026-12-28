import { describe, expect, it } from "vitest";
import { FakeDb } from "../testing/fake-supabase";
import { IN_CHUNK, many, manyAll, manyAllIn } from "./query";
import { createSupabaseDataSource } from "./supabase-data-source";

const OWNER = "owner-1";
const pad = (n: number) => String(n).padStart(5, "0");

function seedInvoices(db: FakeDb, n: number) {
  db.tables.invoices = Array.from({ length: n }, (_, i) => ({
    id: `inv-${pad(i)}`,
    owner_id: OWNER,
    contract_id: "c-1",
    room_id: "r-1",
    tenant_id: "t-1",
    invoice_no: `HD-${pad(i)}`,
    period: `20${String(20 + (i % 7)).padStart(2, "0")}-01-01`,
    status: "paid",
    subtotal_amount: 1000,
    discount_amount: 0,
    total_amount: 1000,
    paid_amount: 1000,
    payment_code: `SH${pad(i)}AAA`,
  }));
}

describe("listRoomEquipment", () => {
  const row = (i: number, over = {}) => ({ id: `a-${pad(i)}`, owner_id: OWNER, room_id: `r-${i % 300}`, name: "Giường", category: "furniture", quantity: "1", condition: "good", compensation_amount: 5, note: "riêng", sort_order: 0, ...over });

  it("returns every row of this landlord only, without money or notes", async () => {
    const db = new FakeDb();
    db.tables.room_assets = [...Array.from({ length: 1500 }, (_, i) => row(i)), row(9999, { owner_id: "owner-2" })];
    const rows = await createSupabaseDataSource(db.client()).listRoomEquipment(OWNER);
    expect(rows).toHaveLength(1500);
    expect(rows[0]).toEqual({ room_id: "r-0", name: "Giường", category: "furniture", quantity: 1, condition: "good" });
  });

  it("is empty when the table is not on this database yet, and still reports other errors", async () => {
    const db = new FakeDb();
    db.failNext = { table: "room_assets", error: { code: "PGRST205", message: "Could not find the table" } };
    expect(await createSupabaseDataSource(db.client()).listRoomEquipment(OWNER)).toEqual([]);
    db.failNext = { table: "room_assets", error: { code: "42501", message: "permission denied" } };
    await expect(createSupabaseDataSource(db.client()).listRoomEquipment(OWNER)).rejects.toThrow();
  });
});

describe("PostgREST row cap (db-max-rows = 1000)", () => {
  it("a plain select silently truncates — the bug manyAll fixes", async () => {
    const db = new FakeDb();
    seedInvoices(db, 2500);
    const rows = await many(db.client().from("invoices").select("*").eq("owner_id", OWNER), "hóa đơn");
    expect(rows).toHaveLength(1000);
  });

  it("manyAll returns all 2,500 rows, complete and in order, in 3 pages", async () => {
    const db = new FakeDb();
    seedInvoices(db, 2500);
    const rows = await manyAll<{ id: string }>(
      () => db.client().from("invoices").select("*").eq("owner_id", OWNER).order("id"),
      "hóa đơn",
    );
    expect(rows).toHaveLength(2500);
    expect(new Set(rows.map((r) => r.id)).size).toBe(2500);
    expect(rows.map((r) => r.id)).toEqual([...rows.map((r) => r.id)].sort());
    expect(db.selectCalls).toBe(3);
  });

  it("manyAll stops after one request when the first page is short", async () => {
    const db = new FakeDb();
    seedInvoices(db, 10);
    await manyAll(() => db.client().from("invoices").select("*").order("id"), "hóa đơn");
    expect(db.selectCalls).toBe(1);
  });

  it("manyAllIn chunks long id lists and still returns every row", async () => {
    const db = new FakeDb();
    seedInvoices(db, 2000);
    const ids = (db.tables.invoices ?? []).map((r) => r.id as string);
    const rows = await manyAllIn<{ id: string }>(
      [...ids, ...ids.slice(0, 50)], // duplicates are ignored
      (chunk) => db.client().from("invoices").select("id").in("id", chunk).order("id"),
      "hóa đơn",
    );
    expect(rows).toHaveLength(2000);
    expect(db.maxInListLength).toBeLessThanOrEqual(IN_CHUNK);
  });
});

describe("renter names for STAFF (tenant_contacts)", () => {
  const contacts = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `t-${pad(i)}`, owner_id: OWNER, full_name: `Khách ${i}`, phone: "0900000000", status: "active" }));

  it("fills the invoice list when the tenants table is closed to the caller, past the 1,000-row cap", async () => {
    const db = new FakeDb();
    seedInvoices(db, 1);
    db.tables.invoices![0]!.tenant_id = "t-01499";
    db.rpcHandlers.tenant_contacts = () => ({ data: contacts(1500) });
    const [invoice] = await createSupabaseDataSource(db.client()).listInvoices(OWNER);
    expect(invoice?.tenantName).toBe("Khách 1499");
  });

  it("reads the table on a database without the function, and reports any other error", async () => {
    const db = new FakeDb();
    seedInvoices(db, 1);
    db.tables.tenants = [{ id: "t-1", owner_id: OWNER, full_name: "Trần A", phone: "" }];
    const ds = createSupabaseDataSource(db.client());
    expect((await ds.listInvoices(OWNER))[0]?.tenantName).toBe("Trần A");
    db.rpcHandlers.tenant_contacts = () => ({ error: { code: "57014", message: "timeout" } });
    await expect(ds.listInvoices(OWNER)).rejects.toThrow();
  });
});

describe("SupabaseDataSource lists are not truncated", () => {
  it("listInvoices returns all 2,500 invoices with correct totals", async () => {
    const db = new FakeDb();
    seedInvoices(db, 2500);
    const ds = createSupabaseDataSource(db.client());
    const list = await ds.listInvoices(OWNER);
    expect(list).toHaveLength(2500);
    expect(list.reduce((s, i) => s + i.total_amount, 0)).toBe(2_500_000);
  });

  it("listPayments resolves invoice numbers for 2,500 payments without oversized in() filters", async () => {
    const db = new FakeDb();
    seedInvoices(db, 2500);
    db.tables.payments = (db.tables.invoices ?? []).map((inv, i) => ({
      id: `pay-${pad(i)}`,
      owner_id: OWNER,
      invoice_id: inv.id,
      amount: 1000,
      method: "bank_transfer",
      status: "confirmed",
      paid_at: `2026-11-${String((i % 28) + 1).padStart(2, "0")}T10:00:00+07:00`,
    }));
    const ds = createSupabaseDataSource(db.client());
    const list = await ds.listPayments(OWNER);
    expect(list).toHaveLength(2500);
    expect(list.every((p) => p.invoiceNo.startsWith("HD-"))).toBe(true);
    expect(db.maxInListLength).toBeLessThanOrEqual(IN_CHUNK);
    expect(list.map((p) => p.paid_at)).toEqual([...list.map((p) => p.paid_at)].sort().reverse());
  });
});

describe("contracts of a renter (listTenantContracts)", () => {
  const contract = (id: string, room: string, status: string, start: string) => ({
    id, owner_id: OWNER, room_id: room, status, start_date: start, end_date: "2099-12-31", rent_amount: 1, deposit_amount: 0, primary_tenant_id: "t-1",
  });
  function seed() {
    const db = new FakeDb();
    db.tables.tenants = [{ id: "t-1", user_id: "u-1", owner_id: OWNER, full_name: "Người thuê", phone: "" }];
    db.tables.rental_contracts = [contract("ended", "r-old", "terminated", "2026-01-01"), contract("left", "r-left", "active", "2026-06-01"), contract("now", "r-now", "active", "2026-03-01")];
    db.tables.contract_tenants = [
      { contract_id: "ended", tenant_id: "t-1", left_at: null },
      { contract_id: "left", tenant_id: "t-1", left_at: "2026-08-10" },
      { contract_id: "now", tenant_id: "t-1", left_at: null },
    ];
    // only the room lived in now is readable, as under RLS
    db.tables.rooms = [{ id: "r-now", code: "P101", property_id: "p-1", building_id: "b-1", floor_id: null, base_rent_amount: 1, deposit_amount: 0, area_m2: null }];
    return db;
  }

  it("puts the home lived in first and keeps the ended ones, with room names from my_contract_rooms", async () => {
    const db = seed();
    db.rpcHandlers.my_contract_rooms = () => ({ data: [{ room_id: "r-old", room_code: "P009", property_name: "Khu cũ", building_name: "A", floor_name: null }] });
    const list = await createSupabaseDataSource(db.client()).listTenantContracts("u-1");
    expect(list.map((c) => [c.id, c.leftAt])).toEqual([["now", null], ["left", "2026-08-10"], ["ended", null]]);
    expect(list.map((c) => c.roomCode)).toEqual(["P101", "", "P009"]);
    expect(list[2]?.propertyName).toBe("Khu cũ");
  });

  it("still lists them on a database without the function", async () => {
    expect(await createSupabaseDataSource(seed().client()).listTenantContracts("u-1")).toHaveLength(3);
  });

  it("shows readings of a room only up to the month I left", async () => {
    const db = seed();
    db.tables.utility_readings = ["2026-07-01", "2026-08-01", "2026-09-01"].map((period, i) => ({ id: `u${i}`, room_id: "r-left", period, utility_type: "electricity", previous_value: 0, current_value: 1 }));
    // a database without my_utility_readings (20270108000100)
    db.rpcHandlers.my_utility_readings = () => ({ error: { code: "PGRST202", message: "function not found" } });
    const list = await createSupabaseDataSource(db.client()).listTenantUtilityReadings("u-1");
    expect(list.map((r) => r.period)).toEqual(["2026-08-01", "2026-07-01"]);
  });

  it("takes the renter's own share from the database, not the whole-month row", async () => {
    const db = seed();
    const row = { id: "u1", room_id: "r-left", period: "2026-08-01", utility_type: "electricity", previous_value: 100, current_value: 300, meter_reset: false };
    db.tables.utility_readings = [row];
    db.rpcHandlers.my_utility_readings = () => ({ data: [{ ...row, current_value: "180" }] });
    const [r] = await createSupabaseDataSource(db.client()).listTenantUtilityReadings("u-1");
    expect([r!.previous_value, r!.current_value]).toEqual([100, 180]);
  });

  it("reports a failing database instead of falling back to whole months", async () => {
    const db = seed();
    db.rpcHandlers.my_utility_readings = () => ({ error: { code: "57014", message: "timeout" } });
    await expect(createSupabaseDataSource(db.client()).listTenantUtilityReadings("u-1")).rejects.toThrow();
  });
});
