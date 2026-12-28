/** Date helpers. Storage is UTC; business dates and billing periods use Asia/Ho_Chi_Minh. */
export const VN_TIMEZONE = "Asia/Ho_Chi_Minh";

const dateFormatter = new Intl.DateTimeFormat("vi-VN", {
  timeZone: VN_TIMEZONE,
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});
const dateTimeFormatter = new Intl.DateTimeFormat("vi-VN", {
  timeZone: VN_TIMEZONE,
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

function parts(date: Date): { year: number; month: number; day: number } {
  const p = new Intl.DateTimeFormat("en-CA", {
    timeZone: VN_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const get = (t: string) => Number(p.find((x) => x.type === t)?.value);
  return { year: get("year"), month: get("month"), day: get("day") };
}

const pad = (n: number) => String(n).padStart(2, "0");

/** Today's date in Vietnam as "YYYY-MM-DD". */
export function todayVN(now: Date = new Date()): string {
  const { year, month, day } = parts(now);
  return `${year}-${pad(month)}-${pad(day)}`;
}

/** Billing period (first day of month, VN time) for an instant: "YYYY-MM-01". */
export function periodOf(now: Date = new Date()): string {
  const { year, month } = parts(now);
  return `${year}-${pad(month)}-01`;
}

/** Shift a "YYYY-MM-01" period by n months. */
export function addMonthsToPeriod(period: string, n: number): string {
  const [y, m] = period.split("-").map(Number) as [number, number];
  const total = y * 12 + (m - 1) + n;
  return `${Math.floor(total / 12)}-${pad((total % 12) + 1)}-01`;
}

/** Add days to a "YYYY-MM-DD" date (calendar math, timezone-free). */
export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Add n months to a "YYYY-MM-DD" date, clamped to the target month's last day (31/01 + 1 → 28/02 or 29/02). */
export function addMonthsToDate(date: string, months: number): string {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  const first = new Date(Date.UTC(y, m - 1 + months, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  first.setUTCDate(Math.min(d, last));
  return first.toISOString().slice(0, 10);
}

/**
 * Extend an INCLUSIVE contract end date by n months: the new term covers exactly n more months.
 * 30/06 + 6 → 31/12 (not 30/12), 28/02/2027 + 12 → 29/02/2028, 15/01 + 1 → 15/02.
 */
export function extendEndDate(endDate: string, months: number): string {
  return addDays(addMonthsToDate(addDays(endDate, 1), months), -1);
}

/** Whole days from a to b ("YYYY-MM-DD"). */
export function daysBetween(a: string, b: string): number {
  const ms = Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`);
  return Math.round(ms / 86_400_000);
}

export function daysInMonth(period: string): number {
  const [y, m] = period.split("-").map(Number) as [number, number];
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** "2026-12-01" → "Tháng 12/2026" */
export function formatPeriod(period: string): string {
  const [y, m] = period.split("-");
  return `Tháng ${Number(m)}/${y}`;
}

/** "Tháng 12/2026", or "Bổ sung tháng 12/2026" for a supplementary invoice (two invoices of one month must read differently). */
export function formatInvoicePeriod(invoice: { period: string; kind?: string }): string {
  const month = formatPeriod(invoice.period);
  return invoice.kind === "supplementary" ? `Bổ sung ${month.toLocaleLowerCase("vi-VN")}` : month;
}

/** "2026-12-01" → "T12/26" (chart axis) */
export function formatPeriodShort(period: string): string {
  const [y, m] = period.split("-");
  return `T${Number(m)}/${y?.slice(2)}`;
}

export function formatDate(value: string | Date): string {
  const d = typeof value === "string" ? new Date(value.length === 10 ? `${value}T00:00:00+07:00` : value) : value;
  return dateFormatter.format(d);
}

export function formatDateTime(value: string | Date): string {
  return dateTimeFormatter.format(typeof value === "string" ? new Date(value) : value);
}

/** "3 phút trước", "2 ngày trước" */
export function formatRelative(value: string | Date, now: Date = new Date()): string {
  const d = typeof value === "string" ? new Date(value) : value;
  const diff = Math.round((now.getTime() - d.getTime()) / 1000);
  if (diff < 60) return "vừa xong";
  if (diff < 3600) return `${Math.floor(diff / 60)} phút trước`;
  if (diff < 86400) return `${Math.floor(diff / 3600)} giờ trước`;
  if (diff < 86400 * 30) return `${Math.floor(diff / 86400)} ngày trước`;
  return formatDate(d);
}
