import Link from "next/link";
import { Activity, Building2, ChevronRight, DoorOpen, Package, ShieldCheck, TrendingUp, TriangleAlert, Users, Wallet } from "lucide-react";
import { formatDate, formatPeriodShort, formatVND } from "@smarthost/shared";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { IconTile } from "@/components/ui/icon-tile";
import { AnimatedNumber } from "@/components/motion/animated-number";
import { Stagger } from "@/components/motion/stagger";
import { buttonVariants } from "@/components/ui/button";
import { HeroCard, HeroChip } from "@/components/ui/hero-card";
import { EmptyState } from "@/components/ui/states";
import { AdminTitle, FigureStrip, SeeAll, ShareBar } from "@/components/admin/admin-ui";
import { adminContext } from "@/lib/page";
import { cn } from "@/lib/utils";

export const metadata = { title: "Quản trị hệ thống" };

export default async function AdminOverviewPage() {
  const { ds } = await adminContext();
  const [o, plans, verifications, revenue] = await Promise.all([
    ds.getPlatformOverview(),
    ds.listSubscriptionPlans(),
    ds.listOwnerVerifications(),
    ds.getPlatformRevenue(),
  ]);
  const planName = new Map(plans.map((p) => [p.code, p.name]));
  const pending = verifications.filter((v) => v.status === "pending");
  const subs = Object.entries(o.activeSubscriptions).sort((a, b) => b[1] - a[1]);
  const maxSub = Math.max(1, ...subs.map(([, n]) => n));
  const growth = o.ownerGrowth;
  const maxGrowth = Math.max(1, ...growth.map((g) => g.owners));
  const newThisMonth = growth.length >= 2 ? growth.at(-1)!.owners - growth.at(-2)!.owners : null;
  const tones = ["brand", "info", "warning", "coral"] as const;

  return (
    <div className="space-y-5">
      <AdminTitle title="Tổng quan nền tảng" sub="Sức khỏe hệ thống Homi hôm nay" />

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        {/* Homi's own revenue = landlords' subscription fees (formula: packages/shared/src/platform-revenue.ts).
            Rent that renters pay landlords (GMV) is not Homi's money — shown below as a secondary figure only. */}
        <HeroCard className="flex flex-col justify-between gap-6 p-6 sm:p-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="flex items-center gap-2 text-[15px] font-semibold text-hero-muted">
              <Wallet className="size-5" aria-hidden /> Doanh thu Homi mỗi tháng (MRR) từ gói dịch vụ
            </p>
            {newThisMonth !== null ? (
              <HeroChip>
                <TrendingUp className="size-4" aria-hidden /> {newThisMonth >= 0 ? `+${newThisMonth}` : newThisMonth} chủ nhà so với tháng trước
              </HeroChip>
            ) : null}
          </div>
          <div>
            <p className="font-display text-[40px] font-extrabold leading-none tracking-tight tabular-nums text-hero-foreground sm:text-[52px]">
              <AnimatedNumber value={revenue.mrrAmount} />
            </p>
            <p className="mt-2 text-[14px] text-hero-muted">
              Tổng giá tháng của gói đang hoạt động (gói năm tính 1/12). Dùng thử và quá hạn chưa trả không tính. ≈ {formatVND(revenue.arrAmount)}/năm.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <HeroChip>{revenue.payingOwners} chủ nhà trả phí</HeroChip>
            <HeroChip>{revenue.trialingOwners} đang dùng thử</HeroChip>
            {revenue.pastDueOwners ? (
              <HeroChip tone="warning">
                <TriangleAlert className="size-4" aria-hidden /> {revenue.pastDueOwners} quá hạn · {formatVND(revenue.atRiskAmount)}/tháng
              </HeroChip>
            ) : null}
            <HeroChip>Tiền phòng qua Homi tháng này: {formatVND(o.monthGmvAmount)}</HeroChip>
          </div>
        </HeroCard>

        {/* The one job an admin does daily: review landlords */}
        <Card accent={pending.length ? "warning" : "success"} className="flex flex-col">
          <CardHeader>
            <CardTitle>
              <IconTile icon={ShieldCheck} tone={pending.length ? "amber" : "green"} size="sm" /> Hồ sơ chờ xác minh
            </CardTitle>
            <span className={cn("rounded-full px-3 py-1 text-[13px] font-bold", pending.length ? "bg-warning-soft text-warning-strong" : "bg-success-soft text-success-strong")}>
              {pending.length ? `${pending.length} chờ duyệt` : "Đã xử lý hết"}
            </span>
          </CardHeader>
          {pending.length === 0 ? (
            <EmptyState compact icon={ShieldCheck} title="Không có hồ sơ chờ" description="Hồ sơ mới sẽ hiện ở đây." />
          ) : (
            <ul className="flex-1 divide-y divide-border px-5">
              {pending.slice(0, 3).map((v) => (
                <li key={v.id} className="flex items-center gap-3 py-3">
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-warning-soft font-bold text-warning-strong" aria-hidden>
                    {v.ownerName.trim().split(/\s+/).at(-1)?.[0] ?? "?"}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-semibold">{v.ownerName}</span>
                    <span className="block text-[13px] text-muted-foreground-subtle">Gửi {formatDate(v.submitted_at)}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
          <div className="p-5 pt-3">
            <Link href="/admin/verifications" className={cn(buttonVariants({ variant: pending.length ? "primary" : "secondary", size: "lg" }), "w-full")}>
              {pending.length ? "Duyệt hồ sơ" : "Xem hồ sơ"} <ChevronRight aria-hidden />
            </Link>
          </div>
        </Card>
      </div>

      <FigureStrip
        items={[
          { label: "Chủ nhà", value: <AnimatedNumber value={o.totalOwners} format="number" />, icon: Building2, tone: "navy", hint: `${o.activeOwners} đang có gói` },
          { label: "Khu trọ", value: <AnimatedNumber value={o.totalProperties} format="number" />, icon: Building2, tone: "teal" },
          { label: "Phòng", value: <AnimatedNumber value={o.totalRooms} format="number" />, icon: DoorOpen, tone: "sky" },
          { label: "Người thuê", value: <AnimatedNumber value={o.totalTenants} format="number" />, icon: Users, tone: "coral" },
        ]}
      />

      <Link
        href="/admin/monitoring"
        className="motion-press flex items-center gap-4 rounded-3xl border border-border bg-surface px-5 py-4 shadow-card hover:border-brand"
      >
        <IconTile icon={Activity} tone="sky" size="sm" />
        <span className="min-w-0 flex-1">
          <span className="block text-[16px] font-semibold">Giám sát hệ thống</span>
          <span className="block text-[14px] text-muted-foreground-subtle">Lỗi webhook SePay, giao dịch chưa khớp, lượt dùng AI và tác vụ định kỳ</span>
        </span>
        <ChevronRight className="size-5 text-muted-foreground" aria-hidden />
      </Link>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>
              <IconTile icon={TrendingUp} tone="teal" size="sm" /> Số chủ nhà theo tháng
            </CardTitle>
            <SeeAll href="/admin/reports">Báo cáo</SeeAll>
          </CardHeader>
          <CardContent>
            <ul className="flex h-44 items-end gap-3" aria-label="Số chủ nhà theo tháng">
              {growth.map((g, i) => (
                <li key={g.period} className="flex h-full flex-1 flex-col items-center justify-end gap-1.5">
                  <span className="text-[13px] font-bold tabular-nums">{g.owners}</span>
                  <span
                    aria-hidden
                    className={cn("w-full max-w-12 animate-fade-up rounded-t-xl", i === growth.length - 1 ? "bg-chart-1" : "bg-chart-2")}
                    style={{ height: `${Math.max(6, (g.owners / maxGrowth) * 110)}px`, animationDelay: `${i * 60}ms` }}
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
              <IconTile icon={Package} tone="amber" size="sm" /> Gói đang dùng
            </CardTitle>
            <SeeAll href="/admin/plans" />
          </CardHeader>
          <CardContent>
            {subs.length === 0 ? (
              <p className="text-[15px] text-muted-foreground-subtle">Chưa có chủ nhà nào đăng ký gói.</p>
            ) : (
              <Stagger as="ul" className="space-y-4">
                {subs.map(([code, n], i) => (
                  <li key={code}>
                    <ShareBar label={planName.get(code) ?? code} value={n} max={maxSub} suffix="chủ nhà" tone={tones[i % tones.length]} />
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
