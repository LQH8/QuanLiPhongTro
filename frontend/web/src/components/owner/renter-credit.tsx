"use client";

import { useRouter } from "next/navigation";
import { PiggyBank } from "lucide-react";
import type { PaymentMatchQueueItem } from "@smarthost/types";
import { formatDateTime, formatVND, matchPreview } from "@smarthost/shared";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { toastResult } from "@/components/forms/use-action-form";
import { safeAction } from "@/lib/safe-action";
import { matchWebhookEventAction } from "@/lib/server/payment-match-actions";

/**
 * "Khách còn dư …" on an unpaid invoice: money the same renter transferred beyond an earlier invoice. One press puts it
 * on this invoice (match_webhook_event; the database decides the amount from the stored transfer).
 */
export function RenterCredit({ credits, invoice }: { credits: PaymentMatchQueueItem[]; invoice: { id: string; no: string; draft: boolean; outstanding: number } }) {
  const router = useRouter();
  if (!credits.length) return null;
  return (
    <section aria-label="Tiền dư của khách" className="mb-4 grid gap-3 rounded-2xl border border-info/30 bg-info-soft p-4 text-[15px]">
      {credits.map((e) => {
        const p = matchPreview(e.amount, invoice.outstanding);
        return (
          <div key={e.id} className="flex flex-wrap items-center gap-3">
            <PiggyBank className="size-6 shrink-0 text-info-strong" aria-hidden />
            <p className="min-w-0 flex-1 basis-60">
              <span className="block font-semibold">Khách còn dư {formatVND(e.amount)}</span>
              <span className="block text-[14px] text-muted-foreground-subtle">
                Từ lần chuyển {formatVND(e.bankAmount)} lúc {formatDateTime(e.transactionAt)}.{invoice.draft ? " Phát hành hóa đơn này xong thì trừ được." : ""}
              </span>
            </p>
            {invoice.draft ? null : (
              <ConfirmDialog
                tone="primary"
                trigger={<Button>Trừ vào hóa đơn này</Button>}
                title={`Trừ ${formatVND(p.applied)} vào hóa đơn ${invoice.no}?`}
                description={
                  p.remaining > 0
                    ? `Khách còn phải trả ${formatVND(p.remaining)}.`
                    : p.excess > 0
                      ? `Hóa đơn đủ tiền, khách còn dư ${formatVND(p.excess)} cho lần sau.`
                      : "Hóa đơn đủ tiền."
                }
                confirmLabel="Trừ tiền dư"
                onConfirm={async () => {
                  const r = await safeAction(matchWebhookEventAction({ eventId: e.id, invoiceId: invoice.id, note: "Trừ tiền dư của lần chuyển trước" }));
                  const ok = toastResult(r, "Đã trừ tiền dư vào hóa đơn");
                  if (ok) router.refresh();
                  return ok;
                }}
              />
            )}
          </div>
        );
      })}
    </section>
  );
}
