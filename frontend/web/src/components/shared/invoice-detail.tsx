import type { InvoiceDetail, InvoiceItemType } from "@smarthost/types";
import { displayInvoiceStatus, formatDate, formatDateTime, formatNumber, formatInvoicePeriod, formatVND, INVOICE_STATUS, PAYMENT_METHOD_LABEL } from "@smarthost/shared";
import { BadgePercent, Banknote, Droplets, History, Home, Landmark, Layers, PiggyBank, ShieldCheck, Sparkles, Zap } from "lucide-react";
import { HeroCard } from "@/components/ui/hero-card";
import { Receipt, ReceiptDivider } from "@/components/ui/receipt";
import { CopyValue } from "@/components/ui/copy-value";
import { LogoMark } from "@/components/brand/logo-mark";
import { AnimatedNumber } from "@/components/motion/animated-number";
import { AnimatedStatusBadge } from "@/components/motion/animated-status-badge";
import { ProgressFill } from "@/components/motion/progress-fill";
import { MatchedMarker, VerifiedBadge } from "@/components/ui/seal";
import { EmptyState } from "@/components/ui/states";
import { invoiceQrDataUrl } from "@/lib/server/qr";
import { isBankMatched, sealTime } from "@/lib/payments";
import { cn } from "@/lib/utils";

/** Each line type keeps its colour + icon everywhere (Điện coral, Nước sky, Tiền phòng teal…). */
const ITEM_LOOK: Record<InvoiceItemType, { icon: typeof Zap; cls: string }> = {
  rent: { icon: Home, cls: "bg-brand-soft text-brand-strong" },
  electricity: { icon: Zap, cls: "bg-coral-soft text-coral-strong" },
  water: { icon: Droplets, cls: "bg-info-soft text-info-strong" },
  service: { icon: Layers, cls: "bg-warning-soft text-warning-strong" },
  other: { icon: Sparkles, cls: "bg-surface-muted text-muted-foreground-subtle" },
  discount: { icon: BadgePercent, cls: "bg-success-soft text-success-strong" },
};

/**
 * Invoice as a paper receipt (left) + "Quét để thanh toán" hero with VietQR (right). Shared by the owner dashboard
 * and the tenant portal; `actions` (owner only) sits under the receipt header.
 */
