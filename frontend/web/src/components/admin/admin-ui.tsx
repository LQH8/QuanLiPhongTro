import * as React from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { formatNumber } from "@smarthost/shared";
import { IconTile, type TileTone } from "@/components/ui/icon-tile";
import { cn } from "@/lib/utils";

/** Admin page title: colour tile, display heading, optional count line and actions. */
export function AdminTitle({
  title,
  icon,
  tone = "navy",
  sub,
  actions,
}: {
  title: string;
  icon?: React.ComponentType<{ className?: string }>;
  tone?: TileTone;
  sub?: React.ReactNode;
  actions?: React.ReactNode;
}) {
  return (
    <header className="mb-5 flex animate-fade-up flex-wrap items-center gap-3.5">
      {icon ? <IconTile icon={icon} tone={tone} size="lg" /> : null}
      {/* real basis: on a phone the actions wrap below instead of squeezing the title to one word per line */}
      <div className="min-w-0 flex-1 basis-[14rem]">
        <h1 className="font-display text-[26px] font-extrabold leading-tight tracking-tight text-primary sm:text-[30px]">{title}</h1>
        {sub ? <p className="mt-0.5 text-[15px] text-muted-foreground-subtle">{sub}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
  );
}

export function SeeAll({ href, children = "Xem hết" }: { href: string; children?: React.ReactNode }) {
  return (
    <Link href={href} className="group inline-flex min-h-11 items-center gap-0.5 rounded-lg px-1 text-[15px] font-semibold text-secondary hover:text-secondary-hover">
      {children} <ChevronRight className="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden />
    </Link>
  );
}

/**
 * One row of figures inside a single card (dividers between) — used instead of a row of identical KPI cards.
 * Values are nodes so figures can count up (<AnimatedNumber> keeps an exact sr-only copy).
 */
export function FigureStrip({ items, className }: { items: Array<{ label: string; value: React.ReactNode; icon: React.ComponentType<{ className?: string }>; tone: TileTone; hint?: string }>; className?: string }) {
  return (
    <div className={cn("grid grid-cols-2 overflow-hidden rounded-3xl border border-border bg-surface shadow-card lg:grid-cols-4", className)}>
      {items.map((it, i) => (
        <div
          key={it.label}
          className={cn(
            "flex min-w-0 items-center gap-3 p-4 sm:p-5",
            i % 2 === 1 && "border-l border-border",
            i >= 2 && "border-t border-border lg:border-t-0",
            i === 2 && "lg:border-l",
          )}
        >
          <IconTile icon={it.icon} tone={it.tone} />
          {/* one <dl> per figure: the icon tile sits outside it (a <dl> may only hold dt/dd groups) */}
          <dl className="min-w-0">
            <dt className="text-[13px] text-muted-foreground-subtle">{it.label}</dt>
            <dd className="font-display text-[22px] font-extrabold tabular-nums leading-tight text-foreground sm:text-[24px]">{it.value}</dd>
            {it.hint ? <dd className="truncate text-[12px] text-muted-foreground">{it.hint}</dd> : null}
          </dl>
        </div>
      ))}
    </div>
  );
}

/**
 * @deprecated kept for compatibility — prefer FigureStrip (one card, several figures).
 */
export function AdminStat({
  label,
  value,
  icon,
  iconTone = "blue",
  tone = "default",
}: {
  label: string;
  value: React.ReactNode;
  icon?: React.ComponentType<{ className?: string }>;
  iconTone?: TileTone;
  tone?: "default" | "warning" | "success";
}) {
  return (
    <div className="flex min-w-0 items-start gap-3 rounded-2xl border border-border bg-surface p-4 shadow-card">
      {icon ? <IconTile icon={icon} tone={iconTone} /> : null}
      <div className="min-w-0">
        <p className="text-sm text-muted-foreground-subtle">{label}</p>
        <p
          className={cn(
            "mt-0.5 break-words font-display text-2xl font-extrabold tabular-nums",
            tone === "default" && "text-foreground",
            tone === "success" && "text-success-strong",
            tone === "warning" && "text-warning-strong",
          )}
        >
          {value}
        </p>
      </div>
    </div>
  );
}

/** Horizontal share bar (plan mix, …): label, count, bar filled by share of the max. */
export function ShareBar({ label, value, max, tone = "brand", suffix }: { label: string; value: number; max: number; tone?: "brand" | "info" | "warning" | "coral" | "success"; suffix?: string }) {
  const pct = max > 0 ? Math.round((value / max) * 100) : 0;
  const fill = { brand: "bg-chart-1", info: "bg-chart-4", warning: "bg-chart-3", coral: "bg-chart-5", success: "bg-success" }[tone];
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3 text-[15px]">
        <span className="font-semibold">{label}</span>
        <span className="tabular-nums text-muted-foreground-subtle">
          <span className="font-bold text-foreground">{formatNumber(value)}</span> {suffix}
        </span>
      </div>
      <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-surface-muted" aria-hidden>
        <div className={cn("h-full origin-left animate-fade-in rounded-full", fill)} style={{ width: `${Math.max(pct, value ? 4 : 0)}%` }} />
      </div>
    </div>
  );
}
