import { BarChart3, DoorOpen, Percent, ReceiptText, Wallet } from "lucide-react";
import { formatPeriod, formatVND } from "@smarthost/shared";
import { OccupancyChart, RevenueChart } from "@/components/charts/charts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { IconTile } from "@/components/ui/icon-tile";
import { PageHeader } from "@/components/ui/page-header";
import { StatCard } from "@/components/ui/stat-card";
import { AnimatedNumber } from "@/components/motion/animated-number";
import { DataTable } from "@/components/ui/table";
import { ownerContext } from "@/lib/page";
import { formatPercent } from "@/lib/utils";

export const metadata = { title: "Báo cáo" };

export default async function ReportsPage() {
  const { ds, ownerId } = await ownerContext("report.view");
  const [series, overview] = await Promise.all([ds.getRevenueReport(ownerId, { months: 12 }), ds.getOwnerOverview(ownerId)]);
  const invoiced = series.reduce((s, p) => s + p.invoicedAmount, 0);
  const collected = series.reduce((s, p) => s + p.collectedAmount, 0);
  const active = series.filter((p) => p.invoicedAmount > 0);
  const avg = active.length ? collected / active.length : 0;
  return (
    <>
      <PageHeader title="Báo cáo" eyebrow="12 tháng gần nhất" />
      <div className="mb-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Doanh thu đã thu" value={<AnimatedNumber value={collected} />} tone="success" icon={Wallet} iconTone="green" hint={`TB ${formatVND(Math.round(avg))}/tháng`} />
        <StatCard label="Tổng phát sinh" value={<AnimatedNumber value={invoiced} />} icon={ReceiptText} iconTone="blue" />
        <StatCard label="Tỷ lệ thu" value={invoiced ? formatPercent(collected / invoiced, 1) : "—"} icon={Percent} iconTone="green" />
        <StatCard label="Tỷ lệ lấp đầy" value={formatPercent(overview.occupancyRate, 1)} icon={DoorOpen} iconTone="navy" />
      </div>
      <Card className="mb-5">
        <CardHeader>
          <CardTitle>
            <IconTile icon={BarChart3} tone="green" size="sm" /> Doanh thu theo tháng
          </CardTitle>
        </CardHeader>
        <CardContent>
          <RevenueChart data={series} height={320} />
        </CardContent>
      </Card>
      <Card className="mb-5">
        <CardHeader>
          <CardTitle>
            <IconTile icon={DoorOpen} tone="navy" size="sm" /> Tỷ lệ lấp đầy
          </CardTitle>
        </CardHeader>
        <CardContent>
          <OccupancyChart data={overview.occupancySeries} height={240} />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Theo tháng</CardTitle>
        </CardHeader>
        <DataTable
          caption="Bảng doanh thu theo tháng"
          rows={[...series].reverse()}
          rowKey={(p) => p.period}
          columns={[
            { key: "p", header: "Kỳ", primary: true, cell: (p) => formatPeriod(p.period) },
            { key: "i", header: "Phát sinh", align: "right", cell: (p) => formatVND(p.invoicedAmount) },
            { key: "c", header: "Thực thu", align: "right", cell: (p) => formatVND(p.collectedAmount) },
            { key: "r", header: "Tỷ lệ thu", align: "right", cell: (p) => (p.invoicedAmount ? formatPercent(p.collectedAmount / p.invoicedAmount) : "—") },
          ]}
        />
      </Card>
    </>
  );
}
