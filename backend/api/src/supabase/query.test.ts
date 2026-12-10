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
