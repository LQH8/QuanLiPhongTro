import { CircleCheck } from "lucide-react";
import { formatDate, formatVND, SUBSCRIPTION_STATUS } from "@smarthost/shared";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { StatusBadge, Badge } from "@/components/ui/badge";
import { ownerContext } from "@/lib/page";
import { cn } from "@/lib/utils";

export const metadata = { title: "Gói dịch vụ" };

function Usage({ label, used, limit }: { label: string; used: number; limit: number | null }) {
  const pct = limit ? Math.min(100, (used / limit) * 100) : 0;
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-[15px] text-muted-foreground-subtle">{label}</span>
        <span className="text-[15px] tabular-nums text-foreground">
          {used} / {limit ?? "Không giới hạn"}
        </span>
      </div>
      <div className="mt-2 h-2 overflow-hidden rounded-full bg-surface-muted" role="progressbar" aria-label={label} aria-valuenow={used} aria-valuemin={0} aria-valuemax={limit ?? undefined}>
        <div className={cn("h-full rounded-full", pct > 90 ? "bg-danger" : pct > 70 ? "bg-warning" : "bg-primary")} style={{ width: `${limit ? pct : 8}%` }} />
      </div>
    </div>
  );
}

export default async function SubscriptionPage() {
  const { ds, ownerId } = await ownerContext("subscription.manage");
  const [sub, plans] = await Promise.all([ds.getOwnerSubscription(ownerId), ds.listSubscriptionPlans()]);
  return (
    <>
      <PageHeader title="Gói dịch vụ" />
      {sub ? (
        <Card className="mb-6">
          <CardHeader>
            <div>
              <div className="flex items-center gap-2">
                <CardTitle>Gói {sub.plan.name}</CardTitle>
                <StatusBadge status={sub.status} map={SUBSCRIPTION_STATUS} />
              </div>
              <p className="mt-1.5 text-[14px] text-muted-foreground">
                Chu kỳ {formatDate(sub.current_period_start)} – {formatDate(sub.current_period_end)} · {formatVND(sub.plan.price_monthly_amount)}/tháng
              </p>
            </div>
          </CardHeader>
          <CardContent className="grid gap-x-10 gap-y-6 sm:grid-cols-2">
            <Usage label="Khu trọ" used={sub.usage.properties} limit={sub.plan.max_properties} />
            <Usage label="Phòng" used={sub.usage.rooms} limit={sub.plan.max_rooms} />
            <Usage label="Nhân viên" used={sub.usage.employees} limit={sub.plan.max_employees} />
            <Usage label="Lượt dùng AI tháng này" used={sub.usage.aiRequests} limit={sub.plan.ai_monthly_quota} />
          </CardContent>
        </Card>
      ) : null}
      <div className="grid gap-4 lg:grid-cols-3">
        {plans.map((p) => {
          const current = sub?.plan_id === p.id;
          return (
            <Card key={p.id} className={cn("flex flex-col", current && "border-2 border-secondary")}>
              <CardHeader>
                <CardTitle>{p.name}</CardTitle>
                {current ? <Badge tone="info">Đang dùng</Badge> : null}
              </CardHeader>
              <CardContent className="flex flex-1 flex-col">
                <p className="flex items-baseline gap-1.5"><span className="text-[28px] font-semibold tabular-nums text-foreground">{p.price_monthly_amount ? formatVND(p.price_monthly_amount) : "0 ₫"}</span><span className="text-[14px] text-muted-foreground">/tháng</span></p>
                <p className="mt-1.5 text-[15px] text-muted-foreground">{p.description}</p>
                <ul className="mt-4 space-y-2 text-[15px]">
                  {p.features.map((f) => (
                    <li key={f} className="flex items-start gap-2"><CircleCheck className="mt-0.5 size-4 shrink-0 text-success-strong" aria-hidden />{f}</li>
                  ))}
                </ul>
                <p className="mt-auto pt-5 text-[13px] text-muted-foreground">
                  {current ? "Gói đang dùng" : "Liên hệ Homi để đổi gói"}
                </p>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </>
  );
}
