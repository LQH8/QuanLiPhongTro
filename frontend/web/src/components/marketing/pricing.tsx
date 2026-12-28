import Link from "next/link";
import { Check } from "lucide-react";
import { formatVND } from "@smarthost/shared";
import { buttonVariants } from "@/components/ui/button";
import { getDataSource } from "@/lib/data";
import { cn } from "@/lib/utils";
import { Reveal } from "./reveal";

/** Plans from subscription_plans (monthly price). The "pro" plan is the featured hero card. */
export async function PricingPlans() {
  let plans;
  try {
    plans = await (await getDataSource()).listSubscriptionPlans();
  } catch {
    return <p className="mt-8 rounded-2xl border border-border bg-surface p-6 text-base text-muted-foreground-subtle">Bảng giá đang cập nhật, vui lòng quay lại sau.</p>;
  }
  return (
    <Reveal as="ul" group className="mt-10 grid items-stretch gap-4 lg:grid-cols-3">
      {plans.map((p) => {
        const featured = p.code === "pro";
        return (
          <li
            key={p.id}
            className={cn(
              "motion-lift flex flex-col rounded-3xl p-6 sm:p-7",
              featured ? "surface-hero lg:-my-3 lg:py-10" : "border border-border bg-surface shadow-card",
            )}
          >
            <h3 className={cn("flex flex-wrap items-center justify-between gap-2 font-display text-2xl font-bold", featured ? "text-hero-foreground" : "text-primary")}>
              {p.name}
              {featured ? (
                <span className="rounded-full bg-window px-3 py-1 text-[13px] font-bold text-primary">Nhiều chủ trọ chọn</span>
              ) : null}
            </h3>
            <p className={cn("mt-1 text-[15px]", featured ? "text-hero-muted" : "text-muted-foreground-subtle")}>{p.description}</p>
            <p className="mt-6 flex items-baseline gap-1.5">
              <span className={cn("font-display text-[40px] font-extrabold leading-none tracking-tight tabular-nums", featured ? "text-hero-foreground" : "text-foreground")}>
                {p.price_monthly_amount ? formatVND(p.price_monthly_amount) : "0 ₫"}
              </span>
              <span className={cn("text-[15px]", featured ? "text-hero-muted" : "text-muted-foreground")}>/tháng</span>
            </p>
            <ul className="mt-6 flex-1 space-y-3 text-[15px]">
              {p.features.map((f) => (
                <li key={f} className="flex items-start gap-2.5">
                  <span className={cn("mt-0.5 grid size-5 shrink-0 place-items-center rounded-full", featured ? "bg-hero-foreground/20 text-hero-foreground" : "bg-success-soft text-success-strong")}>
                    <Check className="size-3.5" aria-hidden />
                  </span>
                  <span className={featured ? "text-hero-foreground" : undefined}>{f}</span>
                </li>
              ))}
            </ul>
            <Link href="/register" className={cn(buttonVariants({ variant: featured ? "hero" : "secondary", size: "lg" }), "mt-7 w-full")}>
              Chọn gói {p.name}
            </Link>
          </li>
        );
      })}
    </Reveal>
  );
}
