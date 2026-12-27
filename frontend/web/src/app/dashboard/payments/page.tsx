import Link from "next/link";
import { Banknote, Info, Landmark, Link2, PiggyBank, Wallet } from "lucide-react";
import { can, formatDateTime, formatVND, PAYMENT_METHOD_LABEL } from "@smarthost/shared";
import { Card } from "@/components/ui/card";
import { HeroCard, HeroChip } from "@/components/ui/hero-card";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState } from "@/components/ui/states";
import { Badge } from "@/components/ui/badge";
import { MatchedMarker } from "@/components/ui/seal";
import { Pagination, paginate } from "@/components/ui/pagination";
import { AnimatedNumber } from "@/components/motion/animated-number";
import { Stagger } from "@/components/motion/stagger";
import { FilterBar } from "@/components/shared/filter-bar";
import { Input } from "@/components/ui/input";
import { RoomChip } from "@/components/owner/room-chip";
import { ReversePaymentButton } from "@/components/forms/billing-forms";
import { PaymentMatchQueue } from "@/components/forms/payment-match-forms";
import { CardHeader, CardTitle } from "@/components/ui/card";
import { IconTile } from "@/components/ui/icon-tile";
import { ownerAutoMatch } from "@/lib/auto-match";
import { ownerContext, sp, type SearchParams } from "@/lib/page";
import { isBankMatched } from "@/lib/payments";
import { cn } from "@/lib/utils";

export const metadata = { title: "Thu tiền" };

