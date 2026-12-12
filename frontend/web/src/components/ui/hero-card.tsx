import * as React from "react";
import { cn } from "@/lib/utils";

/**
 * Hero surface for the money moments (Tổng doanh thu, Hóa đơn tháng này, VietQR): deep-teal gradient, faint
 * architectural pattern, teal-tinted shadow. Children use text-hero-foreground / text-hero-muted.
 */
export function HeroCard({ className, children, as: Tag = "section", ...rest }: React.HTMLAttributes<HTMLElement> & { as?: "section" | "div" | "article" }) {
  return (
    <Tag className={cn("surface-hero rounded-3xl p-5 sm:p-6", className)} {...rest}>
      {children}
    </Tag>
  );
}

/** Small translucent chip for use on hero surfaces. */
export function HeroChip({ className, children, tone = "default" }: { className?: string; children: React.ReactNode; tone?: "default" | "danger" | "warning" }) {
  const toneCls = {
    default: "bg-hero-foreground/15 text-hero-foreground ring-hero-foreground/20",
    danger: "bg-danger-strong text-on-strong ring-on-strong/25",
    warning: "bg-window text-primary ring-window/40",
  }[tone];
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[13px] font-semibold ring-1 ring-inset", toneCls, className)}>
      {children}
    </span>
  );
}
