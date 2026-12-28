"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { CircleAlert, Landmark, Link2, Search, Sparkles, XCircle } from "lucide-react";
import type { PaymentMatchQueueItem } from "@smarthost/types";
import {
  formatDateTime,
  formatPeriod,
  formatVND,
  MATCH_REASON_LABEL,
  matchPreview,
  rankMatchCandidates,
  foldVietnamese,
  WEBHOOK_MATCH_STATUS,
  type MatchCandidate,
} from "@smarthost/shared";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Input, Textarea } from "@/components/ui/input";
import { StatusBadge } from "@/components/ui/badge";
import { safeAction } from "@/lib/safe-action";
import { dismissWebhookEventAction, matchWebhookEventAction } from "@/lib/server/payment-match-actions";
import { cn } from "@/lib/utils";
import { toastResult } from "./use-action-form";

/** Why the webhook left the transfer here — plain words for the owner. */
const REASON_TEXT: Record<string, string> = {
  NO_PAYMENT_CODE: "Nội dung không có mã thanh toán",
  INVOICE_NOT_FOUND: "Mã thanh toán không khớp hóa đơn nào",
  INVOICE_NOT_PAYABLE: "Hóa đơn của mã này không nhận tiền (đã hủy/đã trả)",
  INVALID_AMOUNT: "Số tiền không hợp lệ",
};
const reasonText = (e: PaymentMatchQueueItem) =>
  (e.reason && REASON_TEXT[e.reason.split(":")[0] ?? ""]) ?? (e.matchStatus === "overpaid" ? "Hóa đơn đã được trả đủ trước đó" : "Cần kiểm tra và ghép tay");

/**
 * "Cần ghép tay" queue on Thu tiền: each incoming transfer → pick the invoice (suggestions first) → confirm.
 * The browser sends only the two ids and an optional note; the amount is the stored bank amount and the payment is
 * applied by the database (match_webhook_event → apply_payment core). Demo mode answers DEMO_READ_ONLY.
 */
