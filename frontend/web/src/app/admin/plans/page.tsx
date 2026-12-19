import { Check, Package, Sparkles } from "lucide-react";
import { formatNumber, formatVND } from "@smarthost/shared";
import { Card } from "@/components/ui/card";
import { Badge, StatusIcon } from "@/components/ui/badge";
import { Stagger } from "@/components/motion/stagger";
import { AdminTitle } from "@/components/admin/admin-ui";
import { PlanFormDialog } from "@/components/admin/plan-form-dialog";
import { adminContext } from "@/lib/page";
import { cn } from "@/lib/utils";

export const metadata = { title: "Gói dịch vụ" };

const lim = (v: number | null, unit: string) => (v === null ? `Không giới hạn ${unit}` : `${formatNumber(v)} ${unit}`);

export default async function AdminPlansPage() {
  const { ds } = await adminContext();
  const [plans, o] = await Promise.all([ds.listAllSubscriptionPlans(), ds.getPlatformOverview()]);
  const sorted = [...plans].sort((a, b) => a.sort_order - b.sort_order);
  const top = sorted.reduce<string | null>((best, p) => ((o.activeSubscriptions[p.code] ?? 0) > (o.activeSubscriptions[best ?? ""] ?? 0) ? p.code : best), null);
  return (
    <>
      <AdminTitle title="Gói dịch vụ" icon={Package} tone="amber" sub={`${plans.filter((p) => p.is_active).length}/${plans.length} gói đang bán`} actions={<PlanFormDialog />} />
      <Stagger as="ul" className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {sorted.map((p) => {
          const n = o.activeSubscriptions[p.code] ?? 0;
          const featured = p.code === top && n > 0;
          return (
            <li key={p.id}>
              <Card accent={featured ? "brand" : undefined} className={cn("flex h-full flex-col p-6", featured && "ring-2 ring-brand/30", !p.is_active && "opacity-70")}>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="font-display text-[22px] font-extrabold text-primary">{p.name}</p>
                    {p.description ? <p className="mt-0.5 text-[14px] text-muted-foreground-subtle">{p.description}</p> : null}
                  </div>
                  <Badge tone={p.is_active ? "success" : "neutral"}>
                    <StatusIcon tone={p.is_active ? "success" : "neutral"} />
                    {p.is_active ? "Đang bán" : "Ngừng bán"}
                  </Badge>
                </div>
                <p className="mt-5">
                  <span className="font-display text-[34px] font-extrabold leading-none tabular-nums">{p.price_monthly_amount ? formatVND(p.price_monthly_amount) : "Miễn phí"}</span>
                  {p.price_monthly_amount ? <span className="text-[15px] text-muted-foreground-subtle">/tháng</span> : null}
                </p>
                {p.price_yearly_amount ? <p className="mt-1 text-[14px] text-muted-foreground-subtle">{formatVND(p.price_yearly_amount)}/năm</p> : null}
                <ul className="mt-5 flex-1 space-y-2 text-[15px]">
                  {[lim(p.max_properties, "khu trọ"), lim(p.max_rooms, "phòng"), lim(p.max_employees, "nhân viên"), lim(p.ai_monthly_quota, "lượt AI/tháng"), ...p.features].map((f, i) => (
                    <li key={`${i}-${f}`} className="flex items-start gap-2">
                      <Check className="mt-0.5 size-4 shrink-0 text-success-strong" aria-hidden /> {f}
                    </li>
                  ))}
                </ul>
                <p className={cn("mt-5 flex items-center gap-2 rounded-2xl px-4 py-3 text-[15px] font-semibold", featured ? "bg-brand-soft text-brand-strong" : "bg-surface-muted text-foreground")}>
                  {featured ? <Sparkles className="size-4" aria-hidden /> : null}
                  {n} chủ nhà đang dùng{featured ? " · phổ biến nhất" : ""}
                </p>
                <div className="mt-3 flex justify-end">
                  <PlanFormDialog plan={p} />
                </div>
              </Card>
            </li>
          );
        })}
      </Stagger>
    </>
  );
}
