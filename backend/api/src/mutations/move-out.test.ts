import { describe, expect, it } from "vitest";
import { FakeDb } from "../testing/fake-supabase";
import { addContractTenant, endContractTenant, moveOutInfo, roomMeters, settleMoveOut, transferContract } from "./move-out";

const C = "55555555-5555-4555-8555-555555555555";
const T = "66666666-6666-4666-8666-666666666666";

function seed(db: FakeDb, owner = "owner-a") {
  db.rows("rooms").push({ id: "room-1", owner_id: owner, property_id: "p1", code: "101" });
  db.rows("rental_contracts").push({
    id: C, owner_id: owner, room_id: "room-1", contract_no: "HD-1", status: "active", primary_tenant_id: T,
    start_date: "2026-01-01", end_date: "2026-12-31", rent_amount: 3_100_000, deposit_amount: 3_000_000,
  });
}

describe("move-out settlement", () => {
  it("terminates with the move-out values, bills the final month and estimates the deposit balance", async () => {
    const db = new FakeDb();
    seed(db);
    db.rows("invoices").push({ id: "inv-11", owner_id: "owner-a", contract_id: C, period: "2026-11-01", status: "partially_paid", total_amount: 3_500_000, paid_amount: 3_000_000 });
    db.rpcHandlers.terminate_rental_contract = (args) => {
      const row = db.rows("rental_contracts").find((r) => r.id === args.p_contract_id)!;
      Object.assign(row, { status: "terminated", end_date: args.p_terminated_on });
      return { data: args.p_contract_id };
    };
    db.rpcHandlers.create_invoice_with_items = (args) => {
      const items = args.p_items as Array<{ amount: number }>;
      const total = items.reduce((s, i) => s + i.amount, 0);
      db.rows("invoices").push({ id: "inv-12", owner_id: "owner-a", contract_id: C, period: args.p_period, status: "draft", total_amount: total, paid_amount: 0 });
      return { data: { created: true, invoice_id: "inv-12" } };
    };
    const r = await settleMoveOut(db.client(), "owner-a", {
      contractId: C,
      terminatedOn: "2026-12-15",
      reason: "Khách chuyển đi",
      finalReadings: [{ utilityType: "electricity", value: 1250 }],
    });
    expect(db.rpcCalls[0]).toEqual({
      fn: "terminate_rental_contract",
      args: { p_contract_id: C, p_terminated_on: "2026-12-15", p_reason: "Khách chuyển đi", p_final_readings: [{ utility_type: "electricity", value: 1250 }] },
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    // 15/31 of 3.1M = 1.5M rent; owed = 500k left on November + 1.5M final
    expect(r.data.finalInvoice).toMatchObject({ id: "inv-12", created: true, totalAmount: 1_500_000, status: "draft" });
    expect(r.data).toMatchObject({ endDate: "2026-12-15", depositAmount: 3_000_000, owedAmount: 2_000_000, balance: 1_000_000, finalInvoiceError: null });
  });

  it("never touches another owner's contract", async () => {
    const db = new FakeDb();
    seed(db, "owner-b");
    const r = await settleMoveOut(db.client(), "owner-a", { contractId: C, terminatedOn: "2026-12-15", reason: "Khách chuyển đi" });
    expect(!r.ok && r.error.code).toBe("NOT_FOUND");
    const info = await moveOutInfo(db.client(), "owner-a", { contractId: C });
    expect(!info.ok && info.error.code).toBe("NOT_FOUND");
    const add = await addContractTenant(db.client(), "owner-a", { contractId: C, tenantId: T, date: "2026-12-01" });
    expect(!add.ok && add.error.code).toBe("NOT_FOUND");
    expect(db.rpcCalls).toHaveLength(0);
  });

  it("rejects the same meter twice and maps co-tenant business errors", async () => {
    const db = new FakeDb();
    seed(db);
    const twice = await settleMoveOut(db.client(), "owner-a", {
      contractId: C, terminatedOn: "2026-12-15", reason: "Khách chuyển đi",
      finalReadings: [{ utilityType: "water", value: 1 }, { utilityType: "water", value: 2 }],
    });
    expect(!twice.ok && twice.error.code).toBe("VALIDATION_ERROR");
    db.rpcHandlers.end_contract_tenant = () => ({ error: { code: "P0001", message: "PRIMARY_TENANT_LOCKED" } });
    const holder = await endContractTenant(db.client(), "owner-a", { contractId: C, tenantId: T, date: "2026-12-10" });
    expect(!holder.ok && holder.error.message).toContain("chấm dứt hợp đồng");
    expect(db.rpcCalls).toEqual([{ fn: "end_contract_tenant", args: { p_contract_id: C, p_tenant_id: T, p_left_on: "2026-12-10" } }]);
  });

  it("shows the latest meter value and the open debt", async () => {
    const db = new FakeDb();
    seed(db);
    db.rows("contract_tenants").push({ owner_id: "owner-a", contract_id: C, tenant_id: T, is_primary: true, joined_at: "2026-01-01", left_at: null });
    db.rows("tenants").push({ id: T, owner_id: "owner-a", full_name: "Nguyễn An", phone: "0900000001" });
    db.rows("utility_readings").push(
      { id: "a", owner_id: "owner-a", room_id: "room-1", utility_type: "electricity", period: "2026-10-01", current_value: 1100 },
      { id: "b", owner_id: "owner-a", room_id: "room-1", utility_type: "electricity", period: "2026-11-01", current_value: 1200 },
    );
    db.rows("invoices").push({ id: "i", owner_id: "owner-a", contract_id: C, period: "2026-11-01", status: "overdue", total_amount: 3_500_000, paid_amount: 0 });
    const r = await moveOutInfo(db.client(), "owner-a", { contractId: C });
    expect(r.ok && r.data).toMatchObject({
      roomCode: "101",
      depositAmount: 3_000_000,
      lastReadings: { electricity: { period: "2026-11-01", value: 1200 } },
      open: { count: 1, amount: 3_500_000 },
      occupants: [{ fullName: "Nguyễn An", isPrimary: true }],
    });
  });
});

describe("moving to another room", () => {
  const N = "77777777-7777-4777-8777-777777777777";
  const ROOM2 = "88888888-8888-4888-8888-888888888888";
  const input = {
    contractId: C, newRoomId: ROOM2, movedOn: "2026-12-16", endDate: "2027-12-15", rentAmount: 3_500_000, depositAmount: 3_500_000,
    finalReadings: [{ utilityType: "electricity" as const, value: 1250 }],
    startReadings: [{ utilityType: "water" as const, value: 40 }],
  };
  const ready = (owner = "owner-a") => {
    const db = new FakeDb();
    seed(db);
    db.rows("rooms").push({ id: ROOM2, owner_id: owner, property_id: "p1", code: "202" });
    db.rpcHandlers.transfer_rental_contract = (args) => {
      Object.assign(db.rows("rental_contracts")[0]!, { status: "terminated", end_date: "2026-12-15" });
      db.rows("rental_contracts").push({ id: N, owner_id: "owner-a", room_id: args.p_new_room_id, contract_no: "HD-2", status: "active", start_date: args.p_moved_on });
      return { data: N };
    };
    return db;
  };

  it("sends the move once, then bills the old room up to the day before", async () => {
    const db = ready();
    db.rpcHandlers.create_invoice_with_items = (args) => {
      const total = (args.p_items as Array<{ amount: number }>).reduce((s, i) => s + i.amount, 0);
      db.rows("invoices").push({ id: "inv-12", owner_id: "owner-a", contract_id: C, period: args.p_period, status: "draft", total_amount: total, paid_amount: 0 });
      return { data: { created: true, invoice_id: "inv-12" } };
    };
    const r = await transferContract(db.client(), "owner-a", input);
    expect(db.rpcCalls[0]).toEqual({
      fn: "transfer_rental_contract",
      args: {
        p_contract_id: C, p_new_room_id: ROOM2, p_moved_on: "2026-12-16", p_end_date: "2027-12-15", p_rent_amount: 3_500_000, p_deposit_amount: 3_500_000,
        p_final_readings: [{ utility_type: "electricity", value: 1250 }], p_start_readings: [{ utility_type: "water", value: 40 }],
      },
    });
    expect(r.ok && r.data).toMatchObject({
      newContractId: N, newContractNo: "HD-2", newRoomCode: "202", carriedDeposit: 3_000_000, extraDeposit: 500_000, oldError: null,
      old: { finalInvoice: { id: "inv-12", totalAmount: 1_500_000 } },
    });
  });

  it("a bill that fails is reported next to the finished move", async () => {
    const db = ready();
    const r = await transferContract(db.client(), "owner-a", input);
    expect(r.ok && r.data.newContractId).toBe(N);
    expect(r.ok && (r.data.oldError ?? r.data.old?.finalInvoiceError)).toBeTruthy();
  });

  it("refuses another landlord's room and explains database refusals", async () => {
    const foreign = ready("owner-b");
    const r = await transferContract(foreign.client(), "owner-a", input);
    expect(!r.ok && r.error.code).toBe("NOT_FOUND");
    expect(foreign.rpcCalls).toHaveLength(0);
    const db = ready();
    db.rpcHandlers.transfer_rental_contract = () => ({ error: { code: "P0001", message: "DEPOSIT_BELOW_CARRIED" } });
    const low = await transferContract(db.client(), "owner-a", input);
    expect(!low.ok && low.error.message).toMatch(/cọc/);
  });

  it("suggests what the new room's meters show, ignoring readings after the move-in day", async () => {
    const db = ready();
    db.rows("utility_readings").push(
      { id: "a", owner_id: "owner-a", room_id: ROOM2, utility_type: "electricity", period: "2026-11-01", current_value: 900, meter_reset: false },
      { id: "b", owner_id: "owner-a", room_id: ROOM2, utility_type: "electricity", period: "2026-12-01", current_value: 990, meter_reset: false },
    );
    db.rows("meter_handovers").push({ id: "h", owner_id: "owner-a", contract_id: "x", room_id: ROOM2, utility_type: "electricity", kind: "move_out", reading_value: 930, read_on: "2026-11-20", created_at: "2026-11-20" });
    const r = await roomMeters(db.client(), "owner-a", { roomId: ROOM2, movedInOn: "2026-12-16" });
    expect(r.ok && r.data).toEqual({ electricity: 930 });
  });
});