export function PaymentMatchQueue({ events, invoices }: { events: PaymentMatchQueueItem[]; invoices: MatchCandidate[] }) {
  const [active, setActive] = React.useState<PaymentMatchQueueItem | null>(null);
  return (
    <>
      <ul className="divide-y divide-border px-2 py-1" aria-label="Giao dịch cần ghép tay">
        {events.map((e) => (
          <li key={e.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-3">
            <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-warning-soft text-warning-strong" aria-hidden>
              <Landmark className="size-5" />
            </span>
            <span className="min-w-0 flex-1 basis-[calc(100%-3.5rem)] sm:basis-0">
              <span className="block truncate font-semibold" title={e.content}>
                {e.content || "(không có nội dung)"}
              </span>
              <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
                <span>{formatDateTime(e.transactionAt)}</span>
                <span aria-hidden>·</span>
                <span>TK •••• {e.accountLast4}</span>
                <span aria-hidden>·</span>
                <span className="inline-flex items-center gap-1 text-warning-strong">
                  <CircleAlert className="size-3.5" aria-hidden /> {reasonText(e)}
                </span>
              </span>
            </span>
            <span className="flex w-full items-center gap-2 pl-14 sm:w-auto sm:shrink-0 sm:pl-0">
              <span className="flex flex-col items-start sm:items-end">
                <span className="text-[17px] font-bold tabular-nums text-foreground">+{formatVND(e.amount)}</span>
                {e.bankAmount !== e.amount ? (
                  <span className="text-xs text-muted-foreground">phần dư của {formatVND(e.bankAmount)}</span>
                ) : null}
              </span>
              <StatusBadge status={e.matchStatus} map={WEBHOOK_MATCH_STATUS} />
            </span>
            <span className="flex w-full shrink-0 justify-end gap-1 sm:w-auto">
              <Button size="sm" onClick={() => setActive(e)} aria-label={`Ghép hóa đơn cho giao dịch ${formatVND(e.amount)}`}>
                <Link2 aria-hidden /> Ghép hóa đơn
              </Button>
              <DismissEventButton event={e} />
            </span>
          </li>
        ))}
      </ul>
      <MatchDialog event={active} invoices={invoices} onClose={() => setActive(null)} />
    </>
  );
}

function MatchDialog({ event, invoices, onClose }: { event: PaymentMatchQueueItem | null; invoices: MatchCandidate[]; onClose: () => void }) {
  return (
    <Dialog open={event !== null} onOpenChange={(o) => (o ? null : onClose())}>
      {event ? (
        <DialogContent title="Ghép giao dịch vào hóa đơn" description={`Tiền vào ${formatVND(event.amount)} · ${formatDateTime(event.transactionAt)}`} size="lg">
          <MatchForm key={event.id} event={event} invoices={invoices} onDone={onClose} />
        </DialogContent>
      ) : null}
    </Dialog>
  );
}

function MatchForm({ event, invoices, onDone }: { event: PaymentMatchQueueItem; invoices: MatchCandidate[]; onDone: () => void }) {
  const router = useRouter();
  const ranked = React.useMemo(() => rankMatchCandidates(event, invoices), [event, invoices]);
  const [query, setQuery] = React.useState("");
  const [selected, setSelected] = React.useState<string | null>(ranked[0] && ranked[0].score >= 50 ? ranked[0].id : null);
  const [note, setNote] = React.useState("");
  const [pending, start] = React.useTransition();
  const q = foldVietnamese(query);
  const shown = (q ? ranked.filter((c) => foldVietnamese(`${c.roomCode} ${c.tenantName} ${c.invoiceNo} ${c.paymentCode}`).includes(q)) : ranked).slice(0, 30);
  const chosen = ranked.find((c) => c.id === selected) ?? null;
  const preview = chosen ? matchPreview(event.amount, chosen.outstandingAmount) : null;
  const listId = React.useId();

  const submit = () => {
    if (!chosen || pending) return;
    start(async () => {
      const r = await safeAction(matchWebhookEventAction({ eventId: event.id, invoiceId: chosen.id, note: note.trim() || undefined }));
      if (toastResult(r, `Đã ghép ${formatVND(event.amount)} vào hóa đơn ${chosen.invoiceNo}`)) {
        onDone();
        router.refresh();
      }
    });
  };

  return (
    <div className="grid gap-4">
      <div className="rounded-2xl bg-surface-muted px-4 py-3 text-[15px]">
        <p className="text-[13px] font-semibold text-muted-foreground-subtle">Nội dung chuyển khoản</p>
        <p className="mt-0.5 break-words font-mono text-[14px]">{event.content || "(trống)"}</p>
        {event.referenceCode ? <p className="mt-1 text-[13px] text-muted-foreground-subtle">Mã giao dịch ngân hàng: {event.referenceCode}</p> : null}
      </div>

      <div>
        <label htmlFor={`${listId}-q`} className="mb-1.5 block text-sm font-semibold">Chọn hóa đơn còn nợ</label>
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input id={`${listId}-q`} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Tìm theo phòng, người thuê, số hóa đơn" className="pl-9" />
        </div>
        {invoices.length === 0 ? (
          <p className="mt-3 rounded-xl bg-warning-soft px-3 py-2 text-[15px] text-warning-strong">Không có hóa đơn nào đang chờ thanh toán.</p>
        ) : (
          <div role="radiogroup" aria-label="Hóa đơn" className="mt-2 max-h-72 space-y-1.5 overflow-y-auto pr-1">
            {shown.map((c) => {
              const isOn = c.id === selected;
              return (
                <label
                  key={c.id}
                  className={cn(
                    "flex cursor-pointer items-start gap-3 rounded-xl border px-3 py-2.5 transition-colors",
                    isOn ? "border-brand bg-brand-soft" : "border-border hover:bg-surface-muted",
                  )}
                >
                  <input type="radio" name={`${listId}-inv`} value={c.id} checked={isOn} onChange={() => setSelected(c.id)} className="mt-1 size-4 accent-[var(--accent)]" />
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-x-2">
                      <span className="font-semibold">Phòng {c.roomCode}</span>
                      <span className="text-[13px] text-muted-foreground-subtle">· {c.tenantName} · {formatPeriod(c.period)}</span>
                    </span>
                    <span className="block text-[13px] text-muted-foreground-subtle">
                      {c.invoiceNo} · mã {c.paymentCode}
                    </span>
                    {c.reasons.length ? (
                      <span className="mt-1 flex flex-wrap gap-1">
                        {c.reasons.map((r) => (
                          <span key={r} className="inline-flex items-center gap-1 rounded-full bg-info-soft px-2 py-0.5 text-[12px] font-semibold text-info-strong">
                            <Sparkles className="size-3" aria-hidden /> {MATCH_REASON_LABEL[r]}
                          </span>
                        ))}
                      </span>
                    ) : null}
                  </span>
                  <span className="shrink-0 text-right">
                    <span className="block font-bold tabular-nums">{formatVND(c.outstandingAmount)}</span>
                    <span className="text-[12px] text-muted-foreground">còn nợ</span>
                  </span>
                </label>
              );
            })}
            {shown.length === 0 ? <p className="px-1 py-2 text-[15px] text-muted-foreground-subtle">Không tìm thấy hóa đơn phù hợp.</p> : null}
          </div>
        )}
      </div>

      {chosen && preview ? (
        <p
          className={cn("rounded-xl px-3 py-2 text-[15px]", preview.excess ? "bg-warning-soft text-warning-strong" : "bg-success-soft text-success-strong")}
          aria-live="polite"
        >
          Ghi nhận <strong className="tabular-nums">{formatVND(preview.applied)}</strong> cho phòng {chosen.roomCode}
          {preview.remaining > 0 ? <> · còn nợ <strong className="tabular-nums">{formatVND(preview.remaining)}</strong></> : " · hóa đơn đủ tiền"}
          {preview.excess > 0 ? <> · thừa <strong className="tabular-nums">{formatVND(preview.excess)}</strong> (giữ lại trên giao dịch, xử lý riêng)</> : null}
        </p>
      ) : null}

      <div>
        <label htmlFor={`${listId}-note`} className="mb-1.5 block text-sm font-semibold">Ghi chú (không bắt buộc)</label>
        <Textarea id={`${listId}-note`} value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder="Ví dụ: khách nhắn đã chuyển, ghi sai nội dung" />
      </div>

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button type="button" variant="outline" onClick={onDone} disabled={pending}>
          Hủy
        </Button>
        <Button type="button" onClick={submit} disabled={!chosen} loading={pending} loadingText="Đang ghép…">
          <Link2 aria-hidden /> Xác nhận ghép
        </Button>
      </div>
    </div>
  );
}

/** "Không phải tiền phòng": ignored with a reason (audited). The transfer stays in the bank log. */
function DismissEventButton({ event }: { event: PaymentMatchQueueItem }) {
  const router = useRouter();
  return (
    <ConfirmDialog
      trigger={
        <Button variant="ghost" size="icon-sm" tone="danger" className="text-muted-foreground-subtle" aria-label={`Bỏ qua giao dịch ${formatVND(event.amount)}`}>
          <XCircle />
        </Button>
      }
      title="Bỏ qua giao dịch này?"
      description={`Giao dịch ${formatVND(event.amount)} sẽ được đánh dấu "Bỏ qua" (không phải tiền phòng). Không có khoản thu nào được ghi; giao dịch vẫn lưu trong nhật ký ngân hàng.`}
      confirmLabel="Bỏ qua giao dịch"
      reasonLabel="Lý do"
      minReason={3}
      onConfirm={async (reason) => {
        const ok = toastResult(await safeAction(dismissWebhookEventAction({ eventId: event.id, reason })), "Đã bỏ qua giao dịch");
        if (ok) router.refresh();
        return ok;
      }}
    />
  );
}
