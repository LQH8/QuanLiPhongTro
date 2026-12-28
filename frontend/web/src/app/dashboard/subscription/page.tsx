import { Building2, CalendarDays, CircleCheck, Crown, DoorOpen, Sparkles, UserCog } from "lucide-react";
import { daysBetween, formatDate, formatVND, SUBSCRIPTION_STATUS, todayVN } from "@smarthost/shared";
import { Card } from "@/components/ui/card";
import { HeroCard, HeroChip } from "@/components/ui/hero-card";
import { IconTile, type TileTone } from "@/components/ui/icon-tile";
import { PageHeader } from "@/components/ui/page-header";
import { StatusBadge, StatusIcon } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/states";
import { ProgressFill } from "@/components/motion/progress-fill";
import { Stagger } from "@/components/motion/stagger";
import { PlanRequestButton } from "@/components/owner/plan-request-button";
import { ownerContext } from "@/lib/page";
import { cn } from "@/lib/utils";

export const metadata = { title: "Gói dịch vụ" };

function Quota({ label, used, limit, icon, tone }: { label: string; used: number; limit: number | null; icon: typeof DoorOpen; tone: TileTone }) {
  const pct = limit ? Math.min(100, (used / limit) * 100) : 0;
  const state = !limit ? "neutral" : pct >= 100 ? "danger" : pct > 80 ? "warning" : "success";
  return (
    <div className="rounded-2xl border border-border bg-surface p-4">
      <div className="flex items-center gap-3">
        <IconTile icon={icon} tone={tone} size="sm" />
        <span className="flex-1 text-[15px] font-semibold">{label}</span>
        <span className="text-[15px] font-bold tabular-nums">
          {used}
          <span className="font-medium text-muted-foreground-subtle"> / {limit ?? "∞"}</span>
        </span>
      </div>
      {limit ? (
        <ProgressFill
          percent={pct}
          label={`${label}: đã dùng ${used} trên ${limit}`}
          tone={state === "danger" ? "danger" : state === "warning" ? "warning" : "brand"}
          className="mt-3 h-2.5"
        />
      ) : (
        <div className="mt-3 h-2.5 rounded-full bg-brand-soft" aria-hidden />
      )}
      <p
        className={cn(
          "mt-2 flex items-center gap-1 text-[13px] font-medium",
          state === "danger" ? "text-danger-strong" : state === "warning" ? "text-warning-strong" : "text-muted-foreground-subtle",
        )}
      >
        {state === "neutral" ? (
          "Không giới hạn"
        ) : (
          <>
            <StatusIcon tone={state} />
            {state === "danger" ? "Đã hết hạn mức — nâng gói để thêm" : state === "warning" ? `Sắp hết: còn ${Math.max(0, (limit ?? 0) - used)}` : `Còn ${Math.max(0, (limit ?? 0) - used)}`}
          </>
        )}
      </p>
    </div>
  );
}

/** How to reach Homi to change plan: only shown when the deployment configured a contact. */
function PlanContact() {
  const email = process.env.NEXT_PUBLIC_CONTACT_EMAIL;
  const phone = process.env.NEXT_PUBLIC_CONTACT_PHONE;
  if (!email && !phone) return null;
  return (
    <p className="mb-4 text-[15px]">
      Muốn đổi gói, liên hệ Homi:{" "}
      {phone ? <a href={`tel:${phone}`} className="font-bold text-secondary hover:underline">{phone}</a> : null}
      {phone && email ? " hoặc " : null}
      {email ? <a href={`mailto:${email}`} className="font-bold text-secondary hover:underline">{email}</a> : null}
      . Quản trị viên sẽ kích hoạt gói cho tài khoản của bạn.
    </p>
  );
}

