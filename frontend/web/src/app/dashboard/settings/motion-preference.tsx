"use client";

import * as React from "react";
import { motion } from "motion/react";
import { bezier, duration } from "@smarthost/config";
import { useMotionPreference } from "@/components/motion/motion-provider";
import type { MotionPreference } from "@/lib/motion";
import { cn } from "@/lib/utils";

const OPTIONS: Array<{ value: MotionPreference; label: string }> = [
  { value: "system", label: "Theo máy" },
  { value: "reduce", label: "Bật" },
  { value: "full", label: "Tắt" },
];

/**
 * "Giảm hiệu ứng chuyển động" — 3-way segmented control (radiogroup: arrow keys move + select, roving tabindex).
 * The active pill slides between options (shared layoutId). It only animates after the user picks an option, so
 * restoring the saved choice on load does not slide. Choosing "Bật" applies at once, so that slide is instant too.
 */
export function MotionPreferenceControl() {
  const { preference, setPreference } = useMotionPreference();
  const [picked, setPicked] = React.useState(false);
  const refs = React.useRef<Array<HTMLButtonElement | null>>([]);
  const current = Math.max(
    0,
    OPTIONS.findIndex((o) => o.value === preference),
  );
  const choose = (i: number, focus = false) => {
    setPicked(true);
    setPreference(OPTIONS[i].value);
    if (focus) refs.current[i]?.focus();
  };

  return (
    <div>
      <p id="motion-pref-label" className="text-[15px] font-semibold">
        Giảm hiệu ứng chuyển động
      </p>
      <p id="motion-pref-hint" className="text-[13px] text-muted-foreground-subtle">
        Theo máy: dùng cài đặt của thiết bị.
      </p>
      <div
        role="radiogroup"
        aria-labelledby="motion-pref-label"
        aria-describedby="motion-pref-hint"
        className="mt-3 inline-flex rounded-full border border-border bg-surface-muted p-1"
        onKeyDown={(e) => {
          const step = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
          if (!step) return;
          e.preventDefault();
          choose((current + step + OPTIONS.length) % OPTIONS.length, true);
        }}
      >
        {OPTIONS.map((o, i) => {
          const active = i === current;
          return (
            <button
              key={o.value}
              ref={(el) => {
                refs.current[i] = el;
              }}
              type="button"
              role="radio"
              aria-checked={active}
              tabIndex={active ? 0 : -1}
              onClick={() => choose(i)}
              className={cn(
                "motion-press relative min-h-10 min-w-20 rounded-full px-4 text-[15px] font-medium outline-offset-2",
                active ? "text-foreground" : "text-muted-foreground-subtle hover:text-foreground",
              )}
            >
              {active ? (
                <motion.span
                  layoutId="motion-pref-pill"
                  aria-hidden
                  className="absolute inset-0 rounded-full border border-border bg-surface shadow-card"
                  transition={picked ? { duration: duration.base / 1000, ease: bezier.standard } : { duration: 0 }}
                />
              ) : null}
              <span className="relative">{o.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
