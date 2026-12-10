import Link from "next/link";
import { Building2, DoorOpen, Package, ShieldCheck, Users, Wallet } from "lucide-react";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { IconTile } from "@/components/ui/icon-tile";
import { AnimatedNumber } from "@/components/motion/animated-number";
import { Stagger } from "@/components/motion/stagger";
import { buttonVariants } from "@/components/ui/button";
import { AdminStat, AdminTitle, SeeAll } from "@/components/admin/admin-ui";
import { adminContext } from "@/lib/page";
import { cn } from "@/lib/utils";

export const metadata = { title: "Quản trị hệ thống" };

export default async function AdminOverviewPage() {
  const { ds } = await adminContext();
  const [o, plans] = await Promise.all([ds.getPlatformOverview(), ds.listSubscriptionPlans()]);
  const planName = new Map(plans.map((p) => [p.code, p.name]));
  const pending = o.pendingVerifications;
  return (
    <div className="space-y-5">
      <AdminTitle title="Tổng quan" />

      {/* The one job an admin does daily: review landlords */}
      <Card className={cn(pending ? "border-warning/40" : undefined)}>
        <div className="flex flex-wrap items-center gap-4 px-5 py-4">
          <IconTile icon={ShieldCheck} tone={pending ? "amber" : "green"} size="lg" />
          <div className="min-w-0 flex-1">
            <p className="text-[17px] font-semibold">{pending ? `${pending} hồ sơ chờ xác minh` : "Không có hồ sơ chờ xác minh"}</p>
            <p className="text-[15px] text-muted-foreground-subtle">{o.activeOwners}/{o.totalOwners} chủ nhà đang có gói</p>
          </div>
          <Link href="/admin/verifications" className={cn(buttonVariants({ variant: pending ? "primary" : "secondary", size: "lg" }), "w-full sm:w-auto")}>
            {pending ? "Duyệt hồ sơ" : "Xem hồ sơ"}
          </Link>
        </div>
      </Card>

      <Stagger className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <AdminStat label="Chủ nhà" value={<AnimatedNumber value={o.totalOwners} format="number" />} icon={Building2} iconTone="navy" />
        <AdminStat
          label="Khu trọ / phòng"
          value={
            <>
              <AnimatedNumber value={o.totalProperties} format="number" /> / <AnimatedNumber value={o.totalRooms} format="number" />
            </>
          }
          icon={DoorOpen}
          iconTone="blue"
        />
        <AdminStat label="Người thuê" value={<AnimatedNumber value={o.totalTenants} format="number" />} icon={Users} iconTone="navy" />
        <AdminStat label="Tiền phòng tháng này" value={<AnimatedNumber value={o.monthGmvAmount} />} icon={Wallet} iconTone="green" tone="success" />
      </Stagger>

      <Card>
        <CardHeader>
          <CardTitle>
            <IconTile icon={Package} tone="blue" size="sm" /> Gói đang dùng
          </CardTitle>
          <SeeAll href="/admin/plans" />
        </CardHeader>
        <Stagger as="ul" className="grid gap-2.5 px-5 pb-5 pt-3 sm:grid-cols-3">
          {Object.entries(o.activeSubscriptions).map(([code, n]) => (
            <li key={code} className="flex items-center justify-between gap-3 rounded-xl bg-surface-muted px-4 py-3">
              <span className="text-[15px] font-medium">{planName.get(code) ?? code}</span>
              <span className="text-[17px] font-semibold tabular-nums">
                {n} <span className="text-[13px] font-normal text-muted-foreground">chủ nhà</span>
              </span>
            </li>
          ))}
        </Stagger>
      </Card>
    </div>
  );
}
