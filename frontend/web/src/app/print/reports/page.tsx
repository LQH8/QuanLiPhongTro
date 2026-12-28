import { Suspense } from "react";
import Link from "next/link";
import { ArrowLeft, TriangleAlert } from "lucide-react";
import { formatDateTime, formatPeriod, formatVND } from "@smarthost/shared";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Logo } from "@/components/layout/logo";
import { PrintButton } from "@/components/owner/print-button";
import { isDemoMode } from "@/lib/env";
import { ownerContext, sp, type SearchParams } from "@/lib/page";
import { defaultExportRange } from "@/lib/reports";
import { loadOwnerReport } from "@/lib/reports-server";
import { cn, formatPercent } from "@/lib/utils";

export const metadata = { title: "Bản in báo cáo", robots: { index: false } };

/**
 * Print-friendly report (A4 portrait): opened from Báo cáo → "Bản in / PDF" with the same filters as the CSV export.
 * Outside the dashboard shell on purpose (no sidebar in print). Same permission as the report page (report.view).
 */
export default function PrintReportPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <main id="main" className="relative z-10 mx-auto min-h-dvh max-w-4xl bg-surface px-6 py-8 text-foreground print:max-w-none print:px-0 print:py-0">
      <Suspense fallback={<Skeleton className="h-[40rem] w-full rounded-2xl" />}>
        <PrintBody searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

const th = "border-b-2 border-border-strong px-2 py-2 text-left text-[12px] font-bold text-muted-foreground-subtle";
const td = "border-b border-border px-2 py-1.5 text-[13px]";

