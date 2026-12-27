import { describe, expect, it } from "vitest";
import type { Expense, MaintenanceRequest } from "@smarthost/types";
import { FakeDb } from "./testing/fake-supabase";
import { expenseItems } from "./expense-items";
import { recordExpense, voidExpense } from "./mutations/expenses";

const OWNER = "11111111-1111-4111-8111-111111111111";
const ID = "22222222-2222-4222-8222-222222222222";
const typed = (over: Partial<Expense>) => ({ id: "e1", property_id: null, category: "other", amount: 100, spent_on: "2026-12-05", note: null, voided_at: null, ...over }) as Expense;
const repair = (over: Partial<MaintenanceRequest>) => ({ id: "m1", room_id: "r1", title: "Khóa hỏng", status: "resolved", cost_amount: 300, resolved_at: "2026-11-30T18:00:00Z", updated_at: "2026-12-09T00:00:00Z", ...over }) as MaintenanceRequest;
const list = (t: Expense[], m: MaintenanceRequest[]) =>
  expenseItems({ typed: t, repairs: m, rooms: [{ id: "r1", code: "101", property_id: "p1" }], properties: [{ id: "p1", name: "Khu A" }], from: "2026-12-01", to: "2026-12-31" });

describe("expenseItems", () => {
  it("adds finished repairs on the Vietnam day they were finished", () => {
    expect(list([typed({})], [repair({})]).map((e) => [e.source, e.date, e.amount, e.propertyName, e.roomCode])).toEqual([
      ["expense", "2026-12-05", 100, null, null],
      ["repair", "2026-12-01", 300, "Khu A", "101"],
    ]);
  });

  it("leaves out voided costs, repairs that are open or free, and other months", () => {
    expect(list([typed({ voided_at: "2026-12-06T00:00:00Z" }), typed({ spent_on: "2026-11-30" })], [repair({ status: "in_progress" }), repair({ cost_amount: 0 }), repair({ resolved_at: "2026-11-30T10:00:00Z" })])).toEqual([]);
  });
});

describe("record / void an expense", () => {
  const input = (over = {}) => ({ id: ID, propertyId: null, category: "salary" as const, amount: 5_000_000, spentOn: "2026-12-01", note: " tháng 12 ", ...over });

  it("the landlord comes from the session, not from the form", async () => {
    const db = new FakeDb();
    db.rpcHandlers.record_expense = () => ({ data: ID });
    expect(await recordExpense(db.client(), OWNER, input({ ownerId: ID }) as never)).toEqual({ ok: true, data: { id: ID } });
    expect(db.rpcCalls[0]!.args).toEqual({ p_id: ID, p_owner_id: OWNER, p_property_id: null, p_category: "salary", p_amount: 5_000_000, p_spent_on: "2026-12-01", p_note: "tháng 12" });
  });

  it("a zero amount, a future day, an unknown category or an empty reason never reaches the database", async () => {
    const db = new FakeDb();
    for (const over of [{ amount: 0 }, { spentOn: "2099-01-01" }, { category: "deposit" }]) {
      expect(await recordExpense(db.client(), OWNER, input(over) as never)).toMatchObject({ ok: false, error: { code: "VALIDATION_ERROR" } });
    }
    expect(await voidExpense(db.client(), { expenseId: ID, reason: "  " })).toMatchObject({ ok: false, error: { code: "VALIDATION_ERROR" } });
    expect(db.rpcCalls).toEqual([]);
  });
});
