import Link from "next/link";
import { Check } from "lucide-react";
import { formatVND } from "@smarthost/shared";
import { buttonVariants } from "@/components/ui/button";
import { getDataSource } from "@/lib/data";
import { cn } from "@/lib/utils";
import { Reveal } from "./reveal";

export async function PricingPlans() {
  let plans;
  try {
    plans = await (await getDataSource()).listSubscriptionPlans();
  } catch {
    return <p className="mt-8 rounded-xl border border-border bg-surface p-6 text-base text-muted-foreground-subtle">Bảng giá đang cập nhật.</p>;
  }
  return (
    // monthly price only (no yearly toggle on the landing page): the cards simply stagger in on scroll
    <Reveal as="ul" group className="mt-8 grid gap-4 lg:grid-cols-3">
      {plans.map((p) => {
        const featured = p.code === "pro";
        return (
          <li key={p.id} className={cn("flex flex-col rounded-2xl border bg-surface p-6 shadow-card", featured ? "border-2 border-secondary" : "border-border")}>
            <h3 className="flex flex-wrap items-center justify-between gap-2 text-xl font-semibold text-foreground">
              {p.name}
              {featured ? <span className="rounded-full bg-secondary-soft px-2.5 py-1 text-[13px] font-semibold text-secondary-hover">Nhiều chủ trọ chọn</span> : null}
            </h3>
            <p className="mt-1 text-[15px] text-muted-foreground-subtle">{p.description}</p>
            <p className="mt-5 flex items-baseline gap-1.5">
              <span className="text-[32px] font-semibold tabular-nums text-foreground">{p.price_monthly_amount ? formatVND(p.price_monthly_amount) : "0 ₫"}</span>
              <span className="text-[15px] text-muted-foreground">/tháng</span>
            </p>
            <ul className="mt-5 flex-1 space-y-2.5 text-[15px]">
              {p.features.map((f) => (
                <li key={f} className="flex items-start gap-2.5">
                  <Check className="mt-0.5 size-[18px] shrink-0 text-success-strong" aria-hidden />
                  {f}
                </li>
              ))}
            </ul>
            <Link href="/register" className={cn(buttonVariants({ variant: featured ? "primary" : "secondary", size: "lg" }), "mt-6 w-full")}>
              Chọn gói {p.name}
            </Link>
          </li>
        );
      })}
    </Reveal>
  );
}
