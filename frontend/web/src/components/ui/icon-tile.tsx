import * as React from "react";
import { cn } from "@/lib/utils";

/**
 * Icon in a soft, rounded tile — the visual anchor of every action and section.
 * One fixed colour per kind of job: room/brand = teal, money/paid = green, deposit/waiting = amber,
 * repair/overdue = red, people/contract = navy (deep pine), water/bank = sky, electricity/expiring = coral.
 * (`blue` is the v3 name for the brand tile and now renders teal.)
 */
export type TileTone = "blue" | "teal" | "green" | "amber" | "red" | "navy" | "gray" | "sky" | "coral";

const TONE: Record<TileTone, string> = {
  blue: "bg-brand-soft text-brand-strong ring-1 ring-inset ring-brand/15",
  teal: "bg-brand-soft text-brand-strong ring-1 ring-inset ring-brand/15",
  green: "bg-success-soft text-success-strong ring-1 ring-inset ring-success/15",
  amber: "bg-warning-soft text-warning-strong ring-1 ring-inset ring-warning/20",
  red: "bg-danger-soft text-danger-strong ring-1 ring-inset ring-danger/15",
  navy: "bg-primary-soft text-primary ring-1 ring-inset ring-primary/10",
  gray: "bg-surface-muted text-muted-foreground-subtle",
  sky: "bg-info-soft text-info-strong ring-1 ring-inset ring-info/15",
  coral: "bg-coral-soft text-coral-strong ring-1 ring-inset ring-coral/20",
};

const SIZE = { sm: "size-9 rounded-lg [&_svg]:size-[18px]", md: "size-11 rounded-xl [&_svg]:size-[22px]", lg: "size-14 rounded-2xl [&_svg]:size-7" } as const;

export function IconTile({
  icon: Icon,
  tone = "blue",
  size = "md",
  className,
}: {
  icon: React.ComponentType<{ className?: string }>;
  tone?: TileTone;
  size?: keyof typeof SIZE;
  className?: string;
}) {
  return (
    <span className={cn("inline-flex shrink-0 items-center justify-center", TONE[tone], SIZE[size], className)} aria-hidden>
      <Icon />
    </span>
  );
}
