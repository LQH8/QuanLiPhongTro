import { describe, expect, it } from "vitest";
import { FakeDb } from "../testing/fake-supabase";
import { completeHandoverReport, getHandoverBundle, previewSettlement, saveHandoverReport, settleDeposit } from "./handover";

const C = "55555555-5555-4555-8555-555555555555";
const OWNER = "a0000000-0000-4000-8000-00000000000a";
const R = "77777777-7777-4777-8777-777777777777";
const P1 = `${OWNER}/${R}/11111111-1111-4111-8111-111111111111.png`;
const P2 = `${OWNER}/${R}/22222222-2222-4222-8222-222222222222.png`;

function seed(db: FakeDb, owner = OWNER) {
  db.rows("rooms").push({ id: "room-1", owner_id: owner, code: "101" });
  db.rows("tenants").push({ id: "t-1", owner_id: owner, full_name: "Lê Thu" });
  db.rows("rental_contracts").push({
    id: C, owner_id: owner, room_id: "room-1", contract_no: "HD-1", status: "terminated", primary_tenant_id: "t-1",
    deposit_amount: 3_000_000,
  });
}

describe("previewSettlement (same rule as settle_deposit)", () => {
  it("deposit pays debts, then damages; the rest is the refund", () => {
    expect(previewSettlement({ deposit: 3_000_000, openDebts: [1_000_000], damage: 500_000 })).toEqual({
      deposit: 3_000_000, debtOffset: 1_000_000, damage: 500_000, damageCovered: 500_000, refund: 1_500_000, damageUnpaid: 0,
    });
  });
  it("a short deposit stops at zero: no refund, debts stay open", () => {
    expect(previewSettlement({ deposit: 500_000, openDebts: [400_000, 300_000], damage: 0 })).toMatchObject({ debtOffset: 500_000, refund: 0 });
  });
  it("damage beyond the deposit stays owed", () => {
    expect(previewSettlement({ deposit: 1_000_000, openDebts: [], damage: 1_500_000 })).toMatchObject({
      damageCovered: 1_000_000, damageUnpaid: 500_000, refund: 0,
    });
  });
});

describe("handover mutations", () => {
  it("rejects bad input without calling the database", async () => {
    const db = new FakeDb();
    seed(db);
    const r = await saveHandoverReport(db.client(), OWNER, {
      contractId: C, kind: "move_out", items: [{ name: "Máy lạnh", quantity: 1, condition: "broken", damagedQuantity: 2 }],
    });
    expect(!r.ok && r.error.code).toBe("VALIDATION_ERROR");
    const s = await completeHandoverReport(db.client(), OWNER, { reportId: R, tenantSignedName: "Lê Thu", tenantSignaturePath: P1, ownerSignaturePath: P1 });
    expect(!s.ok && s.error.code).toBe("VALIDATION_ERROR");
    expect(db.rpcCalls).toHaveLength(0);
  });

  it("sends snake_case items to save_handover_report", async () => {
    const db = new FakeDb();
    seed(db);
    db.rpcHandlers.save_handover_report = () => ({ data: R });
    const r = await saveHandoverReport(db.client(), OWNER, {
      contractId: C, kind: "move_out",
      items: [{ assetId: null, name: "Máy lạnh", quantity: 1, condition: "broken", unitCompensationAmount: 500_000, damagedQuantity: 1, chargeAmount: 500_000 }],
    });
    expect(r).toEqual({ ok: true, data: { id: R } });
    expect(db.rpcCalls[0]).toEqual({
      fn: "save_handover_report",
      args: {
        p_contract_id: C, p_kind: "move_out", p_note: null,
        p_items: [{ asset_id: null, name: "Máy lạnh", quantity: 1, condition: "broken", unit_compensation_amount: 500_000, damaged_quantity: 1, charge_amount: 500_000, note: null, photo_paths: [] }],
      },
    });
  });

  it("never touches another owner's contract", async () => {
    const db = new FakeDb();
    seed(db, "owner-b");
    const r = await settleDeposit(db.client(), OWNER, { contractId: C, refundMethod: "cash" });
    expect(!r.ok && r.error.code).toBe("NOT_FOUND");
    const b = await getHandoverBundle(db.client(), OWNER, { contractId: C });
    expect(!b.ok && b.error.code).toBe("NOT_FOUND");
    expect(db.rpcCalls).toHaveLength(0);
  });

  it("maps business errors to Vietnamese messages", async () => {
    const db = new FakeDb();
    seed(db);
    db.rpcHandlers.settle_deposit = () => ({ error: { code: "P0001", message: "DRAFT_INVOICE_PENDING" } });
    const r = await settleDeposit(db.client(), OWNER, { contractId: C, refundMethod: "cash" });
    expect(!r.ok && r.error.code).toBe("CONFLICT");
    expect(!r.ok && r.error.message).toMatch(/nháp/);
  });

  it("bundles the contract, equipment, reports and open debts", async () => {
    const db = new FakeDb();
    seed(db);
    db.rows("room_assets").push({ id: "as-1", owner_id: OWNER, room_id: "room-1", name: "Máy lạnh", quantity: 1, condition: "good", compensation_amount: 500_000, sort_order: 0 });
    db.rows("handover_reports").push({ id: R, owner_id: OWNER, contract_id: C, kind: "move_in", status: "completed" });
    db.rows("handover_items").push({ id: "hi-1", owner_id: OWNER, report_id: R, name: "Máy lạnh", sort_order: 0 });
    db.rows("invoices").push(
      { id: "i-1", owner_id: OWNER, contract_id: C, invoice_no: "HD001", status: "overdue", due_date: "2026-11-05", total_amount: 1_000_000, paid_amount: 200_000 },
      { id: "i-2", owner_id: OWNER, contract_id: C, invoice_no: "HD002", status: "draft", due_date: null, total_amount: 900_000, paid_amount: 0 },
    );
    const r = await getHandoverBundle(db.client(), OWNER, { contractId: C });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.contract).toMatchObject({ contractNo: "HD-1", roomCode: "101", status: "terminated", depositAmount: 3_000_000, primaryTenantName: "Lê Thu" });
    expect(r.data.assets).toHaveLength(1);
    expect(r.data.moveIn?.items).toHaveLength(1);
    expect(r.data.moveOut).toBeNull();
    expect(r.data.openInvoices).toEqual([{ id: "i-1", invoiceNo: "HD001", dueDate: "2026-11-05", remaining: 800_000 }]);
    expect(r.data.draftInvoices).toBe(1);
  });

  it("reads as empty when the migration is not applied yet", async () => {
    const db = new FakeDb();
    seed(db);
    db.failNext = { table: "handover_reports", error: { code: "42P01", message: "relation does not exist" } };
    const r = await getHandoverBundle(db.client(), OWNER, { contractId: C });
    expect(r.ok && r.data).toMatchObject({ moveIn: null, moveOut: null, settlement: null, configured: false });
  });
});
