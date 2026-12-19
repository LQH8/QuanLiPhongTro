"use client";

import * as React from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { PillIndicator, usePill } from "@/components/motion/pill";

/**
 * Segmented control with a sliding pill (view switches: Lưới / Bảng, Điện / Nước, kỳ…).
 * Items are links (URL state, works without JS) or buttons (local state).
 */
export interface SegmentItem {
  value: string;
  label: React.ReactNode;
  href?: string;
  /** component (client callers) or a ready element (server callers: functions cannot cross the RSC boundary) */
  icon?: React.ComponentType<{ className?: string }> | React.ReactElement;
  /** colour of the active pill; default = surface with teal text */
  tone?: "default" | "coral" | "info" | "brand";
}

const ACTIVE_TEXT = { default: "text-secondary-hover", coral: "text-on-strong", info: "text-on-strong", brand: "text-on-strong" } as const;
const PILL = { default: "bg-surface shadow-card", coral: "bg-coral-strong", info: "bg-info-strong", brand: "bg-secondary" } as const;

export function Segmented({
  items,
  value,
  onChange,
  label,
  size = "md",
  className,
}: {
  items: SegmentItem[];
  value: string;
  onChange?: (value: string) => void;
  /** accessible name of the group */
  label: string;
  size?: "sm" | "md";
  className?: string;
}) {
  const ref = React.useRef<HTMLDivElement>(null);
  const box = usePill(ref, '[data-active="true"]', [value]);
  const active = items.find((i) => i.value === value);
  const tone = active?.tone ?? "default";
  return (
    <div ref={ref} role="group" aria-label={label} className={cn("relative inline-flex items-center gap-1 rounded-2xl bg-surface-muted p-1", className)}>
      <PillIndicator box={box} className={cn("rounded-xl", PILL[tone])} />
      {items.map((item) => {
        const isActive = item.value === value;
        const cls = cn(
          "motion-press relative z-10 inline-flex items-center justify-center gap-2 rounded-xl px-4 font-semibold transition-colors",
          size === "sm" ? "min-h-9 text-sm" : "min-h-11 text-[15px]",
          isActive ? ACTIVE_TEXT[item.tone ?? "default"] : "text-muted-foreground-subtle hover:text-foreground",
        );
        const content = (
          <>
            {React.isValidElement(item.icon) ? item.icon : item.icon ? React.createElement(item.icon as React.ComponentType<{ className?: string }>, { className: "size-4", "aria-hidden": true } as { className?: string }) : null}
            {item.label}
          </>
        );
        return item.href ? (
          <Link key={item.value} href={item.href} data-active={isActive} aria-current={isActive ? "page" : undefined} className={cls} scroll={false}>
            {content}
          </Link>
        ) : (
          <button key={item.value} type="button" data-active={isActive} aria-pressed={isActive} onClick={() => onChange?.(item.value)} className={cls}>
            {content}
          </button>
        );
      })}
    </div>
  );
}
