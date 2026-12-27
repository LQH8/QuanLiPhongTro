/**
 * Owner report (Báo cáo) — pure builders shared by the page, the CSV export route and the print view.
 * Same rules as the revenue chart: "Phát sinh" = non-void invoices by billing period; "Thực thu" = confirmed payments by
 * the Vietnam-time month they were received. The debt table lists, per room, what is still owed today on open invoices.
 * No I/O here: callers load owner-scoped rows through SmartHostDataSource (ownerId from the server session).
 */
import type { ExpenseListItem, InvoiceListItem, PaymentListItem, RevenuePoint, RoomListItem } from "@smarthost/types";
import { addMonthsToPeriod, formatPeriod, periodOf, todayVN } from "@smarthost/shared";

const OPEN = new Set(["issued", "partially_paid", "overdue"]);

/** Drop leading months with nothing issued and nothing collected — the report starts at the first month with data. */
export function trimLeadingEmpty<T extends Pick<RevenuePoint, "invoicedAmount" | "collectedAmount"> & { expenseAmount?: number }>(series: T[]): T[] {
  const first = series.findIndex((p) => p.invoicedAmount > 0 || p.collectedAmount > 0 || (p.expenseAmount ?? 0) > 0);
  return first < 0 ? [] : series.slice(first);
}

/** Costs per billing month ("YYYY-MM-01"). */
export function expensesByPeriod(expenses: ReadonlyArray<Pick<ExpenseListItem, "date" | "amount">>): Map<string, number> {
  const out = new Map<string, number>();
  for (const e of expenses) {
    const k = monthToPeriod(periodToMonth(e.date));
    out.set(k, (out.get(k) ?? 0) + e.amount);
  }
  return out;
}

/** "2026-03" → "2026-03-01" */
export const monthToPeriod = (month: string) => `${month}-01`;
/** "2026-03-01" → "2026-03" */
export const periodToMonth = (period: string) => period.slice(0, 7);

/** Inclusive list of periods between two months. */
export function periodsBetween(fromPeriod: string, toPeriod: string): string[] {
  const out: string[] = [];
  for (let p = fromPeriod; p <= toPeriod && out.length < 36; p = addMonthsToPeriod(p, 1)) out.push(p);
  return out;
}

/** Default export window: the same months the page shows (last `months`, ending with the current month). */
export function defaultExportRange(months: number, now: Date = new Date()): { from: string; to: string } {
  const to = periodOf(now);
  return { from: periodToMonth(addMonthsToPeriod(to, -(months - 1))), to: periodToMonth(to) };
}

export interface ReportMonth {
  period: string;
  invoicedAmount: number;
  collectedAmount: number;
  /** collected / invoiced, null when nothing was invoiced */
  rate: number | null;
  expenseAmount: number;
  /** Lãi / lỗ = thực thu − chi phí */
  profitAmount: number;
}

export interface RoomDebt {
  roomId: string;
  roomCode: string;
  propertyName: string;
  buildingName: string;
  tenantName: string;
  openInvoices: number;
  overdueInvoices: number;
  oldestPeriod: string;
  outstandingAmount: number;
}

export interface OwnerReport {
  fromPeriod: string;
  toPeriod: string;
  propertyName: string | null;
  months: ReportMonth[];
  totals: { invoicedAmount: number; collectedAmount: number; expenseAmount: number; profitAmount: number; outstandingAmount: number };
  debts: RoomDebt[];
}

