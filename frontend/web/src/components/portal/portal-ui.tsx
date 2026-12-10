import * as React from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { IconTile, type TileTone } from "@/components/ui/icon-tile";
import { cn } from "@/lib/utils";

/** Big icon-with-word shortcut for the tenant portal grid. Hover lifts 2 px, press scales to 0.97 (motion-press). */
export function PortalShortcut({
  href,
  label,
  icon,
  tone,
  count,
}: {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  tone: TileTone;
  count?: number;
}) {
  return (
    <Link
      href={href}
      className="motion-press relative flex h-full min-h-28 flex-col items-center justify-center gap-2.5 rounded-2xl border border-border bg-surface px-2 py-4 text-center shadow-card transition-transform duration-[var(--dur-fast)] ease-[var(--ease-standard)] hover:-translate-y-0.5"
    >
      <IconTile icon={icon} tone={tone} size="lg" />
      <span className="text-[15px] font-semibold leading-tight sm:text-base">{label}</span>
      {count ? (
        <span className="absolute right-2.5 top-2.5 inline-flex min-w-6 items-center justify-center rounded-full bg-danger px-1.5 py-0.5 text-[13px] font-bold text-danger-foreground">
          {count}
          <span className="sr-only"> mục mới</span>
        </span>
      ) : null}
    </Link>
  );
}

/** "Xem hết ›" link for card headers. */
export function SeeAll({ href, children = "Xem hết" }: { href: string; children?: React.ReactNode }) {
  return (
    <Link href={href} className="inline-flex min-h-11 items-center text-[15px] font-semibold text-secondary hover:underline">
      {children} <ChevronRight className="size-4" aria-hidden />
    </Link>
  );
}

/** One fact in a card: small name, big value. */
export function Fact({ label, value, className }: { label: string; value: React.ReactNode; className?: string }) {
  return (
    <div className={cn("min-w-0", className)}>
      <dt className="text-[15px] text-muted-foreground-subtle">{label}</dt>
      <dd className="mt-0.5 break-words text-[17px] font-semibold tabular-nums text-foreground">{value}</dd>
    </div>
  );
}

/** Page title for the portal: icon tile + short heading (+ optional context line and actions). */
export function PortalTitle({
  title,
  icon,
  tone,
  sub,
  actions,
}: {
  title: string;
  icon: React.ComponentType<{ className?: string }>;
  tone: TileTone;
  sub?: string;
  actions?: React.ReactNode;
}) {
  return (
    <header className="mb-5 flex flex-wrap items-center gap-3">
      <IconTile icon={icon} tone={tone} />
      <div className="min-w-0 flex-1">
        <h1 className="text-2xl font-semibold text-foreground sm:text-[28px]">{title}</h1>
        {sub ? <p className="text-[15px] text-muted-foreground-subtle">{sub}</p> : null}
      </div>
      {actions ? <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">{actions}</div> : null}
    </header>
  );
}
