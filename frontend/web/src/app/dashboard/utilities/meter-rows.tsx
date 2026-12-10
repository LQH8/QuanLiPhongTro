"use client";

import * as React from "react";
import { motion } from "motion/react";
import { bezier, duration } from "@smarthost/config";

/**
 * Meter-entry list: the room being typed into gets a soft brand bar on its left edge that slides to the next
 * room as focus moves (Enter → next room). Shared layoutId = FLIP transform, 150 ms; MotionConfig in
 * MotionProvider turns it into an instant jump under reduced motion. Purely visual (aria-hidden):
 * the focused input already carries the room in its accessible name.
 */
const ActiveRow = React.createContext<string | null>(null);

export function MeterList({ className, children }: { className?: string; children: React.ReactNode }) {
  const [active, setActive] = React.useState<string | null>(null);
  return (
    <ActiveRow value={active}>
      <ul
        className={className}
        onFocus={(e) => setActive((e.target as HTMLElement).closest<HTMLElement>("[data-meter-row]")?.dataset.meterRow ?? null)}
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setActive(null);
        }}
      >
        {children}
      </ul>
    </ActiveRow>
  );
}

export function MeterRow({ id, children }: { id: string; children: React.ReactNode }) {
  const active = React.use(ActiveRow) === id;
  return (
    <li data-meter-row={id} className="relative">
      {active ? (
        <motion.span
          layoutId="meter-active-bar"
          aria-hidden
          className="pointer-events-none absolute inset-y-4 left-0 z-10 w-1 rounded-r-full bg-brand"
          transition={{ duration: duration.fast / 1000, ease: bezier.standard }}
        />
      ) : null}
      {children}
    </li>
  );
}
