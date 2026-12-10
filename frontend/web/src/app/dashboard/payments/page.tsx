import Link from "next/link";
import { Banknote, Landmark, Wallet } from "lucide-react";
import { formatDateTime, formatVND, PAYMENT_METHOD_LABEL } from "@smarthost/shared";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState } from "@/components/ui/states";
import { Badge } from "@/components/ui/badge";
import { MatchedMarker } from "@/components/ui/seal";
import { Pagination, paginate } from "@/components/ui/pagination";
import { StatCard } from "@/components/ui/stat-card";
import { AnimatedNumber } from "@/components/motion/animated-number";
import { FilterBar } from "@/components/shared/filter-bar";
import { Input } from "@/components/ui/input";
import { RoomChip } from "@/components/owner/room-chip";
import { ownerContext, sp, type SearchParams } from "@/lib/page";
import { isBankMatched } from "@/lib/payments";
import { cn } from "@/lib/utils";

export const metadata = { title: "Thu tiền" };

export default async function PaymentsPage({ searchParams }: { searchParams: SearchParams }) {
  const { ds, ownerId } = await ownerContext("payment.view");
  const params = await searchParams;
  const from = sp(params, "from");
  const to = sp(params, "to");
  const payments = await ds.listPayments(ownerId, { from, to });
  const page = paginate(payments, sp(params, "page"));
  const confirmed = payments.filter((p) => p.status === "confirmed");
  const sum = (m: string) => confirmed.filter((p) => p.method === m).reduce((s, p) => s + p.amount, 0);
  return (
    <>
      <PageHeader title="Thu tiền" />
      <div className="mb-5 grid gap-3 sm:grid-cols-3">
        <StatCard label="Đã thu" value={<AnimatedNumber value={confirmed.reduce((s, p) => s + p.amount, 0)} />} hint={`${confirmed.length} lần thu`} tone="success" icon={Wallet} iconTone="green" />
        <StatCard label="Chuyển khoản" value={<AnimatedNumber value={sum("bank_transfer")} />} icon={Landmark} iconTone="blue" />
        <StatCard label="Tiền mặt" value={<AnimatedNumber value={sum("cash")} />} icon={Banknote} iconTone="amber" />
      </div>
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
          <EmptyState icon={Wallet} title="Chưa có khoản thu" />
        ) : (
          <>
            <ul className="divide-y divide-border px-2 py-1" aria-label="Danh sách khoản thu">
              {page.items.map((p) => {
                const reversed = p.status !== "confirmed";
                return (
                  <li key={p.id}>
                    <Link href={`/dashboard/invoices/${p.invoice_id}`} className="flex min-h-16 items-center gap-3 rounded-lg px-3 py-3 hover:bg-surface-muted">
                      <RoomChip code={p.roomCode} tone={reversed ? "gray" : "green"} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-semibold">{p.tenantName}</span>
                        <span className="block truncate text-[13px] text-muted-foreground-subtle">
                          {PAYMENT_METHOD_LABEL[p.method]} · {formatDateTime(p.paid_at)}
                          <span className="hidden sm:inline"> · {p.invoiceNo}</span>
                        </span>
                        {isBankMatched(p) ? <MatchedMarker /> : null}
                      </span>
                      <span className="flex shrink-0 flex-col items-end gap-1">
                        <span className={cn("text-[17px] font-semibold tabular-nums", reversed ? "text-muted-foreground line-through" : "text-success-strong")}>+{formatVND(p.amount)}</span>
                        {reversed ? <Badge>Đã đảo</Badge> : null}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
            <Pagination {...page} basePath="/dashboard/payments" params={{ from, to }} />
          </>
        )}
      </Card>
    </>
  );
}
