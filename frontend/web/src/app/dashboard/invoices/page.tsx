import Link from "next/link";
import { ChevronRight, ReceiptText } from "lucide-react";
import { INVOICE_STATUSES, type InvoiceStatus } from "@smarthost/types";
import { addMonthsToPeriod, can, displayInvoiceStatus, formatDate, formatInvoicePeriod, formatPeriod, formatPeriodShort, formatVND, INVOICE_STATUS, periodOf } from "@smarthost/shared";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState } from "@/components/ui/states";
import { StatusBadge } from "@/components/ui/badge";
import { HeroCard } from "@/components/ui/hero-card";
import { ProgressFill } from "@/components/motion/progress-fill";
import { AnimatedNumber } from "@/components/motion/animated-number";
import { Pagination, paginate } from "@/components/ui/pagination";
import { GenerateInvoicesDialog, IssueDraftsButton } from "@/components/forms/billing-forms";
import { FilterBar } from "@/components/shared/filter-bar";
import { FilterChips } from "@/components/owner/filter-chips";
import { RoomChip } from "@/components/owner/room-chip";
import { ownerContext, sp, type SearchParams } from "@/lib/page";
import { cn } from "@/lib/utils";

export const metadata = { title: "Hóa đơn" };

const OPEN = new Set<InvoiceStatus>(["issued", "partially_paid", "overdue"]);

