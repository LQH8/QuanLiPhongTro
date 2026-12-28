import type * as React from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";

export type ChipTone = "brand" | "danger" | "success" | "warning" | "info" | "coral" | "neutral";
const ACTIVE: Record<ChipTone, string> = {
  brand: "bg-secondary text-secondary-foreground shadow-button",
  danger: "bg-danger-strong text-on-strong shadow-card",
  success: "bg-success-strong text-on-strong shadow-card",
  warning: "bg-warning-strong text-on-strong shadow-card",
  info: "bg-info-strong text-on-strong shadow-card",
  coral: "bg-coral-strong text-on-strong shadow-card",
  neutral: "bg-muted-foreground text-on-strong shadow-card",
};
const DOT: Record<ChipTone, string> = { brand: "bg-brand", danger: "bg-danger", success: "bg-success", warning: "bg-warning", info: "bg-info", coral: "bg-coral", neutral: "bg-border-strong" };

/**
 * Pill filter chips (server links → query-param filtering). The active chip fills with its tone colour; inactive
 * chips with a tone show a small dot of that colour (the label always says what it is). Count is optional.
 */
export function FilterChips({
  items,
  label,
  className,
}: {
  items: Array<{ href: string; label: string; count?: number; active: boolean; tone?: ChipTone; /** replaces the tone dot (e.g. the Bảo trì wrench) */ mark?: React.ReactNode }>;
  label: string;
  className?: string;
}) {
  return (
    <nav aria-label={label} className={cn("-mx-1 flex gap-2 overflow-x-auto px-1 pb-1", className)}>
      {items.map((it) => {
        const tone = it.tone ?? "brand";
        return (
          <Link
            key={it.href}
            href={it.href}
            scroll={false}
            aria-current={it.active ? "page" : undefined}
            className={cn(
              "motion-press inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full border px-4 text-[15px] font-semibold transition-[background-color,box-shadow,color]",
              it.active ? cn("border-transparent", ACTIVE[tone]) : "border-border bg-surface text-foreground hover:border-border-strong hover:shadow-card",
            )}
          >
            {!it.active && it.mark ? it.mark : !it.active && it.tone ? <span className={cn("size-2 rounded-full", DOT[tone])} aria-hidden /> : null}
            {it.label}
            {typeof it.count === "number" ? (
              <span className={cn("rounded-full px-2 py-0.5 text-[13px] font-bold tabular-nums", it.active ? "bg-surface text-brand-strong" : "bg-surface-muted text-muted-foreground-subtle")}>{it.count}</span>
            ) : null}
          </Link>
        );
      })}
    </nav>
  );
}