export function buildOwnerReport(args: {
  invoices: InvoiceListItem[];
  payments: PaymentListItem[];
  rooms: RoomListItem[];
  /** costs shared by every khu trọ (propertyId null) only count in the "all" report */
  expenses?: ExpenseListItem[];
  fromPeriod: string;
  toPeriod: string;
  propertyId?: string;
}): OwnerReport {
  const { fromPeriod, toPeriod, propertyId } = args;
  const roomById = new Map(args.rooms.map((r) => [r.id, r]));
  const inScope = (roomId: string) => !propertyId || roomById.get(roomId)?.property_id === propertyId;
  const invoices = args.invoices.filter((i) => i.status !== "void" && i.status !== "draft" && inScope(i.room_id));
  const invoiceById = new Map(args.invoices.map((i) => [i.id, i]));

  const periods = periodsBetween(fromPeriod, toPeriod);
  const invoiced = new Map<string, number>();
  for (const i of invoices) if (i.period >= fromPeriod && i.period <= toPeriod) invoiced.set(i.period, (invoiced.get(i.period) ?? 0) + i.total_amount);
  const collected = new Map<string, number>();
  for (const p of args.payments) {
    if (p.status !== "confirmed") continue;
    const inv = invoiceById.get(p.invoice_id);
    if (!inv || !inScope(inv.room_id)) continue;
    const k = periodOf(new Date(p.paid_at));
    if (k >= fromPeriod && k <= toPeriod) collected.set(k, (collected.get(k) ?? 0) + p.amount);
  }
  const spent = expensesByPeriod((args.expenses ?? []).filter((e) => !propertyId || e.propertyId === propertyId));
  const months = trimLeadingEmpty(
    periods.map((period) => {
      const inv = invoiced.get(period) ?? 0;
      const col = collected.get(period) ?? 0;
      const exp = spent.get(period) ?? 0;
      return { period, invoicedAmount: inv, collectedAmount: col, rate: inv > 0 ? col / inv : null, expenseAmount: exp, profitAmount: col - exp };
    }),
  );

  // debts: open invoices up to the end of the window, grouped per room, biggest debt first
  const today = todayVN();
  const byRoom = new Map<string, RoomDebt>();
  for (const i of invoices) {
    if (!OPEN.has(i.status) || i.outstandingAmount <= 0 || i.period > toPeriod) continue;
    const room = roomById.get(i.room_id);
    const d = byRoom.get(i.room_id) ?? {
      roomId: i.room_id,
      roomCode: i.roomCode,
      propertyName: room?.propertyName ?? i.propertyName,
      buildingName: room?.buildingName ?? "",
      tenantName: i.tenantName,
      openInvoices: 0,
      overdueInvoices: 0,
      oldestPeriod: i.period,
      outstandingAmount: 0,
    };
    d.openInvoices += 1;
    if (i.status === "overdue" || (i.due_date !== null && i.due_date < today)) d.overdueInvoices += 1;
    if (i.period < d.oldestPeriod) d.oldestPeriod = i.period;
    d.outstandingAmount += i.outstandingAmount;
    byRoom.set(i.room_id, d);
  }
  const debts = [...byRoom.values()].sort((a, b) => b.outstandingAmount - a.outstandingAmount || a.roomCode.localeCompare(b.roomCode, "vi"));

  return {
    fromPeriod,
    toPeriod,
    propertyName: propertyId ? (args.rooms.find((r) => r.property_id === propertyId)?.propertyName ?? null) : null,
    months,
    totals: {
      invoicedAmount: months.reduce((s, m) => s + m.invoicedAmount, 0),
      collectedAmount: months.reduce((s, m) => s + m.collectedAmount, 0),
      expenseAmount: months.reduce((s, m) => s + m.expenseAmount, 0),
      profitAmount: months.reduce((s, m) => s + m.profitAmount, 0),
      outstandingAmount: debts.reduce((s, d) => s + d.outstandingAmount, 0),
    },
    debts,
  };
}

// ── CSV ─────────────────────────────────────────────────────────────────────
/** UTF-8 byte-order mark: makes Excel open the file as UTF-8 (Vietnamese diacritics intact). */
export const CSV_BOM = "﻿";

/**
 * One CSV cell (RFC 4180). Numbers stay raw integers (VND, no thousands separator) so spreadsheets can sum them.
 * Text starting with = + - @ (or tab/CR) is prefixed with ' to stop formula injection when opened in Excel.
 */
export function csvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : "";
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n;]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function toCsv(rows: ReadonlyArray<ReadonlyArray<string | number | null | undefined>>): string {
  return CSV_BOM + rows.map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

export function reportCsvRows(report: OwnerReport, opts: { generatedAt: string; demo: boolean }): Array<Array<string | number | null>> {
  const rows: Array<Array<string | number | null>> = [];
  if (opts.demo) rows.push(["DỮ LIỆU MẪU (bản demo) — không phải số liệu thật"]);
  rows.push(["Báo cáo doanh thu Homi"]);
  rows.push(["Khoảng thời gian", `${formatPeriod(report.fromPeriod)} – ${formatPeriod(report.toPeriod)}`]);
  rows.push(["Khu trọ", report.propertyName ?? "Tất cả khu trọ"]);
  rows.push(["Xuất lúc", opts.generatedAt]);
  rows.push(["Đơn vị tiền", "đồng (VND)"]);
  rows.push([]);
  rows.push(["Kỳ", "Phát sinh", "Thực thu", "Tỷ lệ thu (%)", "Chi phí", "Lãi / lỗ"]);
  for (const m of report.months) {
    rows.push([formatPeriod(m.period), m.invoicedAmount, m.collectedAmount, m.rate === null ? null : Math.round(m.rate * 1000) / 10, m.expenseAmount, m.profitAmount]);
  }
  rows.push(["Tổng", report.totals.invoicedAmount, report.totals.collectedAmount, report.totals.invoicedAmount ? Math.round((report.totals.collectedAmount / report.totals.invoicedAmount) * 1000) / 10 : null, report.totals.expenseAmount, report.totals.profitAmount]);
  if (report.propertyName) rows.push(["Chi phí dùng chung cho mọi khu trọ không nằm trong bảng này"]);
  rows.push([]);
  rows.push(["Công nợ theo phòng"]);
  rows.push(["Khu trọ", "Tòa", "Phòng", "Người thuê", "Số hóa đơn còn nợ", "Quá hạn", "Kỳ nợ cũ nhất", "Còn nợ"]);
  for (const d of report.debts) {
    rows.push([d.propertyName, d.buildingName, d.roomCode, d.tenantName, d.openInvoices, d.overdueInvoices, formatPeriod(d.oldestPeriod), d.outstandingAmount]);
  }
  rows.push(["Tổng công nợ", null, null, null, report.debts.reduce((s, d) => s + d.openInvoices, 0), report.debts.reduce((s, d) => s + d.overdueInvoices, 0), null, report.totals.outstandingAmount]);
  return rows;
}

/** ASCII file name (no diacritics) — safe in Content-Disposition everywhere. */
export function reportFileName(report: Pick<OwnerReport, "fromPeriod" | "toPeriod">): string {
  return `homi-bao-cao-${periodToMonth(report.fromPeriod)}_${periodToMonth(report.toPeriod)}.csv`;
}