export default async function InvoicesPage({ searchParams }: { searchParams: SearchParams }) {
  const { user, ds, ownerId } = await ownerContext("invoice.view");
  const params = await searchParams;
  const raw = sp(params, "status");
  const status = raw && (INVOICE_STATUSES as readonly string[]).includes(raw) ? (raw as InvoiceStatus) : undefined;
  const tab = !status && sp(params, "tab") === "unpaid" ? "unpaid" : undefined;
  const periodParam = sp(params, "period");
  const period = periodParam && /^\d{4}-\d{2}-01$/.test(periodParam) ? periodParam : undefined;
  const q = sp(params, "q");
  const current = periodOf();
  const [all, properties] = await Promise.all([ds.listInvoices(ownerId, { period, search: q }), ds.listProperties(ownerId)]);
  // Badges, filters and counts use the status as the user should see it today (an unpaid invoice past its due date is
  // "Quá hạn" even before the nightly job flips the stored status). Display only — nothing is written back.
  const now = new Date();
  const shown = new Map(all.map((i) => [i.id, displayInvoiceStatus(i, now)]));
  const shownStatus = (i: { id: string }) => shown.get(i.id)!.status;
  const invoices = status ? all.filter((i) => shownStatus(i) === status) : tab === "unpaid" ? all.filter((i) => OPEN.has(i.status)) : all;
  const page = paginate(invoices, sp(params, "page"));
  const totals = all.reduce((acc, i) => ({ paid: acc.paid + i.paid_amount, due: acc.due + i.outstandingAmount }), { paid: 0, due: 0 });
  const collectedPct = totals.paid + totals.due > 0 ? Math.round((totals.paid / (totals.paid + totals.due)) * 100) : 100;
  // Say which invoices the totals cover — the overview's "Tiến độ thu" is this month only, so the numbers differ.
  const scope = period ? formatPeriod(period).toLowerCase() : "tất cả hóa đơn";
  const genBtn = can(user.roles, "invoice.manage") ? <GenerateInvoicesDialog period={current} properties={properties.map((p) => ({ id: p.id, name: p.name }))} /> : null;

  // drafts of the list being looked at (period + search), whichever status tab is open
  const drafts = all.filter((i) => i.status === "draft").map((i) => ({ id: i.id, period: i.period, amount: i.total_amount }));

  const href = (over: { status?: string; tab?: string }) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ period, q, ...over })) if (v) p.set(k, v);
    const s = p.toString();
    return s ? `/dashboard/invoices?${s}` : "/dashboard/invoices";
  };

  return (
    <>
      <PageHeader title="Hóa đơn" actions={genBtn ? <><IssueDraftsButton drafts={drafts} />{genBtn}</> : null} />
      <HeroCard className="mb-5">
        <div className="relative grid gap-5 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1.4fr] lg:items-end">
          <div>
            <p className="text-[15px] font-semibold text-hero-muted">Đã thu · {scope}</p>
            <p className="mt-1 font-display text-[32px] font-extrabold leading-none tabular-nums">
              <AnimatedNumber value={totals.paid} />
            </p>
          </div>
          <div>
            <p className="text-[15px] font-semibold text-hero-muted">Còn phải thu</p>
            <p className="mt-1 font-display text-[32px] font-extrabold leading-none tabular-nums">
              <AnimatedNumber value={totals.due} />
            </p>
          </div>
          <div className="sm:col-span-2 lg:col-span-1">
            <div className="mb-2 flex justify-between text-[13px] font-semibold text-hero-muted">
              <span>Tỷ lệ thu ({scope})</span>
              <span className="tabular-nums text-hero-foreground">{collectedPct}%</span>
            </div>
            <ProgressFill percent={collectedPct} label={`Tỷ lệ thu (${scope})`} className="h-3 bg-hero-foreground/15" barClassName="bg-brand-bright" />
          </div>
        </div>
      </HeroCard>
      <FilterChips
        label="Lọc hóa đơn"
        className="mb-4"
        items={[
          { href: href({ tab: "unpaid" }), label: "Chưa thu", count: all.filter((i) => OPEN.has(i.status)).length, active: tab === "unpaid", tone: "warning" },
          { href: href({ status: "overdue" }), label: "Quá hạn", count: all.filter((i) => shownStatus(i) === "overdue").length, active: status === "overdue", tone: "danger" },
          { href: href({ status: "paid" }), label: "Đã thu", count: all.filter((i) => shownStatus(i) === "paid").length, active: status === "paid", tone: "success" },
          { href: href({}), label: "Tất cả", count: all.length, active: !status && !tab },
        ]}
      />
      <Card>
        <FilterBar
          action="/dashboard/invoices"
          search={{ name: "q", placeholder: "Phòng, khách, số HĐ…", defaultValue: q }}
          selects={[
            { name: "period", label: "Kỳ", allLabel: "Mọi kỳ", defaultValue: period, options: Array.from({ length: 6 }, (_, i) => addMonthsToPeriod(current, -i)).map((p) => ({ value: p, label: formatPeriod(p) })) },
            { name: "status", label: "Trạng thái", allLabel: "Mọi trạng thái", defaultValue: status, options: INVOICE_STATUSES.map((s) => ({ value: s, label: INVOICE_STATUS[s].label })) },
          ]}
        />
        {invoices.length === 0 ? (
          <EmptyState icon={ReceiptText} title="Không có hóa đơn" action={genBtn} />
        ) : (
          <>
            <ul className="divide-y divide-border px-2 py-1" aria-label="Danh sách hóa đơn">
              {page.items.map((i) => {
                const open = OPEN.has(i.status);
                const d = shown.get(i.id)!;
                const late = d.overdueDays > 0 ? ` · quá hạn ${d.overdueDays} ngày` : "";
                const amount = open ? i.outstandingAmount : i.total_amount;
                const amountCls = open && i.outstandingAmount > 0 ? "text-danger-strong" : "text-foreground";
                const tone = d.status === "overdue" ? "red" : d.status === "paid" ? "green" : d.status === "partially_paid" ? "amber" : d.status === "draft" ? "gray" : "sky";
                return (
                  <li key={i.id}>
                    <Link
                      href={`/dashboard/invoices/${i.id}`}
                      className="group block rounded-2xl px-3 py-3 transition-colors hover:bg-surface-muted sm:flex sm:min-h-16 sm:items-center sm:gap-3">
                      {/* accessible name = the visible row (room, name, period, amount, status) + the invoice number */}
                      <span className="sr-only">Hóa đơn {i.invoice_no}: </span>
                      {/* Phones: two lines — room + full name, then period · amount + status (names never cut to "Đỗ M…"). */}
                      <span className="flex items-center gap-3 sm:contents">
                        <RoomChip code={i.roomCode} tone={tone} className="h-10 sm:h-11" />
                        <span className="min-w-0 flex-1">
                          {/* no status dot before the name: the red room chip + "Quá hạn" badge already say it, and the dot pushed names out of line */}
                          <span className="block font-semibold leading-snug [overflow-wrap:anywhere] sm:truncate">{i.tenantName}</span>
                          <span className="hidden truncate text-[13px] text-muted-foreground-subtle sm:block">
                            {formatInvoicePeriod(i)} · {i.invoice_no}
                            {i.due_date ? ` · Hạn ${formatDate(i.due_date)}` : ""}
                            {late ? <span className="font-semibold text-danger-strong">{late}</span> : null}
                          </span>
                        </span>
                      </span>
                      <span className="mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 sm:hidden">
                        <span className="text-[15px] tabular-nums">
                          <span className="text-muted-foreground-subtle">{i.kind === "supplementary" ? "Bổ sung " : ""}{formatPeriodShort(i.period)} · </span>
                          <span className={cn("font-bold", amountCls)}>{formatVND(amount)}</span>
                          {late ? <span className="block text-[13px] font-semibold text-danger-strong">Quá hạn {d.overdueDays} ngày</span> : null}
                        </span>
                        <StatusBadge status={d.status} map={INVOICE_STATUS} />
                      </span>
                      <span className="hidden shrink-0 flex-col items-end gap-1 sm:flex">
                        <span className={cn("text-[17px] font-bold tabular-nums", amountCls)}>{formatVND(amount)}</span>
                        <StatusBadge status={d.status} map={INVOICE_STATUS} />
                      </span>
                      <ChevronRight className="hidden size-5 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 sm:block" aria-hidden />
                    </Link>
                  </li>
                );
              })}
            </ul>
            <Pagination {...page} basePath="/dashboard/invoices" params={{ status, tab, period, q }} />
          </>
        )}
      </Card>
    </>
  );
}
