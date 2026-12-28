import { BarChart3, Building2, DoorOpen, Package, Repeat, ShieldCheck, Users } from "lucide-react";
import { formatPeriodShort, formatVND } from "@smarthost/shared";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { IconTile } from "@/components/ui/icon-tile";
import { AnimatedNumber } from "@/components/motion/animated-number";
import { Stagger } from "@/components/motion/stagger";
import { HeroCard, HeroChip } from "@/components/ui/hero-card";
import { AdminTitle, FigureStrip, ShareBar } from "@/components/admin/admin-ui";
import { adminContext } from "@/lib/page";
import { cn } from "@/lib/utils";

export const metadata = { title: "Báo cáo" };

export default async function AdminReportsPage() {
  const { ds } = await adminContext();
  const [o, plans] = await Promise.all([ds.getPlatformOverview(), ds.listSubscriptionPlans()]);
  const mrr = plans.reduce((s, p) => s + (o.activeSubscriptions[p.code] ?? 0) * p.price_monthly_amount, 0);
  const revenueByPlan = plans
    .map((p) => ({ name: p.name, amount: (o.activeSubscriptions[p.code] ?? 0) * p.price_monthly_amount }))
    .filter((r) => r.amount > 0)
    .sort((a, b) => b.amount - a.amount);
  const maxRev = Math.max(1, ...revenueByPlan.map((r) => r.amount));
  const max = Math.max(1, ...o.ownerGrowth.map((g) => g.owners));
  const tones = ["brand", "info", "warning", "coral"] as const;
  return (
    <div className="space-y-5">
      <AdminTitle title="Báo cáo nền tảng" icon={BarChart3} tone="teal" />

      <HeroCard className="grid gap-6 p-6 sm:grid-cols-2 sm:p-7">
        <div>
          <p className="flex items-center gap-2 text-[15px] font-semibold text-hero-muted">
            <Repeat className="size-5" aria-hidden /> Thu phí gói mỗi tháng (ước tính)
          </p>
          <p className="mt-2 font-display text-[40px] font-extrabold leading-none tabular-nums text-hero-foreground sm:text-[46px]">
            <AnimatedNumber value={mrr} />
          </p>
          <p className="mt-3">
            <HeroChip>≈ {formatVND(mrr * 12)}/năm</HeroChip>
          </p>
        </div>
        <div className="sm:border-l sm:border-hero-foreground/20 sm:pl-6">
          <p className="text-[15px] font-semibold text-hero-muted">Tiền phòng qua Homi tháng này</p>
          <p className="mt-2 font-display text-[32px] font-extrabold leading-none tabular-nums text-hero-foreground">
            <AnimatedNumber value={o.monthGmvAmount} />
          </p>
          <p className="mt-3 text-[14px] text-hero-muted">Tổng tiền người thuê đã trả cho mọi chủ nhà, không phải doanh thu của Homi.</p>
        </div>
      </HeroCard>

      <FigureStrip
        items={[
          { label: "Phòng / chủ nhà", value: o.totalOwners ? (o.totalRooms / o.totalOwners).toFixed(1).replace(".", ",") : "Chưa có", icon: DoorOpen, tone: "sky" },
          { label: "Người thuê / phòng", value: o.totalRooms ? (o.totalTenants / o.totalRooms).toFixed(1).replace(".", ",") : "Chưa có", icon: Users, tone: "coral" },
          { label: "Chủ nhà có gói", value: `${o.totalOwners ? Math.round((o.activeOwners / o.totalOwners) * 100) : 0}%`, icon: Package, tone: "teal" },
          { label: "Chờ xác minh", value: <AnimatedNumber value={o.pendingVerifications} format="number" />, icon: ShieldCheck, tone: o.pendingVerifications ? "amber" : "green" },
        ]}
      />

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader>
            <CardTitle>
              <IconTile icon={Building2} tone="navy" size="sm" /> Số chủ nhà theo tháng
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="flex h-56 items-end gap-3" aria-label="Số chủ nhà theo tháng">
              {o.ownerGrowth.map((g, i) => (
                <li key={g.period} className="flex h-full flex-1 flex-col items-center justify-end gap-1.5">
                  <span className="text-[13px] font-bold tabular-nums">{g.owners}</span>
                  <span
                    aria-hidden
                    className={cn("w-full max-w-16 animate-fade-up rounded-t-xl", i === o.ownerGrowth.length - 1 ? "bg-chart-1" : "bg-chart-2")}
                    style={{ height: `${Math.max(6, (g.owners / max) * 160)}px`, animationDelay: `${i * 60}ms` }}
                  />
                  <span className="text-[13px] text-muted-foreground">{formatPeriodShort(g.period)}</span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>
              <IconTile icon={Package} tone="amber" size="sm" /> Thu phí theo gói
            </CardTitle>
          </CardHeader>
          <CardContent>
            {revenueByPlan.length === 0 ? (
              <p className="text-[15px] text-muted-foreground-subtle">Chưa có gói trả phí nào đang chạy.</p>
            ) : (
              <Stagger as="ul" className="space-y-4">
                {revenueByPlan.map((r, i) => (
                  <li key={r.name}>
                    <ShareBar label={r.name} value={r.amount} max={maxRev} suffix="đ/tháng" tone={tones[i % tones.length]} />
                  </li>
                ))}
              </Stagger>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
