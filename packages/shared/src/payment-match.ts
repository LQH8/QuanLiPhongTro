/**
 * Suggestions for manual matching of a bank transfer to an open invoice (UI hint only — the owner confirms, and the
 * database re-checks everything in match_webhook_event). Pure, no I/O; works on web and mobile.
 */
import { extractPaymentCode } from "./payment-code";

export interface MatchCandidate {
  id: string;
  invoiceNo: string;
  paymentCode: string;
  roomCode: string;
  tenantName: string;
  period: string;
  totalAmount: number;
  outstandingAmount: number;
}

export type MatchReason = "code" | "exact_amount" | "total_amount" | "room" | "tenant";

export const MATCH_REASON_LABEL: Record<MatchReason, string> = {
  code: "Có mã thanh toán của hóa đơn",
  exact_amount: "Đúng số tiền còn nợ",
  total_amount: "Đúng tổng hóa đơn",
  room: "Nội dung nhắc tới phòng",
  tenant: "Nội dung có tên người thuê",
};

/** Upper-case ASCII: no diacritics (đ → D), every non-alphanumeric → one space. Bank content is usually like this. */
export function foldVietnamese(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/gi, "D")
    .toUpperCase()
    .replace(/[^0-9A-Z]+/g, " ")
    .trim();
}

const SCORE: Record<MatchReason, number> = { code: 100, exact_amount: 50, tenant: 25, room: 20, total_amount: 15 };

export function scoreCandidate(event: { amount: number; content: string }, c: MatchCandidate): { score: number; reasons: MatchReason[] } {
  const folded = ` ${foldVietnamese(event.content)} `;
  const compact = folded.replace(/ /g, "");
  const reasons: MatchReason[] = [];
  const code = extractPaymentCode(event.content);
  if ((code && code === c.paymentCode.toUpperCase()) || compact.includes(c.paymentCode.toUpperCase())) reasons.push("code");
  if (event.amount === c.outstandingAmount) reasons.push("exact_amount");
  else if (event.amount === c.totalAmount) reasons.push("total_amount");
  const room = foldVietnamese(c.roomCode).replace(/ /g, "");
  // "P101" / "PHONG 101" / "A101" all count; require the code as its own token (or P-prefixed) to avoid 1 ⊂ 101
  if (room && (folded.includes(` ${room} `) || folded.includes(` P${room} `) || folded.includes(` PHONG ${room} `))) reasons.push("room");
  const name = foldVietnamese(c.tenantName).split(" ").filter((w) => w.length > 1);
  if (name.length >= 2 && name.slice(-2).every((w) => folded.includes(` ${w} `))) reasons.push("tenant");
  return { score: reasons.reduce((s, r) => s + SCORE[r], 0), reasons };
}

/** Candidates ordered best first: score, then the oldest period (older debt first), then room code. */
export function rankMatchCandidates<T extends MatchCandidate>(event: { amount: number; content: string }, candidates: readonly T[]): Array<T & { score: number; reasons: MatchReason[] }> {
  return candidates
    .map((c) => ({ ...c, ...scoreCandidate(event, c) }))
    .sort((a, b) => b.score - a.score || a.period.localeCompare(b.period) || a.roomCode.localeCompare(b.roomCode, "vi"));
}

/** What a match would do: applied = min(amount, outstanding); the excess stays on the bank event (flagged "overpaid"). */
export function matchPreview(amount: number, outstanding: number): { applied: number; remaining: number; excess: number } {
  const applied = Math.max(0, Math.min(amount, outstanding));
  return { applied, remaining: outstanding - applied, excess: Math.max(0, amount - outstanding) };
}

/**
 * Money a renter transferred beyond what their invoice asked: bank events that still have an unapplied rest and either
 * already paid one of the renter's invoices or carry one of their payment codes. Suggestion only; the landlord confirms.
 */
export function renterCredits<T extends { amount: number; content: string; appliedInvoiceIds: readonly string[] }>(
  queue: readonly T[],
  renterInvoices: ReadonlyArray<{ id: string; paymentCode: string }>,
): T[] {
  const ids = new Set(renterInvoices.map((i) => i.id));
  const codes = new Set(renterInvoices.map((i) => i.paymentCode.toUpperCase()));
  return queue.filter((e) => {
    if (e.appliedInvoiceIds.length) return e.appliedInvoiceIds.some((id) => ids.has(id));
    const code = extractPaymentCode(e.content);
    return code !== null && codes.has(code);
  });
}
