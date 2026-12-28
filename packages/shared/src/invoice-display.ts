/**
 * Invoice status as the user should SEE it right now.
 *
 * The stored status only becomes `overdue` when the daily job `mark_overdue_invoices()` runs
 * (`status in ('issued','partially_paid') and due_date < today_vn()`). Between the due date and that run — or in demo
 * data that is never touched by the job — the row still says `issued`/`partially_paid`, and a screen that shows the raw
 * status would say "Chờ thanh toán" right next to "quá hạn 2 ngày". Every screen derives the badge from here instead,
 * with exactly the same rule as the job (business day in Asia/Ho_Chi_Minh), so web, portal and mobile agree.
 * Display only — never write this back; the DB job owns the stored status.
 */
import type { Invoice, InvoiceStatus } from "@smarthost/types";
import { daysBetween, todayVN } from "./dates";
import { INVOICE_STATUS, type StatusTone } from "./status";

const CAN_GO_OVERDUE: ReadonlySet<InvoiceStatus> = new Set(["issued", "partially_paid", "overdue"]);

/** Whole days from today (VN) to the due date: positive = days left, 0 = due today, negative = days late. */
export function invoiceDaysToDue(dueDate: string | null | undefined, now: Date = new Date()): number | null {
  return dueDate ? daysBetween(todayVN(now), dueDate) : null;
}

export interface InvoiceDisplayStatus {
  /** Effective status (stored status, or `overdue` once the due date has passed for an unpaid invoice). */
  status: InvoiceStatus;
  label: string;
  tone: StatusTone;
  /** Days past the due date (0 when not overdue). */
  overdueDays: number;
}

export function displayInvoiceStatus(
  invoice: Pick<Invoice, "status" | "due_date"> & Partial<Pick<Invoice, "total_amount" | "paid_amount">>,
  now: Date = new Date(),
): InvoiceDisplayStatus {
  const days = invoiceDaysToDue(invoice.due_date, now);
  // nothing left to pay (e.g. a 0 đ invoice) is never late — same rule as mark_overdue_invoices()
  const settled =
    invoice.total_amount !== undefined && invoice.paid_amount !== undefined && Number(invoice.total_amount) <= Number(invoice.paid_amount);
  const late = days !== null && days < 0 && CAN_GO_OVERDUE.has(invoice.status) && !settled;
  const status: InvoiceStatus = late ? "overdue" : invoice.status;
  return { status, ...INVOICE_STATUS[status], overdueDays: late ? -days : 0 };
}
