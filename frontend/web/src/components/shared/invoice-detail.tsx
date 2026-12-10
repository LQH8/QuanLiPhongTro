import type { InvoiceDetail } from "@smarthost/types";
import { formatDate, formatDateTime, formatPeriod, formatVND, INVOICE_STATUS, PAYMENT_METHOD_LABEL } from "@smarthost/shared";
import { History, QrCode, ReceiptText } from "lucide-react";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { IconTile } from "@/components/ui/icon-tile";
import { AnimatedNumber } from "@/components/motion/animated-number";
import { AnimatedStatusBadge } from "@/components/motion/animated-status-badge";
import { ProgressFill } from "@/components/motion/progress-fill";
import { MatchedMarker, VerifiedBadge } from "@/components/ui/seal";
import { EmptyState } from "@/components/ui/states";
import { invoiceQrDataUrl } from "@/lib/server/qr";
import { isBankMatched, sealTime } from "@/lib/payments";
import { cn } from "@/lib/utils";

export async function InvoiceDetailView({ invoice, actions }: { invoice: InvoiceDetail; actions?: React.ReactNode }) {
  // "Đã thu đủ · khớp ngân hàng" only when fully paid AND the last money in was bank-matched (system-verified).
  const lastBank = invoice.status === "paid" ? [...invoice.payments].filter(isBankMatched).sort((a, b) => b.paid_at.localeCompare(a.paid_at))[0] : undefined;
  const qr = invoice.bankAccount ? await invoiceQrDataUrl(invoice.bankAccount, invoice.outstandingAmount, invoice.payment_code) : null;
  // Partly paid: show how much of the total is in (truthful: paid_amount / total_amount from the invoice row).
  const paidPct = invoice.total_amount > 0 ? Math.round((invoice.paid_amount / invoice.total_amount) * 100) : 0;
  const partial = invoice.paid_amount > 0 && invoice.outstandingAmount > 0;
  return (
    <div className="grid gap-5 lg:grid-cols-3">
      <div className="min-w-0 space-y-5 max-lg:contents lg:col-span-2">
        <Card className="max-lg:order-1">
          <div className="flex flex-col gap-4 p-5">
            <div className="flex min-w-0 items-center gap-3">
              <span className="inline-flex h-14 min-w-16 shrink-0 items-center justify-center rounded-2xl bg-secondary-soft px-2 text-[17px] font-bold text-secondary-hover">{invoice.roomCode}</span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-[22px] font-semibold tracking-tight sm:text-2xl">Hóa đơn {formatPeriod(invoice.period).replace(/^Tháng/, "tháng")}</h1>
                  <AnimatedStatusBadge status={invoice.status} map={INVOICE_STATUS} />
                </div>
                <p className="text-[15px] text-muted-foreground-subtle">
                  {invoice.invoice_no} · {invoice.buildingName}
                </p>
              </div>
            </div>
            {actions}
          </div>
          <dl className="grid grid-cols-2 gap-3 border-t border-border px-5 py-4 text-[15px] sm:grid-cols-4">
            <Meta label="Khách thuê" value={invoice.tenantName} />
            <Meta label="Điện thoại" value={invoice.tenantPhone} />
            <Meta label="Ngày lập" value={invoice.issue_date ? formatDate(invoice.issue_date) : "Chưa phát hành"} />
            <Meta label="Hạn đóng" value={invoice.due_date ? formatDate(invoice.due_date) : "Chưa có"} />
          </dl>
        </Card>

        <Card className="max-lg:order-3">
          <CardHeader>
            <CardTitle>
              <IconTile icon={ReceiptText} tone="blue" size="sm" /> Các khoản
            </CardTitle>
          </CardHeader>
          <ul className="divide-y divide-border px-5 pt-2" aria-label="Chi tiết các khoản">
            {invoice.items.map((it) => (
              <li key={it.id} className="flex items-baseline justify-between gap-4 py-3 text-[15px]">
                <span className="min-w-0">
                  <span className="block font-medium">{it.description}</span>
                  <span className="block text-[13px] tabular-nums text-muted-foreground-subtle">
                    {it.quantity.toLocaleString("vi-VN")} × {formatVND(it.unit_price_amount)}
                  </span>
                </span>
                <span className="shrink-0 font-semibold tabular-nums">{formatVND(it.amount)}</span>
              </li>
            ))}
          </ul>
          <dl className="mx-5 mb-5 mt-2 space-y-2 rounded-xl bg-surface-muted p-4 text-[15px]">
            <Row label="Tạm tính" value={formatVND(invoice.subtotal_amount)} />
            {invoice.discount_amount ? <Row label="Giảm trừ" value={`−${formatVND(invoice.discount_amount)}`} /> : null}
            <Row label="Tổng cộng" value={formatVND(invoice.total_amount)} strong />
            <Row label="Đã thu" value={<AnimatedNumber value={invoice.paid_amount} />} tone={invoice.paid_amount > 0 ? "success" : undefined} />
            {partial ? (
              <div className="flex items-center gap-3 pb-1">
                <ProgressFill percent={paidPct} label="Tỷ lệ đã thu" tone="success" className="flex-1 bg-surface" />
                <span className="shrink-0 text-[13px] font-medium tabular-nums text-success-strong">{paidPct}%</span>
              </div>
            ) : null}
            <div className="border-t border-border pt-2">
              <Row label="Còn phải thu" value={formatVND(invoice.outstandingAmount)} strong big tone={invoice.outstandingAmount > 0 ? "danger" : "success"} />
            </div>
          </dl>
        </Card>

        <Card className="max-lg:order-4">
          <CardHeader>
            <CardTitle>
              <IconTile icon={History} tone="green" size="sm" /> Lịch sử thanh toán
            </CardTitle>
          </CardHeader>
          {invoice.payments.length === 0 ? (
            <EmptyState icon={History} title="Chưa có khoản thu" className="py-8" />
          ) : (
            <ul className="divide-y divide-border px-5 pb-3">
              {invoice.payments.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-3 py-3 text-[15px]">
                  <span className="min-w-0">
                    <span className="block font-semibold">{PAYMENT_METHOD_LABEL[p.method]}</span>
                    <span className="block text-[13px] text-muted-foreground-subtle">
                      {formatDateTime(p.paid_at)}
                      {p.status === "reversed" ? " · đã đảo" : ""}
                    </span>
                    {isBankMatched(p) ? <MatchedMarker /> : null}
                  </span>
                  <span className={cn("shrink-0 font-semibold tabular-nums", p.status === "reversed" ? "text-muted-foreground line-through" : "text-success-strong")}>+{formatVND(p.amount)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <Card className={invoice.outstandingAmount > 0 ? "h-fit max-lg:order-2" : "h-fit max-lg:order-5"}>
        <CardHeader>
          <CardTitle>
            <IconTile icon={QrCode} tone="green" size="sm" /> Chuyển khoản
          </CardTitle>
        </CardHeader>
        <div className="px-5 pb-5 pt-3">
          {invoice.outstandingAmount <= 0 ? (
            <div className="flex flex-col items-center gap-3 py-4 text-center">
              {lastBank ? (
                <VerifiedBadge label={`Đã thu đủ, chuyển khoản khớp ngân hàng lúc ${formatDateTime(lastBank.paid_at)}`}>
                  Đã thu đủ · khớp ngân hàng {sealTime(formatDateTime(lastBank.paid_at))}
                </VerifiedBadge>
              ) : null}
              <p role="status" className="text-[15px] font-semibold text-success-strong">
                {invoice.status === "paid" ? "Đã thanh toán đủ" : "Không cần thanh toán"}
              </p>
            </div>
          ) : !invoice.bankAccount ? (
            <p className="text-[15px] text-muted-foreground">Chưa cài tài khoản nhận tiền.</p>
          ) : (
            <>
              {qr ? (
                // Reveal (fade + scale .98 → 1, CSS @starting-style), then one scan line sweeps the code: "ready to scan".
                <div className="relative mx-auto w-full max-w-64 overflow-hidden rounded-xl border border-border bg-surface p-2 transition-[opacity,scale] duration-(--dur-slow) ease-(--ease-enter) starting:scale-98 starting:opacity-0">
                  {/* eslint-disable-next-line @next/next/no-img-element -- generated data URL */}
                  <img src={qr} alt={`Mã VietQR chuyển ${formatVND(invoice.outstandingAmount)} với nội dung ${invoice.payment_code}`} className="w-full" />
                  {/* The overlay is as tall as the QR; translateY(100%) of itself = the QR height (--scan-distance). */}
                  <span
                    aria-hidden
                    className="pointer-events-none absolute inset-2 animate-scan border-t-2 border-brand opacity-0 [animation-delay:var(--dur-slow)] print:hidden"
                    style={{ "--scan-distance": "100%" } as React.CSSProperties}
                  />
                </div>
              ) : null}
              <p className="mt-4 text-center text-[28px] font-semibold tabular-nums text-foreground">{formatVND(invoice.outstandingAmount)}</p>
              <dl className="mt-3 space-y-2.5 text-[15px]">
                <Row label="Ngân hàng" value={invoice.bankAccount.bank_name} />
                <Row label="Số tài khoản" value={invoice.bankAccount.account_number} strong />
                <Row label="Chủ tài khoản" value={invoice.bankAccount.account_name} />
                <Row label="Nội dung" value={invoice.payment_code} strong />
              </dl>
              <p className="mt-4 rounded-lg bg-info-soft px-3 py-2 text-[13px] text-info-strong">Giữ đúng nội dung chuyển khoản. Hệ thống tự xác nhận khi tiền về.</p>
            </>
          )}
        </div>
      </Card>
    </div>
  );
}

function Meta({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-[13px] text-muted-foreground-subtle">{label}</dt>
      <dd className="mt-0.5 truncate font-medium">{value}</dd>
    </div>
  );
}

function Row({ label, value, strong, big, tone }: { label: string; value: React.ReactNode; strong?: boolean; big?: boolean; tone?: "danger" | "success" }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <dt className="text-muted-foreground-subtle">{label}</dt>
      <dd className={cn("text-right tabular-nums", strong && "font-semibold", big && "text-[17px]", tone === "danger" && "text-danger-strong", tone === "success" && "text-success-strong")}>{value}</dd>
    </div>
  );
}
