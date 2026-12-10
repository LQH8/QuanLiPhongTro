import type { Payment } from "@smarthost/types";

/**
 * Bank-matched = confirmed AND matched by the bank webhook (webhook_event_id set). A manual entry — even
 * with method "bank_transfer" — is NOT bank-matched. This is the ONLY condition under which the UI may
 * draw the "ĐÃ THU · KHỚP NGÂN HÀNG" seal (honest-system principle).
 */
export function isBankMatched(p: Pick<Payment, "status" | "webhook_event_id">) {
  return p.status === "confirmed" && p.webhook_event_id !== null;
}

/** "HH:mm" (Asia/Ho_Chi_Minh) for the seal's centre line — locale output order varies, so pick the time part. */
export function sealTime(formattedDateTime: string) {
  return formattedDateTime.match(/\d{1,2}:\d{2}/)?.[0] ?? formattedDateTime;
}
