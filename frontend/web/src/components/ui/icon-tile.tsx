import * as React from "react";
import { cn } from "@/lib/utils";

/**
 * Icon in a soft, rounded tile — the visual anchor of every action and section.
 * One fixed colour per kind of job: utility = amber, money = green, room = blue, repair = red, people/contract = navy.
 */
export type TileTone = "blue" | "green" | "amber" | "red" | "navy" | "gray";

const TONE: Record<TileTone, string> = {
  blue: "bg-secondary-soft text-secondary-hover",
  green: "bg-success-soft text-success-strong",
  amber: "bg-warning-soft text-warning-strong",
  red: "bg-danger-soft text-danger-strong",
  navy: "bg-primary-soft text-primary",
  gray: "bg-surface-muted text-muted-foreground-subtle",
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