export async function InvoiceDetailView({
  invoice,
  actions,
  moneyHidden = false,
  viewer = "tenant",
  autoMatch,
}: {
  invoice: InvoiceDetail;
  actions?: React.ReactNode;
  /** STAFF: the database does not give them payments or the bank account, so an empty list must not read as "none" */
  moneyHidden?: boolean;
  viewer?: "owner" | "tenant";
  /** bank notices reach Homi for this landlord (ownerAutoMatch): only then may the screen say a transfer confirms itself */
  autoMatch: boolean;
}) {
  // "Đã thu đủ · khớp ngân hàng" only when fully paid AND the last money in was bank-matched (system-verified).
  const shown = displayInvoiceStatus(invoice);
  const lastBank = invoice.status === "paid" ? [...invoice.payments].filter(isBankMatched).sort((a, b) => b.paid_at.localeCompare(a.paid_at))[0] : undefined;
  const qr = invoice.bankAccount && invoice.outstandingAmount > 0 ? await invoiceQrDataUrl(invoice.bankAccount, invoice.outstandingAmount, invoice.payment_code) : null;
  // Partly paid: show how much of the total is in (truthful: paid_amount / total_amount from the invoice row).
  const paidPct = invoice.total_amount > 0 ? Math.round((invoice.paid_amount / invoice.total_amount) * 100) : 0;
  const partial = invoice.paid_amount > 0 && invoice.outstandingAmount > 0;
  const period = formatInvoicePeriod(invoice).replace(/^(Tháng|Bổ sung)/, (w) => w.toLocaleLowerCase("vi-VN"));
  const due = invoice.outstandingAmount > 0;
  // a draft or void invoice owes nothing, but nothing was collected either
  const neutral = invoice.status === "draft" || invoice.status === "void";
  const settledLabel = invoice.status === "draft" ? "Chưa phát hành" : invoice.status === "void" ? "Đã hủy" : "Đã thu đủ";

  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_380px]">
      {/* ── Receipt ── */}
      <Receipt className="animate-fade-up max-lg:order-1">
        <div className="p-5 sm:p-7">
          <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
            <div className="flex min-w-0 items-center gap-3">
              <span className="hidden size-12 shrink-0 place-items-center rounded-2xl bg-primary text-primary-foreground sm:grid">
                <LogoMark className="size-7" />
              </span>
              <div className="min-w-0">
                <h1 className="font-display text-[22px] font-extrabold tracking-tight text-primary sm:text-[26px]">Hóa đơn {period}</h1>
                <p className="truncate text-[15px] text-muted-foreground-subtle">
                  Số {invoice.invoice_no} · {invoice.buildingName}
                </p>
              </div>
            </div>
            {/* past due but not yet flipped by the nightly job → shown as "Quá hạn" (display only) */}
            <AnimatedStatusBadge status={shown.status} map={INVOICE_STATUS} />
          </div>
          {actions ? <div className="mt-5">{actions}</div> : null}
          <dl className="mt-5 grid grid-cols-2 gap-x-4 gap-y-3 rounded-2xl bg-surface-muted p-4 dark:bg-raised text-[15px] sm:grid-cols-4">
            <Meta label="Phòng" value={invoice.roomCode} strong />
            <Meta label="Khách thuê" value={invoice.tenantName} />
            <Meta label="Ngày lập" value={invoice.issue_date ? formatDate(invoice.issue_date) : "Chưa phát hành"} />
            <Meta
              label="Hạn đóng"
              value={invoice.due_date ? formatDate(invoice.due_date) : "Chưa có"}
              sub={invoice.due_date && shown.status === "overdue" && shown.overdueDays ? `Quá hạn ${shown.overdueDays} ngày` : undefined}
              tone={shown.status === "overdue" ? "danger" : undefined}
            />
          </dl>
        </div>

        <ReceiptDivider />

        <div className="px-5 pb-2 sm:px-7">
          <h2 className="text-[15px] font-bold text-foreground">Các khoản</h2>
          <ul className="mt-2 divide-y divide-dashed divide-border" aria-label="Chi tiết các khoản">
            {invoice.items.map((it) => {
              const look = ITEM_LOOK[it.item_type] ?? ITEM_LOOK.other;
              const Icon = look.icon;
              return (
                <li key={it.id} className="flex items-center gap-3 py-3 text-[15px]">
                  <span className={cn("grid size-10 shrink-0 place-items-center rounded-xl", look.cls)} aria-hidden>
                    <Icon className="size-5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold">{it.description}</span>
                    <span className="block text-[13px] tabular-nums text-muted-foreground-subtle">
                      {formatNumber(it.quantity)} × {formatVND(it.unit_price_amount)}
                    </span>
                  </span>
                  <span className="shrink-0 font-bold tabular-nums">{formatVND(it.amount)}</span>
                </li>
              );
            })}
          </ul>
          <dl className="mt-2 space-y-2 border-t-2 border-dashed border-border pt-4 text-[15px]">
            <Row label="Tạm tính" value={formatVND(invoice.subtotal_amount)} />
            {invoice.discount_amount ? <Row label="Giảm trừ" value={`−${formatVND(invoice.discount_amount)}`} tone="success" /> : null}
            <Row label="Tổng cộng" value={formatVND(invoice.total_amount)} strong />
            <Row label="Đã thu" value={<AnimatedNumber value={invoice.paid_amount} />} tone={invoice.paid_amount > 0 ? "success" : undefined} />
            {partial ? (
              <div className="flex items-center gap-3 pb-1">
                <ProgressFill percent={paidPct} label="Tỷ lệ đã thu" tone="success" className="flex-1" />
                <span className="shrink-0 text-[13px] font-semibold tabular-nums text-success-strong">{paidPct}%</span>
              </div>
            ) : null}
          </dl>
          <div className={cn("mt-4 flex items-center justify-between gap-3 rounded-2xl px-4 py-3", due ? "bg-danger-soft" : neutral ? "bg-surface-muted" : "bg-success-soft")}>
            <span className={cn("font-semibold", due ? "text-danger-strong" : neutral ? "text-foreground" : "text-success-strong")}>{due ? "Còn phải thu" : settledLabel}</span>
            <span className={cn("font-display text-[24px] font-extrabold tabular-nums", due ? "text-danger-strong" : neutral ? "text-foreground" : "text-success-strong")}>
              {formatVND(neutral ? invoice.total_amount : Math.max(invoice.outstandingAmount, 0))}
            </span>
          </div>
        </div>

        <ReceiptDivider className="mt-3" />

        <div className="px-5 pb-3 sm:px-7">
          <h2 className="flex items-center gap-2 text-[15px] font-bold text-foreground">
            <History className="size-4" aria-hidden /> Lịch sử thanh toán
          </h2>
          {moneyHidden ? (
            <p className="py-3 text-[15px] text-muted-foreground-subtle">Chỉ chủ nhà và quản lý xem được từng lần thu tiền.</p>
          ) : invoice.payments.length === 0 ? (
            <EmptyState compact icon={History} title="Chưa có khoản thu" />
          ) : (
            <ul className="mt-1 divide-y divide-border">
              {invoice.payments.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-3 py-3 text-[15px]">
                  <span className="flex min-w-0 items-center gap-3">
                    <span className={cn("grid size-10 shrink-0 place-items-center rounded-xl", p.method === "bank_transfer" ? "bg-info-soft text-info-strong" : p.method === "deposit" ? "bg-warning-soft text-warning-strong" : "bg-success-soft text-success-strong")} aria-hidden>
                      {p.method === "bank_transfer" ? <Landmark className="size-5" /> : p.method === "deposit" ? <PiggyBank className="size-5" /> : <Banknote className="size-5" />}
                    </span>
                    <span className="min-w-0">
                      <span className="block font-semibold">{PAYMENT_METHOD_LABEL[p.method]}</span>
                      <span className="block text-[13px] text-muted-foreground-subtle">
                        {formatDateTime(p.paid_at)}
                        {p.status === "reversed" ? " · đã đảo" : ""}
                      </span>
                      {isBankMatched(p) ? <MatchedMarker /> : null}
                    </span>
                  </span>
                  <span className={cn("shrink-0 font-bold tabular-nums", p.status === "reversed" ? "text-muted-foreground line-through" : "text-success-strong")}>+{formatVND(p.amount)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </Receipt>

      {/* ── Pay ── */}
      <div className={cn("space-y-4 lg:sticky lg:top-24", due ? "max-lg:order-0" : "max-lg:order-2")}>
        {!due ? (
          <HeroCard className="text-center">
            <div className="relative flex flex-col items-center gap-3 py-2">
              <span className="grid size-16 place-items-center rounded-full bg-hero-foreground/15 ring-1 ring-inset ring-hero-foreground/25">
                <ShieldCheck className="size-8" aria-hidden />
              </span>
              <p role="status" className="font-display text-[22px] font-extrabold">
                {invoice.status === "paid" ? "Đã thanh toán đủ" : invoice.status === "draft" ? "Phát hành để nhận thanh toán" : "Không cần thanh toán"}
              </p>
              {lastBank ? (
                <VerifiedBadge tone="brand" label={`Đã thu đủ, chuyển khoản khớp ngân hàng lúc ${formatDateTime(lastBank.paid_at)}`} className="bg-surface">
                  Khớp ngân hàng {sealTime(formatDateTime(lastBank.paid_at))}
                </VerifiedBadge>
              ) : null}
            </div>
          </HeroCard>
        ) : moneyHidden ? (
          <HeroCard>
            <p className="relative text-[15px] font-semibold text-hero-muted">Còn phải thu</p>
            <p className="relative mt-1 font-display text-[34px] font-extrabold leading-tight tabular-nums">{formatVND(invoice.outstandingAmount)}</p>
            <p className="relative mt-2 text-[15px] text-hero-muted">Người thuê quét mã QR trong ứng dụng của họ. Chủ nhà hoặc quản lý ghi nhận khoản đã thu.</p>
          </HeroCard>
        ) : !invoice.bankAccount ? (
          <HeroCard>
            <p className="relative font-display text-[19px] font-bold">Chưa cài tài khoản nhận tiền</p>
            <p className="relative mt-1 text-[15px] text-hero-muted">Chủ nhà cần thêm tài khoản ngân hàng trong Cài đặt để hiện mã VietQR.</p>
          </HeroCard>
        ) : (
          <HeroCard aria-labelledby="pay-title">
            <div className="relative">
              <p id="pay-title" className="text-[15px] font-semibold text-hero-muted">
                Quét để thanh toán
              </p>
              <p className="mt-1 font-display text-[34px] font-extrabold leading-tight tabular-nums">
                <AnimatedNumber value={invoice.outstandingAmount} />
              </p>
              {qr ? (
                // QR stays on pure white with nothing drawn over it (no scan-line sweep: it crossed the modules and the
                // quiet zone). The box only fades/scales in once.
                <div className="mx-auto mt-4 w-full max-w-64 rounded-3xl bg-qr-paper p-3 shadow-pop transition-[opacity,scale] duration-(--dur-slow) ease-(--ease-enter) starting:scale-98 starting:opacity-0">
                  {/* eslint-disable-next-line @next/next/no-img-element -- generated data URL */}
                  <img src={qr} alt={`Mã VietQR chuyển ${formatVND(invoice.outstandingAmount)} với nội dung ${invoice.payment_code}`} className="w-full" />
                </div>
              ) : null}
              <dl className="mt-5 space-y-1 rounded-2xl bg-hero-foreground/10 p-3 text-[15px] ring-1 ring-inset ring-hero-foreground/15">
                <HeroRow label="Ngân hàng" value={invoice.bankAccount.bank_name} />
                <HeroRow label="Số tài khoản" value={<CopyValue value={invoice.bankAccount.account_number} label="số tài khoản" />} />
                <HeroRow label="Chủ tài khoản" value={invoice.bankAccount.account_name} />
                <HeroRow label="Nội dung" value={<CopyValue value={invoice.payment_code} label="nội dung chuyển khoản" />} />
              </dl>
            </div>
          </HeroCard>
        )}
        {due && invoice.bankAccount && !moneyHidden ? (
          <p className="flex items-start gap-2.5 rounded-2xl bg-info-soft px-4 py-3 text-sm text-info-strong">
            <ShieldCheck className="mt-0.5 size-5 shrink-0" aria-hidden />
            <span>
              Giữ đúng nội dung chuyển khoản.{" "}
              {autoMatch
                ? "Hệ thống tự xác nhận khi ngân hàng báo tiền về."
                : viewer === "owner"
                  ? "Homi chưa nhận được tin báo từ ngân hàng của bạn: khi tiền về, bạn tự ghi nhận, hoặc nối SePay trong Cài đặt."
                  : "Chủ nhà sẽ xác nhận sau khi nhận được tiền."}
            </span>
          </p>
        ) : null}
      </div>
    </div>
  );
}

function Meta({ label, value, sub, strong, tone }: { label: string; value: string; /** second line, e.g. "Quá hạn 8 ngày" */ sub?: string; strong?: boolean; tone?: "danger" }) {
  return (
    <div className="min-w-0">
      <dt className="text-[13px] text-muted-foreground-subtle">{label}</dt>
      <dd className={cn("mt-0.5 truncate", strong ? "font-bold" : "font-medium", tone === "danger" && "font-semibold text-danger-strong")}>{value}</dd>
      {sub ? <dd className={cn("text-[13px] font-semibold", tone === "danger" ? "text-danger-strong" : "text-muted-foreground-subtle")}>{sub}</dd> : null}
    </div>
  );
}

function Row({ label, value, strong, tone }: { label: string; value: React.ReactNode; strong?: boolean; tone?: "danger" | "success" }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <dt className="text-muted-foreground-subtle">{label}</dt>
      <dd className={cn("text-right tabular-nums", strong && "font-bold", tone === "danger" && "text-danger-strong", tone === "success" && "text-success-strong")}>{value}</dd>
    </div>
  );
}

function HeroRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex min-h-9 items-center justify-between gap-3">
      <dt className="text-hero-muted">{label}</dt>
      <dd className="min-w-0 truncate text-right font-semibold">{value}</dd>
    </div>
  );
}