export default async function SubscriptionPage() {
  const { ds, ownerId } = await ownerContext("subscription.manage");
  const [sub, plans] = await Promise.all([ds.getOwnerSubscription(ownerId), ds.listSubscriptionPlans()]);
  const free = plans.find((p) => p.code === "free");
  const daysLeft = sub ? Math.max(0, daysBetween(todayVN(), sub.current_period_end.slice(0, 10))) : 0;
  return (
    <>
      <PageHeader title="Gói dịch vụ" description="Hạn mức theo gói được kiểm tra ở máy chủ mỗi khi bạn thêm khu trọ, phòng, nhân viên hay dùng Trợ lý AI." />
      {sub ? (
        <div className="mb-6 grid gap-5 lg:grid-cols-5">
          <HeroCard className="animate-fade-up lg:col-span-2">
            <div className="relative flex items-center justify-between gap-3">
              <HeroChip>
                <Crown className="size-4" aria-hidden /> Gói hiện tại
              </HeroChip>
              <span className="rounded-full bg-surface px-2.5 py-1">
                <StatusBadge status={sub.status} map={SUBSCRIPTION_STATUS} className="border-0 bg-transparent p-0" />
              </span>
            </div>
            <p className="relative mt-4 font-display text-[40px] font-extrabold leading-none tracking-tight">{sub.plan.name}</p>
            <p className="relative mt-2 text-[17px] font-semibold tabular-nums text-hero-muted">
              {sub.plan.price_monthly_amount ? `${formatVND(sub.plan.price_monthly_amount)}/tháng` : "Miễn phí"}
            </p>
            <div className="relative mt-5 flex items-center gap-3 rounded-2xl bg-hero-foreground/10 p-3 ring-1 ring-inset ring-hero-foreground/15">
              <CalendarDays className="size-5 shrink-0" aria-hidden />
              <p className="text-[14px] leading-snug">
                Chu kỳ {formatDate(sub.current_period_start)} – {formatDate(sub.current_period_end)}
                <span className="block font-bold">Còn {daysLeft} ngày</span>
              </p>
            </div>
          </HeroCard>
          <Stagger className="grid gap-3 sm:grid-cols-2 lg:col-span-3">
            <Quota label="Khu trọ" used={sub.usage.properties} limit={sub.plan.max_properties} icon={Building2} tone="teal" />
            <Quota label="Phòng" used={sub.usage.rooms} limit={sub.plan.max_rooms} icon={DoorOpen} tone="sky" />
            <Quota label="Nhân viên" used={sub.usage.employees} limit={sub.plan.max_employees} icon={UserCog} tone="amber" />
            <Quota label="Lượt AI tháng này" used={sub.usage.aiRequests} limit={sub.plan.ai_monthly_quota} icon={Sparkles} tone="coral" />
          </Stagger>
        </div>
      ) : (
        <Card className="mb-6">
          <EmptyState
            icon={Crown}
            title={`Bạn đang dùng gói ${free?.name ?? "miễn phí"}`}
            description={
              free
                ? `Tối đa ${free.max_properties ?? "không giới hạn"} khu trọ, ${free.max_rooms ?? "không giới hạn"} phòng, ${free.max_employees ?? "không giới hạn"} nhân viên. Cần nhiều hơn thì đổi sang gói bên dưới.`
                : "Cần thêm khu trọ, phòng hay nhân viên thì đổi sang gói bên dưới."
            }
          />
        </Card>
      )}

      <h2 className="mb-3 font-display text-[20px] font-bold text-primary">Các gói của Homi</h2>
      <p className="mb-3 text-[15px] text-muted-foreground-subtle">Bấm “Yêu cầu đổi gói”, quản trị Homi sẽ liên hệ với bạn rồi mới đổi. Gói hiện tại giữ nguyên cho tới lúc đó.</p>
      <PlanContact />
      <Stagger className="grid gap-4 lg:grid-cols-3">
        {plans.map((p) => {
          const current = sub ? sub.plan_id === p.id : p.code === "free";
          return (
            <Card key={p.id} interactive={!current} accent={current ? "brand" : undefined} className={cn("flex flex-col p-5", current && "ring-2 ring-brand/40")}>
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-[20px] font-bold">{p.name}</h3>
                {current ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-brand-soft px-2.5 py-0.5 text-[13px] font-bold text-brand-strong">
                    <CircleCheck className="size-3.5" aria-hidden /> Đang dùng
                  </span>
                ) : null}
              </div>
              <p className="mt-3 flex items-baseline gap-1.5">
                <span className="font-display text-[30px] font-extrabold tabular-nums">{p.price_monthly_amount ? formatVND(p.price_monthly_amount) : "0 ₫"}</span>
                <span className="text-[14px] text-muted-foreground">/tháng</span>
              </p>
              {p.price_yearly_amount ? <p className="text-[13px] text-muted-foreground-subtle">hoặc {formatVND(p.price_yearly_amount)}/năm</p> : null}
              {p.description ? <p className="mt-2 text-[15px] text-muted-foreground-subtle">{p.description}</p> : null}
              <ul className="mt-4 space-y-2 border-t border-border pt-4 text-[15px]">
                {p.features.map((f) => (
                  <li key={f} className="flex items-start gap-2">
                    <CircleCheck className="mt-0.5 size-4 shrink-0 text-success-strong" aria-hidden />
                    {f}
                  </li>
                ))}
              </ul>
              <div className="mt-auto pt-5">
                {current ? <p className="text-[13px] font-medium text-muted-foreground-subtle">Gói bạn đang dùng</p> : <PlanRequestButton planCode={p.code} planName={p.name} />}
              </div>
            </Card>
          );
        })}
      </Stagger>
    </>
  );
}