export default async function PaymentsPage({ searchParams }: { searchParams: SearchParams }) {
  const { user, ds, ownerId } = await ownerContext("payment.view");
  const params = await searchParams;
  const from = sp(params, "from");
  const to = sp(params, "to");
  const canMatch = can(user.roles, "payment.record");
  const [payments, queue, openInvoices, autoMatch] = await Promise.all([
    ds.listPayments(ownerId, { from, to }),
    canMatch ? ds.listPaymentMatchQueue(ownerId) : Promise.resolve([]),
    canMatch ? ds.listInvoices(ownerId) : Promise.resolve([]),
    ownerAutoMatch(ownerId),
  ]);
  // candidates for manual matching: invoices still waiting for money
  const candidates = openInvoices
    .filter((i) => (i.status === "issued" || i.status === "partially_paid" || i.status === "overdue") && i.outstandingAmount > 0)
    .map((i) => ({
      id: i.id,
      invoiceNo: i.invoice_no,
      paymentCode: i.payment_code,
      roomCode: i.roomCode,
      tenantName: i.tenantName,
      period: i.period,
      totalAmount: i.total_amount,
      outstandingAmount: i.outstandingAmount,
    }));
  const page = paginate(payments, sp(params, "page"));
  const confirmed = payments.filter((p) => p.status === "confirmed");
  const total = confirmed.reduce((s, p) => s + p.amount, 0);
  const sum = (m: string) => confirmed.filter((p) => p.method === m).reduce((s, p) => s + p.amount, 0);
  const bank = sum("bank_transfer");
  const cash = sum("cash");
  const other = Math.max(total - bank - cash, 0);
  const matched = confirmed.filter(isBankMatched).length;
  const share = (v: number) => (total > 0 ? (v / total) * 100 : 0);
  const canReverse = canMatch;

  return (
    <>
      <PageHeader title="Thu tiền" description={autoMatch ? "Chuyển khoản tự khớp qua SePay; tiền mặt ghi tại từng hóa đơn." : "Homi chưa nhận được tin báo từ ngân hàng của bạn. Khi tiền về, ghi nhận tại từng hóa đơn, hoặc nối SePay trong Cài đặt."} />

      <HeroCard className="mb-5">
        <div className="relative flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-[15px] font-semibold text-hero-muted">{from || to ? "Đã thu trong khoảng đã chọn" : "Tổng đã thu"}</p>
            <p className="mt-1 font-display text-[40px] font-extrabold leading-none tabular-nums">
              <AnimatedNumber value={total} />
            </p>
            <p className="mt-2 text-sm text-hero-muted">{confirmed.length} lần thu</p>
          </div>
          {matched ? <HeroChip>{matched} giao dịch tự khớp ngân hàng</HeroChip> : null}
        </div>
        {/* Split bar: share of each method (words + amounts below, never colour alone) */}
        <div className="relative mt-5 flex h-3 overflow-hidden rounded-full bg-hero-foreground/15" role="img" aria-label={`Chuyển khoản ${formatVND(bank)}, tiền mặt ${formatVND(cash)}`}>
          <span className="h-full bg-brand-bright transition-[width] duration-(--dur-fill) ease-(--ease-enter)" style={{ width: `${share(bank)}%` }} />
          <span className="h-full bg-window transition-[width] duration-(--dur-fill) ease-(--ease-enter)" style={{ width: `${share(cash)}%` }} />
        </div>
        <div className="relative mt-4 grid grid-cols-1 gap-3 min-[480px]:grid-cols-2 sm:max-w-lg">
          <div className="flex items-center gap-3 rounded-2xl bg-hero-foreground/10 p-3 ring-1 ring-inset ring-hero-foreground/15">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-bright text-primary">
              <Landmark className="size-5" aria-hidden />
            </span>
            <dl className="min-w-0">
              <dt className="text-[13px] text-hero-muted">Chuyển khoản</dt>
              <dd className="font-bold tabular-nums">
                <AnimatedNumber value={bank} />
              </dd>
            </dl>
          </div>
          <div className="flex items-center gap-3 rounded-2xl bg-hero-foreground/10 p-3 ring-1 ring-inset ring-hero-foreground/15">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-window text-primary">
              <Banknote className="size-5" aria-hidden />
            </span>
            <dl className="min-w-0">
              <dt className="text-[13px] text-hero-muted">Tiền mặt{other ? " & khác" : ""}</dt>
              <dd className="font-bold tabular-nums">
                <AnimatedNumber value={cash + other} />
              </dd>
            </dl>
          </div>
        </div>
      </HeroCard>

      {queue.length ? (
        <Card className="mb-5" accent="coral" aria-labelledby="match-queue-title">
          <CardHeader>
            <CardTitle id="match-queue-title">
              <IconTile icon={Link2} tone="coral" size="sm" /> Cần ghép tay
              <span className="ml-1 rounded-full bg-warning-soft px-2 py-0.5 text-[13px] font-bold tabular-nums text-warning-strong">{queue.length}</span>
            </CardTitle>
          </CardHeader>
          <p className="-mt-1 px-5 text-[13px] text-muted-foreground-subtle">
            Tiền đã vào tài khoản nhưng chưa tự khớp hóa đơn (sai hoặc thiếu nội dung). Chọn đúng hóa đơn để ghi nhận — số tiền lấy từ giao dịch ngân hàng.
          </p>
          <PaymentMatchQueue events={queue} invoices={candidates} />
        </Card>
      ) : null}

      <Card>
        <FilterBar
          action="/dashboard/payments"
          extra={
            <>
              <label className="flex items-center gap-2 text-[15px] text-muted-foreground-subtle">
                Từ <Input type="date" name="from" defaultValue={from} className="sm:w-44" />
              </label>
              <label className="flex items-center gap-2 text-[15px] text-muted-foreground-subtle">
                Đến <Input type="date" name="to" defaultValue={to} className="sm:w-44" />
              </label>
            </>
          }
        />
        {payments.length === 0 ? (
          <EmptyState icon={Wallet} title="Chưa có khoản thu" description="Khi khách chuyển khoản đúng nội dung, khoản thu tự hiện ở đây." />
        ) : (
          <>
            <Stagger as="ul" className="divide-y divide-border px-2 py-1" aria-label="Danh sách khoản thu">
              {page.items.map((p) => {
                const reversed = p.status !== "confirmed";
                const bankMatched = isBankMatched(p);
                return (
                  <li key={p.id} className="flex items-center gap-1">
                    <Link href={`/dashboard/invoices/${p.invoice_id}`} className="group flex min-h-16 min-w-0 flex-1 items-center gap-3 rounded-2xl px-3 py-3 transition-colors hover:bg-surface-muted">
                      <RoomChip code={p.roomCode} tone={reversed ? "gray" : "green"} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-semibold">{p.tenantName}</span>
                        <span className="flex min-w-0 items-center gap-1.5 truncate text-[13px] text-muted-foreground-subtle">
                          {p.method === "bank_transfer" ? (
                            <Landmark className="size-3.5 shrink-0 text-info-strong" aria-hidden />
                          ) : p.method === "deposit" ? (
                            <PiggyBank className="size-3.5 shrink-0 text-warning-strong" aria-hidden />
                          ) : (
                            <Banknote className="size-3.5 shrink-0 text-success-strong" aria-hidden />
                          )}
                          {PAYMENT_METHOD_LABEL[p.method]} · {formatDateTime(p.paid_at)}
                          <span className="hidden sm:inline"> · {p.invoiceNo}</span>
                        </span>
                        {bankMatched ? <MatchedMarker /> : null}
                      </span>
                      <span className="flex shrink-0 flex-col items-end gap-1">
                        <span className={cn("text-[17px] font-bold tabular-nums", reversed ? "text-muted-foreground line-through" : "text-success-strong")}>+{formatVND(p.amount)}</span>
                        {reversed ? <Badge tone="neutral">Đã đảo</Badge> : null}
                      </span>
                    </Link>
                    {canReverse && !reversed && p.method !== "deposit" ? (
                      <ReversePaymentButton paymentId={p.id} amountLabel={formatVND(p.amount)} who={`${p.tenantName} (${p.roomCode})`} />
                    ) : (
                      <span className="w-9 shrink-0" aria-hidden />
                    )}
                  </li>
                );
              })}
            </Stagger>
            <Pagination {...page} basePath="/dashboard/payments" params={{ from, to }} />
          </>
        )}
      </Card>

      <p className="mt-4 flex items-start gap-2 rounded-2xl bg-info-soft px-4 py-3 text-sm text-info-strong">
        <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
        Chuyển khoản sai nội dung sẽ không tự khớp — giao dịch hiện ở mục “Cần ghép tay” để bạn chọn đúng hóa đơn. Đảo giao dịch không xóa dữ liệu mà ghi một bút toán ngược.
      </p>
    </>
  );
}
