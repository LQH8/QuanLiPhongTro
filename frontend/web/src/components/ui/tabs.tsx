"use client";

import * as React from "react";
import { Tabs as T } from "radix-ui";
import { cn } from "@/lib/utils";
import { PillIndicator, usePill } from "@/components/motion/pill";

export const Tabs = T.Root;

/** Tab list with a sliding pill under the active tab. */
export function TabsList({ className, children, ...props }: React.ComponentProps<typeof T.List>) {
  const ref = React.useRef<HTMLDivElement>(null);
  const box = usePill(ref, '[data-state="active"]');
  return (
    <T.List ref={ref} className={cn("relative inline-flex items-center gap-1 rounded-2xl bg-surface-muted p-1", className)} {...props}>
      <PillIndicator box={box} className="rounded-xl bg-surface shadow-card" />
      {children}
    </T.List>
  );
}

export function TabsTrigger({ className, ...props }: React.ComponentProps<typeof T.Trigger>) {
  return (
    <T.Trigger
      className={cn(
        "motion-press relative z-10 min-h-10 rounded-xl px-4 text-[15px] font-semibold text-muted-foreground-subtle transition-colors hover:text-foreground data-[state=active]:text-secondary-hover",
        className,
      )}
      {...props}
    />
  );
}

export const TabsContent = T.Content;
