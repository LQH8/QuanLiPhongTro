import type { Expense, ExpenseListItem, MaintenanceRequest, Property, Room } from "@smarthost/types";
import { todayVN } from "@smarthost/shared";

/** Typed costs + finished repairs with a cost (dated by the Vietnam day they were finished), newest first. */
export function expenseItems(args: {
  typed: Expense[];
  repairs: MaintenanceRequest[];
  rooms: Pick<Room, "id" | "code" | "property_id">[];
  properties: Pick<Property, "id" | "name">[];
  from: string;
  to: string;
}): ExpenseListItem[] {
  const room = new Map(args.rooms.map((r) => [r.id, r]));
  const property = new Map(args.properties.map((p) => [p.id, p.name]));
  const rows: ExpenseListItem[] = args.typed
    .filter((e) => !e.voided_at)
    .map((e) => ({
      id: e.id,
      source: "expense",
      date: e.spent_on,
      propertyId: e.property_id,
      propertyName: e.property_id ? (property.get(e.property_id) ?? null) : null,
      roomCode: null,
      category: e.category,
      amount: Number(e.amount),
      note: e.note,
    }));
  for (const m of args.repairs) {
    const amount = Number(m.cost_amount ?? 0);
    if (amount <= 0 || (m.status !== "resolved" && m.status !== "closed")) continue;
    const r = room.get(m.room_id);
    rows.push({
      id: m.id,
      source: "repair",
      date: todayVN(new Date(m.resolved_at ?? m.updated_at)),
      propertyId: r?.property_id ?? null,
      propertyName: r ? (property.get(r.property_id) ?? null) : null,
      roomCode: r?.code ?? null,
      category: "repair",
      amount,
      note: m.title,
    });
  }
  return rows.filter((r) => r.date >= args.from && r.date <= args.to).sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
}
