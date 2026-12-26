import { ArrowDownRight, ArrowUpRight, BarChart3, DoorOpen, Landmark, ReceiptText, TrendingUp, Wallet } from "lucide-react";
import type { ContractListItem } from "@smarthost/types";
import { addDays, addMonthsToPeriod, formatPeriod, formatVND, LEGAL_RULES, periodOf, rentalTaxEstimate } from "@smarthost/shared";
import { OccupancyChart, RevenueChart } from "@/components/charts/charts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { HeroCard, HeroChip } from "@/components/ui/hero-card";
import { IconTile } from "@/components/ui/icon-tile";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState } from "@/components/ui/states";
import { AnimatedNumber } from "@/components/motion/animated-number";
import { ProgressFill } from "@/components/motion/progress-fill";
import { DataTable } from "@/components/ui/table";
import { Segmented } from "@/components/ui/segmented";
import { ownerContext, sp, type SearchParams } from "@/lib/page";
import { defaultExportRange, periodToMonth, trimLeadingEmpty } from "@/lib/reports";
import { ReportExportPanel } from "@/components/owner/report-export-panel";
import { cn, formatPercent } from "@/lib/utils";

export const metadata = { title: "Báo cáo" };

const RANGES = [6, 12] as const;
type Range = (typeof RANGES)[number];


/**
 * Occupancy for exactly the report's months, so both charts share one range: a room counts as occupied in a month when a
 * non-draft contract overlaps it (same rule as the Supabase overview series). The current month uses today's room status
 * (`currentRate` = the "Tỷ lệ lấp đầy hiện tại" card), so the line ends where the card says — a contract past its end date
 * but not yet closed by the nightly job would otherwise make the two disagree.
 */
function occupancyFor(periods: string[], contracts: ContractListItem[], roomCount: number, currentRate: number) {
  const current = periodOf();
  return periods.map((period) => {
    if (period === current) return { period, occupancyRate: currentRate };
    const monthEnd = addDays(addMonthsToPeriod(period, 1), -1);
    const occupied = new Set(contracts.filter((c) => c.status !== "draft" && c.start_date <= monthEnd && c.end_date >= period).map((c) => c.room_id));
    return { period, occupancyRate: roomCount ? Math.min(1, occupied.size / roomCount) : 0 };
  });
}

