import "server-only";
import type { SmartHostDataSource } from "@smarthost/types";
import { reportExportSchema } from "@smarthost/schemas";
import { addDays, addMonthsToPeriod } from "@smarthost/shared";
import { buildOwnerReport, monthToPeriod, type OwnerReport } from "./reports";

export type ReportLoad =
  | { ok: true; report: OwnerReport; properties: Array<{ id: string; name: string }> }
  | { ok: false; code: "VALIDATION_ERROR" | "NOT_FOUND"; message: string };

/**
 * Loads the report for export/print. `ownerId` MUST come from the server session; every read goes through the
 * owner-scoped data source (RLS in Supabase mode). A property id that is not this owner's → NOT_FOUND.
 */
export async function loadOwnerReport(ds: SmartHostDataSource, ownerId: string, query: { from?: string; to?: string; property?: string }): Promise<ReportLoad> {
  const parsed = reportExportSchema.safeParse({ from: query.from, to: query.to, propertyId: query.property || undefined });
  if (!parsed.success) return { ok: false, code: "VALIDATION_ERROR", message: parsed.error.issues[0]?.message ?? "Tham số không hợp lệ." };
  const fromPeriod = monthToPeriod(parsed.data.from);
  const toPeriod = monthToPeriod(parsed.data.to);
  const lastDay = addDays(addMonthsToPeriod(toPeriod, 1), -1);
  const [properties, rooms, invoices, payments, expenses] = await Promise.all([
    ds.listProperties(ownerId),
    // archived ("Ngừng sử dụng") rooms still own their invoices — keep them in scope so per-khu totals match "all"
    Promise.all([ds.listRooms(ownerId), ds.listRooms(ownerId, { archived: true })]).then(([inUse, archived]) => [...inUse, ...archived]),
    ds.listInvoices(ownerId),
    ds.listPayments(ownerId, { from: fromPeriod, to: lastDay }),
    ds.listExpenses(ownerId, { from: fromPeriod, to: lastDay }),
  ]);
  const propertyId = parsed.data.propertyId;
  if (propertyId && !properties.some((p) => p.id === propertyId)) return { ok: false, code: "NOT_FOUND", message: "Không tìm thấy khu trọ." };
  const report = buildOwnerReport({ invoices, payments, rooms, expenses, fromPeriod, toPeriod, propertyId });
  if (propertyId) report.propertyName = properties.find((p) => p.id === propertyId)?.name ?? report.propertyName;
  return { ok: true, report, properties: properties.map((p) => ({ id: p.id, name: p.name })) };
}
