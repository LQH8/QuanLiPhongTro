import { BarChart3, Building2, DoorOpen, Repeat, ShieldCheck, Wallet } from "lucide-react";
import { formatPeriodShort } from "@smarthost/shared";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { IconTile } from "@/components/ui/icon-tile";
import { AnimatedNumber } from "@/components/motion/animated-number";
import { Stagger } from "@/components/motion/stagger";
import { AdminStat, AdminTitle } from "@/components/admin/admin-ui";
import { adminContext } from "@/lib/page";

export const metadata = { title: "Báo cáo" };

export default async function AdminReportsPage() {
  const { ds } = await adminContext();
  const [o, plans] = await Promise.all([ds.getPlatformOverview(), ds.listSubscriptionPlans()]);
  const mrr = plans.reduce((s, p) => s + (o.activeSubscriptions[p.code] ?? 0) * p.price_monthly_amount, 0);
  const max = Math.max(1, ...o.ownerGrowth.map((g) => g.owners));
  return (
    <div className="space-y-5">
      <AdminTitle title="Báo cáo" icon={BarChart3} tone="blue" />
      <Stagger className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <AdminStat label="Thu phí gói / tháng (ước tính)" value={<AnimatedNumber value={mrr} />} icon={Repeat} iconTone="green" />
        <AdminStat label="Tiền phòng tháng này" value={<AnimatedNumber value={o.monthGmvAmount} />} icon={Wallet} iconTone="green" />
        <AdminStat
          label="Phòng / chủ nhà"
          value={o.totalOwners ? (o.totalRooms / o.totalOwners).toFixed(1).replace(".", ",") : "Chưa có"}
          icon={DoorOpen}
          iconTone="blue"
        />
        <AdminStat
          label="Chờ xác minh"
          value={<AnimatedNumber value={o.pendingVerifications} format="number" />}
          icon={ShieldCheck}
          iconTone="amber"
          tone={o.pendingVerifications ? "warning" : "default"}
        />
      </Stagger>
      <Card>
        <CardHeader>
          <CardTitle>
            <IconTile icon={Building2} tone="navy" size="sm" /> Số chủ nhà theo tháng
          </CardTitle>
        </CardHeader>
        <CardContent>
          <ul className="flex h-52 items-end gap-3" aria-label="Số chủ nhà theo tháng">
            {o.ownerGrowth.map((g) => (
              <li key={g.period} className="flex flex-1 flex-col items-center gap-1.5">
                <span className="text-[13px] font-semibold tabular-nums">{g.owners}</span>
                <span className="w-full max-w-16 rounded-t-md bg-chart-1" style={{ height: `${(g.owners / max) * 150}px` }} aria-hidden />
                <span className="text-[13px] text-muted-foreground">{formatPeriodShort(g.period)}</span>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}
