/**
 * Payment reminder text the owner pastes into Zalo / SMS. Pure (no I/O, nothing is sent by Homi), shared by every
 * screen with a "Nhắc" button (web dashboard, invoice list, mobile).
 *
 * Shape (one idea per line so it reads well in a chat bubble):
 *   Chào anh/chị Nguyễn Văn An,
 *   Phòng P101 còn 3.250.000 ₫ tiền phòng tháng 12/2026 (hóa đơn HD2612-0001), hạn đóng 05/12/2026 (đã quá hạn 3 ngày).
 *   Chuyển khoản: Vietcombank (VCB) · STK 0123456789 · NGUYEN VAN CHU
 *   Nội dung chuyển khoản: SHAB12CD34
 *   Cảm ơn anh/chị!
 * Lines whose data is missing (no due date, no bank account, no payment code) are left out.
 */
import { formatDate } from "./dates";
import { formatVND } from "./money";

export interface ReminderBankInfo {
  bankName?: string | null;
  bankCode?: string | null;
  accountNumber: string;
  accountName?: string | null;
}

export interface PaymentReminderInput {
  tenantName: string;
  roomCode: string;
  /** amount still owed, whole VND */
  amount: number;
  /** ISO date (YYYY-MM-DD) or timestamp */
  dueDate?: string | null;
  /** billing period YYYY-MM-01 */
  period?: string | null;
  invoiceNo?: string | null;
  /** days past the due date (0 / undefined = not late) */
  daysLate?: number | null;
  /** transfer content that lets the bank webhook match the payment */
  paymentCode?: string | null;
  bank?: ReminderBankInfo | null;
}

function periodWords(period: string): string | null {
  const m = /^(\d{4})-(\d{2})/.exec(period);
  return m ? `tháng ${Number(m[2])}/${m[1]}` : null;
}

function bankLine(b: ReminderBankInfo): string | null {
  const number = b.accountNumber.trim();
  if (!number) return null;
  const name = b.bankName?.trim();
  const code = b.bankCode?.trim();
  const bank = name && code && name !== code ? `${name} (${code})` : (name || code || "");
  const parts = [bank, `STK ${number}`, b.accountName?.trim()].filter(Boolean);
  return `Chuyển khoản: ${parts.join(" · ")}`;
}

export function buildPaymentReminder(i: PaymentReminderInput): string {
  const name = i.tenantName.trim();
  const what = i.period ? periodWords(i.period) : null;
  const invoice = i.invoiceNo?.trim() ? ` (hóa đơn ${i.invoiceNo.trim()})` : "";
  const late = i.daysLate && i.daysLate > 0 ? ` (đã quá hạn ${i.daysLate} ngày)` : "";
  const due = i.dueDate ? `, hạn đóng ${formatDate(i.dueDate)}${late}` : late;

  const lines = [
    name ? `Chào anh/chị ${name},` : "Chào anh/chị,",
    `Phòng ${i.roomCode} còn ${formatVND(i.amount)} tiền phòng${what ? ` ${what}` : ""}${invoice}${due}.`,
  ];
  const bank = i.bank ? bankLine(i.bank) : null;
  if (bank) lines.push(bank);
  if (i.paymentCode?.trim()) lines.push(`Nội dung chuyển khoản: ${i.paymentCode.trim()}`);
  lines.push("Cảm ơn anh/chị!");
  return lines.join("\n");
}
