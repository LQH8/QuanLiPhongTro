import * as React from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { IconTile, type TileTone } from "@/components/ui/icon-tile";
import { cn } from "@/lib/utils";

/** Admin page title: optional icon tile, short heading, optional count line and actions. */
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
  sub?: string;
  actions?: React.ReactNode;
}) {
  return (
    <header className="mb-5 flex flex-wrap items-center gap-3">
      {icon ? <IconTile icon={icon} tone={tone} /> : null}
      <div className="min-w-0 flex-1">
        <h1 className="text-2xl font-semibold text-foreground sm:text-[28px]">{title}</h1>
        {sub ? <p className="text-[15px] text-muted-foreground-subtle">{sub}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
  );
}

export function SeeAll({ href, children = "Xem hết" }: { href: string; children?: React.ReactNode }) {
  return (
    <Link href={href} className="inline-flex min-h-11 items-center text-[15px] font-semibold text-secondary hover:underline">
      {children} <ChevronRight className="size-4" aria-hidden />
    </Link>
  );
}

/**
 * KPI card for the admin pages: same look as ui/StatCard, but the value is a node so figures can count up
 * (<AnimatedNumber>, which keeps an exact sr-only copy for screen readers).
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
    <div className="flex min-w-0 items-start gap-3 rounded-xl border border-border bg-surface p-4 shadow-card">
      {icon ? <IconTile icon={icon} tone={iconTone} /> : null}
      <div className="min-w-0">
        <p className="text-sm text-muted-foreground-subtle">{label}</p>
        <p
          className={cn(
            "mt-0.5 break-words text-2xl font-semibold tabular-nums",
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