export default async function ReportsPage({ searchParams }: { searchParams: SearchParams }) {
  const { ds, ownerId } = await ownerContext("report.view");
  const params = await searchParams;
  const range: Range = sp(params, "range") === "6" ? 6 : 12;
  const [year, overview, contracts, rooms, properties] = await Promise.all([
    ds.getRevenueReport(ownerId, { months: 12 }), // 12 months always: the tax card needs the calendar year
    ds.getOwnerOverview(ownerId),
    ds.listContracts(ownerId),
    ds.listRooms(ownerId),
    ds.listProperties(ownerId),
  ]);
  const series = trimLeadingEmpty(year.slice(-range));
  const thisYear = periodOf().slice(0, 4);
  const yearCollected = year.filter((p) => p.period.startsWith(thisYear)).reduce((s, p) => s + p.collectedAmount, 0);
  const tax = rentalTaxEstimate(yearCollected);
  // archived rooms leave both sides of the ratio (their old contracts would push past months towards 100%)
  const inUseIds = new Set(rooms.map((r) => r.id));
  const occupancy = occupancyFor(series.map((p) => p.period), contracts.filter((c) => inUseIds.has(c.room_id)), rooms.length, overview.occupancyRate);
  const rangeLabel = `${range} tháng`;
  const rangeSwitch = (
    <Segmented
      label="Khoảng thời gian"
      size="sm"
      value={String(range)}
      items={RANGES.map((r) => ({ value: String(r), label: `${r} tháng`, href: r === 12 ? "/dashboard/reports" : `/dashboard/reports?range=${r}` }))}
    />
  );
  const invoiced = series.reduce((s, p) => s + p.invoicedAmount, 0);
  const collected = series.reduce((s, p) => s + p.collectedAmount, 0);
  const active = series.filter((p) => p.invoicedAmount > 0);
  const avg = active.length ? collected / active.length : 0;
  const rate = invoiced ? collected / invoiced : 0;
  // Best / slowest month: only closed months — the current one is still being collected.
  const closed = active.filter((p) => p.period < periodOf());
  const best = closed.length ? closed.reduce((a, b) => (b.collectedAmount > a.collectedAmount ? b : a)) : null;
  const worst = closed.length ? closed.reduce((a, b) => (b.collectedAmount / b.invoicedAmount < a.collectedAmount / a.invoicedAmount ? b : a)) : null;
  const gap = Math.max(0, invoiced - collected);
  const occ = overview.occupancyRate;
  // export defaults to the months on screen (from the first month with data)
  const exportRange = series.length ? { from: periodToMonth(series[0]!.period), to: periodToMonth(series.at(-1)!.period) } : defaultExportRange(range);
  const exportPanel = <ReportExportPanel defaultFrom={exportRange.from} defaultTo={exportRange.to} properties={properties.map((p) => ({ id: p.id, name: p.name }))} />;

  if (series.length === 0) {
    return (
      <>
        <PageHeader title="Báo cáo" eyebrow={`${rangeLabel} gần nhất`} actions={rangeSwitch} />
        <Card>
          <EmptyState icon={BarChart3} title="Chưa có số liệu" description="Báo cáo sẽ có sau khi bạn phát hành hóa đơn đầu tiên." />
        </Card>
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="Báo cáo"
        eyebrow={`${rangeLabel} gần nhất · ${formatPeriod(series[0].period)} – ${formatPeriod(series.at(-1)!.period)}${series.length < range ? ` (từ tháng đầu tiên có số liệu)` : ""}`}
        actions={rangeSwitch}
      />

      <div className="mb-5 grid gap-5 lg:grid-cols-5">
        {/* Headline money */}
        <HeroCard className="animate-fade-up lg:col-span-3">
          <p className="relative text-[15px] font-semibold text-hero-muted">Đã thu trong {series.length < range ? `${series.length} tháng có số liệu` : rangeLabel}</p>
          <p className="relative mt-2 font-display text-[40px] font-extrabold leading-none tracking-tight tabular-nums sm:text-[48px]">
            <AnimatedNumber value={collected} />
          </p>
          <div className="relative mt-3 flex flex-wrap gap-2">
            <HeroChip>
              <TrendingUp className="size-4" aria-hidden /> Trung bình {formatVND(Math.round(avg))}/tháng
            </HeroChip>
            <HeroChip>Phát sinh {formatVND(invoiced)}</HeroChip>
          </div>
          <div className="relative mt-5">
            <div className="mb-2 flex justify-between text-[13px] font-semibold text-hero-muted">
              <span>Tỷ lệ thu {series.length < range ? `${series.length} tháng có số liệu` : rangeLabel}</span>
              <span className="tabular-nums text-hero-foreground">{formatPercent(rate, 1)}</span>
            </div>
            <ProgressFill percent={rate * 100} label={`Tỷ lệ thu ${series.length < range ? `${series.length} tháng có số liệu` : rangeLabel}`} className="h-3 bg-hero-foreground/15" barClassName="bg-brand-bright" />
            <p className="mt-2 text-[13px] text-hero-muted">
              Còn {formatVND(gap)} chưa thu được trên tổng phát sinh.
            </p>
          </div>
        </HeroCard>

        {/* Highlights: best / weakest month + occupancy, each with its own shape */}
        <div className="grid gap-3 lg:col-span-2">
          {best ? (
            <div className="flex items-center gap-3 rounded-2xl bg-success-soft p-4 ring-1 ring-inset ring-success/20">
              <IconTile icon={ArrowUpRight} tone="green" />
              <div className="min-w-0 flex-1">
                <p className="text-[13px] font-semibold text-success-strong">Tháng thu tốt nhất</p>
                <p className="font-display text-[18px] font-bold">{formatPeriod(best.period)}</p>
              </div>
              <span className="font-bold tabular-nums text-success-strong">{formatVND(best.collectedAmount)}</span>
            </div>
          ) : null}
          {worst ? (
            <div className="flex items-center gap-3 rounded-2xl bg-coral-soft p-4 ring-1 ring-inset ring-coral/20">
              <IconTile icon={ArrowDownRight} tone="coral" />
              <div className="min-w-0 flex-1">
                <p className="text-[13px] font-semibold text-coral-strong">Tháng thu chậm nhất</p>
                <p className="font-display text-[18px] font-bold">{formatPeriod(worst.period)}</p>
              </div>
              <span className="font-bold tabular-nums text-coral-strong">{formatPercent(worst.collectedAmount / worst.invoicedAmount)}</span>
            </div>
          ) : null}
          <Card className="flex items-center gap-4 p-4">
            <svg viewBox="0 0 40 40" className="size-16 shrink-0 -rotate-90" aria-hidden>
              <circle cx={20} cy={20} r={16} fill="none" strokeWidth={5} className="stroke-surface-muted" />
              <circle cx={20} cy={20} r={16} fill="none" strokeWidth={5} strokeLinecap="round" pathLength={100} strokeDasharray={`${Math.round(occ * 100)} 100`} className="stroke-info" />
            </svg>
            <div>
              <p className="text-[13px] font-semibold text-muted-foreground-subtle">Tỷ lệ lấp đầy hiện tại</p>
              <p className="font-display text-[26px] font-extrabold tabular-nums text-info-strong">{formatPercent(occ, 1)}</p>
              <p className="text-[13px] text-muted-foreground-subtle">
                {overview.occupiedRooms}/{overview.totalRooms} phòng · {overview.vacantRooms} trống
              </p>
            </div>
          </Card>
        </div>
      </div>

      <Card className="mb-5">
        <CardHeader>
          <CardTitle>
            <IconTile icon={BarChart3} tone="teal" size="sm" /> Phát sinh và đã thu theo tháng
          </CardTitle>
        </CardHeader>
        <CardContent>
          <RevenueChart data={series} height={320} />
        </CardContent>
      </Card>
      <div className="grid gap-5 lg:grid-cols-5">
        <Card className="lg:col-span-2 lg:self-start">
          <CardHeader>
            <CardTitle>
              <IconTile icon={DoorOpen} tone="sky" size="sm" /> Tỷ lệ lấp đầy
            </CardTitle>
          </CardHeader>
          <p className="-mt-1 px-5 text-[13px] text-muted-foreground-subtle">Phòng có hợp đồng trong từng tháng; tháng này tính theo trạng thái phòng hôm nay. Cùng khoảng với biểu đồ trên.</p>
          <CardContent>
            <OccupancyChart data={occupancy} height={240} />
          </CardContent>
        </Card>
        <Card className="lg:col-span-3">
          <CardHeader>
            <CardTitle>
              <IconTile icon={ReceiptText} tone="green" size="sm" /> Chi tiết theo tháng
            </CardTitle>
            <span className="inline-flex items-center gap-1 text-[13px] text-muted-foreground-subtle">
              <Wallet className="size-4" aria-hidden /> Đơn vị: đồng
            </span>
          </CardHeader>
          <DataTable
            caption="Bảng doanh thu theo tháng"
            rows={[...series].reverse()}
            rowKey={(p) => p.period}
            columns={[
              { key: "p", header: "Kỳ", primary: true, cell: (p) => <span className="font-semibold">{formatPeriod(p.period)}</span> },
              { key: "i", header: "Phát sinh", align: "right", cell: (p) => <span className="tabular-nums">{formatVND(p.invoicedAmount)}</span> },
              { key: "c", header: "Thực thu", align: "right", cell: (p) => <span className="font-semibold tabular-nums text-success-strong">{formatVND(p.collectedAmount)}</span> },
              {
                key: "r",
                header: "Tỷ lệ thu",
                align: "right",
                cell: (p) => {
                  if (!p.invoicedAmount) return <span className="text-muted-foreground">—</span>;
                  const r = p.collectedAmount / p.invoicedAmount;
                  return (
                    <span className={cn("rounded-full px-2 py-0.5 text-[13px] font-bold tabular-nums", r >= 0.9 ? "bg-success-soft text-success-strong" : r >= 0.7 ? "bg-warning-soft text-warning-strong" : "bg-danger-soft text-danger-strong")}>
                      {formatPercent(r)}
                    </span>
                  );
                },
              },
            ]}
          />
        </Card>
      </div>

      <Card className="mt-5">
        <CardHeader>
          <CardTitle>
            <IconTile icon={Landmark} tone="navy" size="sm" /> Thuế cho thuê nhà năm {thisYear} (ước tính)
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <dl className="grid gap-4 sm:grid-cols-3">
            <div>
              <dt className="text-[13px] text-muted-foreground-subtle">Đã thu từ đầu năm</dt>
              <dd className="text-[19px] font-bold tabular-nums">{formatVND(yearCollected)}</dd>
            </div>
            {tax.taxable ? (
              <>
                <div>
                  <dt className="text-[13px] text-muted-foreground-subtle">Thuế GTGT 5% trên toàn bộ doanh thu</dt>
                  <dd className="text-[19px] font-bold tabular-nums">{formatVND(tax.vat)}</dd>
                </div>
                <div>
                  <dt className="text-[13px] text-muted-foreground-subtle">Thuế TNCN 5% trên phần vượt {formatVND(LEGAL_RULES.taxFreeAnnualRevenue)}</dt>
                  <dd className="text-[19px] font-bold tabular-nums">{formatVND(tax.pit)}</dd>
                </div>
              </>
            ) : (
              <div className="sm:col-span-2">
                <dt className="text-[13px] text-muted-foreground-subtle">Còn cách ngưỡng chịu thuế {formatVND(LEGAL_RULES.taxFreeAnnualRevenue)}/năm</dt>
                <dd className="text-[19px] font-bold tabular-nums text-success-strong">{formatVND(tax.remaining)}</dd>
              </div>
            )}
          </dl>
          <p className="text-[13px] text-muted-foreground-subtle">
            Chỉ để tham khảo, áp dụng cho cá nhân cho thuê theo Nghị định 68/2026 và 141/2026. Số đã thu gồm cả điện, nước, dịch vụ và chưa tính doanh thu
            ngoài Homi. Dưới ngưỡng bạn vẫn phải thông báo doanh thu năm cho cơ quan thuế, thường trước 31/01 năm sau.
          </p>
        </CardContent>
      </Card>

      {exportPanel}
    </>
  );
}