async function PrintBody({ searchParams }: { searchParams: SearchParams }) {
  const { ds, ownerId } = await ownerContext("report.view");
  const params = await searchParams;
  // Opened by hand without months → the same 12 months the report page starts with
  const range = sp(params, "from") || sp(params, "to") ? { from: sp(params, "from"), to: sp(params, "to") } : defaultExportRange(12);
  const loaded = await loadOwnerReport(ds, ownerId, { ...range, property: sp(params, "property") });
  if (!loaded.ok) {
    return (
      <div className="rounded-2xl bg-danger-soft p-5 text-danger-strong">
        <p className="flex items-center gap-2 font-semibold">
          <TriangleAlert className="size-5" aria-hidden /> Không tạo được bản in: {loaded.message}
        </p>
        <Link href="/dashboard/reports" className={cn(buttonVariants({ variant: "secondary" }), "mt-4")}>
          <ArrowLeft aria-hidden /> Về trang Báo cáo
        </Link>
      </div>
    );
  }
  const r = loaded.report;
  const rate = r.totals.invoicedAmount ? r.totals.collectedAmount / r.totals.invoicedAmount : null;
  return (
    <article className="print:text-[12px]">
      {isDemoMode() ? (
        <p className="mb-4 rounded-xl bg-warning-soft px-3 py-2 text-[13px] font-bold text-warning-strong">Dữ liệu mẫu — không phải số liệu thật</p>
      ) : null}
      <header className="flex items-start justify-between gap-4 border-b-2 border-primary pb-4">
        <div>
          <Logo />
          <h1 className="mt-3 font-display text-[26px] font-extrabold tracking-tight text-primary">Báo cáo doanh thu và công nợ</h1>
          <p className="mt-1 text-[14px] text-muted-foreground-subtle">
            {formatPeriod(r.fromPeriod)} – {formatPeriod(r.toPeriod)} · {r.propertyName ?? "Tất cả khu trọ"} · Xuất lúc {formatDateTime(new Date())}
          </p>
        </div>
        <div className="flex flex-col items-end gap-2 print:hidden">
          <PrintButton auto={sp(params, "print") === "1"} />
          <Link href="/dashboard/reports" className={buttonVariants({ variant: "ghost", size: "sm" })}>
            <ArrowLeft aria-hidden /> Báo cáo
          </Link>
        </div>
      </header>

      <dl className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 print:grid-cols-3">
        {[
          ["Phát sinh", formatVND(r.totals.invoicedAmount)],
          ["Thực thu", formatVND(r.totals.collectedAmount)],
          ["Tỷ lệ thu", rate === null ? "—" : formatPercent(rate, 1)],
          ["Còn nợ", formatVND(r.totals.outstandingAmount)],
          ["Chi phí", formatVND(r.totals.expenseAmount)],
          [r.totals.profitAmount < 0 ? "Lỗ" : "Lãi", formatVND(Math.abs(r.totals.profitAmount))],
        ].map(([k, v]) => (
          <div key={k} className="rounded-xl border border-border p-3 break-inside-avoid">
            <dt className="text-[12px] font-semibold text-muted-foreground-subtle">{k}</dt>
            <dd className="mt-0.5 font-display text-[18px] font-extrabold tabular-nums">{v}</dd>
          </div>
        ))}
      </dl>

      <section className="mt-6 break-inside-avoid" aria-labelledby="pr-months">
        <h2 id="pr-months" className="mb-2 text-[16px] font-bold">Doanh thu theo tháng</h2>
        {r.months.length ? (
          <table className="w-full border-collapse">
            <caption className="sr-only">Phát sinh, thực thu, tỷ lệ thu, chi phí và lãi lỗ theo tháng</caption>
            <thead>
              <tr>
                <th scope="col" className={th}>Kỳ</th>
                <th scope="col" className={cn(th, "text-right")}>Phát sinh</th>
                <th scope="col" className={cn(th, "text-right")}>Thực thu</th>
                <th scope="col" className={cn(th, "text-right")}>Tỷ lệ thu</th>
                <th scope="col" className={cn(th, "text-right")}>Chi phí</th>
                <th scope="col" className={cn(th, "text-right")}>Lãi / lỗ</th>
              </tr>
            </thead>
            <tbody>
              {r.months.map((m) => (
                <tr key={m.period}>
                  <th scope="row" className={cn(td, "text-left font-semibold")}>{formatPeriod(m.period)}</th>
                  <td className={cn(td, "text-right tabular-nums")}>{formatVND(m.invoicedAmount)}</td>
                  <td className={cn(td, "text-right tabular-nums")}>{formatVND(m.collectedAmount)}</td>
                  <td className={cn(td, "text-right tabular-nums")}>{m.rate === null ? "—" : formatPercent(m.rate)}</td>
                  <td className={cn(td, "text-right tabular-nums")}>{formatVND(m.expenseAmount)}</td>
                  <td className={cn(td, "text-right tabular-nums")}>{formatVND(m.profitAmount)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row" className={cn(td, "text-left font-bold")}>Tổng</th>
                <td className={cn(td, "text-right font-bold tabular-nums")}>{formatVND(r.totals.invoicedAmount)}</td>
                <td className={cn(td, "text-right font-bold tabular-nums")}>{formatVND(r.totals.collectedAmount)}</td>
                <td className={cn(td, "text-right font-bold tabular-nums")}>{rate === null ? "—" : formatPercent(rate)}</td>
                <td className={cn(td, "text-right font-bold tabular-nums")}>{formatVND(r.totals.expenseAmount)}</td>
                <td className={cn(td, "text-right font-bold tabular-nums")}>{formatVND(r.totals.profitAmount)}</td>
              </tr>
            </tfoot>
          </table>
        ) : (
          <p className="text-[14px] text-muted-foreground-subtle">Không có số liệu trong khoảng này.</p>
        )}
      </section>

      <section className="mt-6" aria-labelledby="pr-debts">
        <h2 id="pr-debts" className="mb-2 text-[16px] font-bold">Công nợ theo phòng</h2>
        {r.debts.length ? (
          <table className="w-full border-collapse">
            <caption className="sr-only">Các phòng còn nợ, nhiều nhất trước</caption>
            <thead>
              <tr>
                <th scope="col" className={th}>Phòng</th>
                <th scope="col" className={th}>Người thuê</th>
                <th scope="col" className={cn(th, "text-right")}>Hóa đơn nợ</th>
                <th scope="col" className={th}>Kỳ cũ nhất</th>
                <th scope="col" className={cn(th, "text-right")}>Còn nợ</th>
              </tr>
            </thead>
            <tbody>
              {r.debts.map((d) => (
                <tr key={d.roomId} className="break-inside-avoid">
                  <th scope="row" className={cn(td, "text-left font-semibold")}>
                    {d.roomCode}
                    <span className="block text-[11px] font-normal text-muted-foreground-subtle">{[d.propertyName, d.buildingName].filter(Boolean).join(" · ")}</span>
                  </th>
                  <td className={td}>{d.tenantName}</td>
                  <td className={cn(td, "text-right tabular-nums")}>
                    {d.openInvoices}
                    {d.overdueInvoices ? <span className="ml-1 font-semibold text-danger-strong">({d.overdueInvoices} quá hạn)</span> : null}
                  </td>
                  <td className={td}>{formatPeriod(d.oldestPeriod)}</td>
                  <td className={cn(td, "text-right font-bold tabular-nums")}>{formatVND(d.outstandingAmount)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row" colSpan={4} className={cn(td, "text-left font-bold")}>Tổng công nợ</th>
                <td className={cn(td, "text-right font-bold tabular-nums")}>{formatVND(r.totals.outstandingAmount)}</td>
              </tr>
            </tfoot>
          </table>
        ) : (
          <p className="text-[14px] text-muted-foreground-subtle">Không phòng nào còn nợ.</p>
        )}
      </section>

      <footer className="mt-8 border-t border-border pt-3 text-[11px] text-muted-foreground-subtle">
        Phát sinh = tổng hóa đơn đã phát hành theo kỳ; Thực thu = tiền đã nhận theo tháng nhận (giờ Việt Nam); Lãi / lỗ = Thực thu trừ Chi phí. Chi phí gồm khoản chủ nhà đã ghi và tiền sửa chữa đã xong{r.propertyName ? ", không gồm chi phí dùng chung cho mọi khu trọ" : ""}. Đơn vị: đồng.
      </footer>
    </article>
  );
}
