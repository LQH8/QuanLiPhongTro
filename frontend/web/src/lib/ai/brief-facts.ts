import { addMonthsToPeriod, BASELINE_MONTHS, displayInvoiceStatus, formatDate, formatVND, periodAnomalies, periodOf, todayVN } from "@smarthost/shared";
import type { SmartHostDataSource } from "@smarthost/types";
import { residenceDue } from "@/lib/residence";
import type { BriefFacts } from "./morning-brief";

const OPEN = new Set(["issued", "partially_paid", "overdue"]);

/** The same counts as "Việc hôm nay" on the dashboard, reduced to room codes and totals. */
export async function loadBriefFacts(ds: SmartHostDataSource, ownerId: string, now = new Date()): Promise<BriefFacts> {
  const period = periodOf(now);
  const [readings, history, invoices, rooms, contracts, repairs, tenants, overview] = await Promise.all([
    ds.listUtilityReadings(ownerId, { period }),
    ds.listReadingsBetween(ownerId, addMonthsToPeriod(period, -BASELINE_MONTHS), addMonthsToPeriod(period, -1)),
    ds.listInvoices(ownerId),
    ds.listRooms(ownerId),
    ds.listContracts(ownerId, { status: "active" }),
    ds.listMaintenanceRequests(ownerId),
    ds.listTenants(ownerId),
    ds.getOwnerOverview(ownerId),
  ]);
  const occupied = new Set(rooms.filter((r) => r.status === "occupied").map((r) => r.id));
  const read = new Set(readings.filter((r) => r.utility_type === "electricity").map((r) => r.room_id));
  const overdue = invoices
    .filter((i) => OPEN.has(i.status))
    .map((i) => ({ ...i, shown: displayInvoiceStatus(i, now) }))
    .filter((i) => i.shown.status === "overdue")
    .sort((a, b) => b.shown.overdueDays - a.shown.overdueDays);
  const expiring = [...contracts].filter((c) => c.daysUntilEnd >= 0 && c.daysUntilEnd <= 30).sort((a, b) => a.daysUntilEnd - b.daysUntilEnd);
  const vacant = rooms.filter((r) => r.status === "vacant");
  const residence = residenceDue(tenants, contracts, todayVN(now));
  return {
    date: formatDate(todayVN(now)),
    overdue: {
      count: overdue.length,
      total: formatVND(overdue.reduce((s, i) => s + i.outstandingAmount, 0)),
      rooms: overdue.slice(0, 3).map((i) => ({ room: i.roomCode, amount: formatVND(i.outstandingAmount), days: i.shown.overdueDays })),
    },
    toRead: Math.max(overview.occupiedRooms - read.size, 0),
    oddMeters: periodAnomalies({ readings, history, period, occupiedRoomIds: occupied }).size,
    expiring: { count: overview.expiringContracts, rooms: expiring.slice(0, 3).map((c) => ({ room: c.roomCode, until: formatDate(c.end_date) })) },
    newRepairs: repairs.filter((m) => m.status === "open").length,
    vacant: { count: vacant.length, rooms: vacant.slice(0, 5).map((r) => r.code) },
    residence: residence.unregistered.length + residence.expiring.length,
  };
}
