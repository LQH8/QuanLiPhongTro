import * as React from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { IconTile, type TileTone } from "@/components/ui/icon-tile";
import { cn } from "@/lib/utils";

/** Soft tinted face per shortcut colour — each job keeps one colour everywhere (tile, card wash, badge). */
const WASH: Record<TileTone, string> = {
  blue: "hover:border-brand/40 [--wash:var(--brand-soft)]",
  teal: "hover:border-brand/40 [--wash:var(--brand-soft)]",
  green: "hover:border-success/40 [--wash:var(--success-soft)]",
  amber: "hover:border-warning/45 [--wash:var(--warning-soft)]",
  red: "hover:border-danger/40 [--wash:var(--danger-soft)]",
  navy: "hover:border-primary/30 [--wash:var(--primary-soft)]",
  gray: "hover:border-border-strong [--wash:var(--surface-muted)]",
  sky: "hover:border-info/40 [--wash:var(--info-soft)]",
  coral: "hover:border-coral/45 [--wash:var(--coral-soft)]",
};

/**
 * Big icon-with-word shortcut for the tenant portal grid: coloured tile, a wash of the same colour on hover, hover lift + shadow, press 0.96 (motion-press).
 */
export function PortalShortcut({
  href,
  label,
  icon,
  tone,
  count,
  hint,
}: {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  tone: TileTone;
  count?: number;
  hint?: string;
}) {
  return (
    <Link
      href={href}
      className={cn(
        "motion-press motion-lift group relative flex h-full min-h-32 flex-col items-center justify-center gap-2.5 overflow-hidden rounded-3xl border border-border bg-surface px-2 py-4 text-center shadow-card",
        "transition-colors hover:bg-(--wash)",
        WASH[tone],
      )}
    >
      <IconTile icon={icon} tone={tone} size="lg" className="transition-transform duration-(--dur-base) ease-(--ease-emphasized) group-hover:-rotate-6 group-hover:scale-110" />
      <span className="text-[15px] font-bold leading-tight text-foreground sm:text-base">{label}</span>
      {hint ? <span className="-mt-1.5 text-[13px] text-muted-foreground-subtle">{hint}</span> : null}
      {count ? (
        <span className="absolute right-2.5 top-2.5 inline-flex min-w-6 animate-pop-in items-center justify-center rounded-full bg-danger px-1.5 py-0.5 text-[13px] font-bold text-danger-foreground ring-2 ring-surface">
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
    <Link href={href} className="group inline-flex min-h-11 items-center gap-0.5 rounded-lg px-1 text-[15px] font-semibold text-secondary hover:text-secondary-hover">
      {children} <ChevronRight className="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden />
    </Link>
  );
}

/** One fact in a card: small name, big value. */
export function Fact({ label, value, className }: { label: string; value: React.ReactNode; className?: string }) {
  return (
    <div className={cn("min-w-0", className)}>
      <dt className="text-[14px] text-muted-foreground-subtle">{label}</dt>
      <dd className="mt-0.5 break-words text-[17px] font-semibold tabular-nums text-foreground">{value}</dd>
    </div>
  );
}

/** Fact in its own soft tile (room / contract key numbers). */
export function FactTile({ label, value, icon, tone = "teal", className }: { label: string; value: React.ReactNode; icon: React.ComponentType<{ className?: string }>; tone?: TileTone; className?: string }) {
  return (
    <div className={cn("flex min-w-0 items-center gap-3 rounded-2xl border border-border bg-surface p-3.5 shadow-card", className)}>
      <IconTile icon={icon} tone={tone} />
      <dl className="min-w-0">
        <dt className="text-[13px] text-muted-foreground-subtle">{label}</dt>
        <dd className="truncate text-[17px] font-bold tabular-nums text-foreground">{value}</dd>
      </dl>
    </div>
  );
}

/** Page title for the portal: colour tile + display heading (+ optional context line and actions). */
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
  sub?: React.ReactNode;
  actions?: React.ReactNode;
}) {
  return (
    <header className="mb-5 flex animate-fade-up flex-wrap items-center gap-3.5">
      <IconTile icon={icon} tone={tone} size="lg" />
      <div className="min-w-0 flex-1">
        <h1 className="font-display text-[26px] font-extrabold leading-tight tracking-tight text-primary sm:text-[30px]">{title}</h1>
        {sub ? <p className="mt-0.5 text-[15px] text-muted-foreground-subtle">{sub}</p> : null}
      </div>
      {actions ? <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">{actions}</div> : null}
    </header>
  );
}

/** Section heading inside a page (not a card). */
export function SectionTitle({ children, action, className }: { children: React.ReactNode; action?: React.ReactNode; className?: string }) {
  return (
    <div className={cn("mb-3 flex items-center justify-between gap-3", className)}>
      <h2 className="font-display text-lg font-bold text-primary">{children}</h2>
      {action}
    </div>
  );
}
