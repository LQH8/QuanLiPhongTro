"use client";

import * as React from "react";
import { duration } from "@smarthost/config";
import { formatVND } from "@smarthost/shared";
import { cn } from "@/lib/utils";
import { countUpValue, prefersReducedMotion } from "@/lib/motion";

type Format = "vnd" | "number" | "percent";

function format(value: number, kind: Format): string {
  if (kind === "vnd") return formatVND(value);
  if (kind === "percent") return `${value}%`;
  return new Intl.NumberFormat("vi-VN").format(value);
}

/**
 * Money / KPI figure that counts up on first view (600 ms) and ticks to new values on update.
 * - Server render and no-JS show the final value; screen readers always get the final value (aria-live off,
 *   the animated digits are aria-hidden and a visually-hidden copy carries the real number).
 * - Tabular numbers + a hidden "final width" ghost keep the box from jittering while digits change.
 * - Reduced motion: shows the value immediately.
 */
export function AnimatedNumber({
  value,
  format: kind = "vnd",
  className,
  durationMs = duration.count,
}: {
  value: number;
  format?: Format;
  className?: string;
  durationMs?: number;
}) {
  const [shown, setShown] = React.useState(value);
  const fromRef = React.useRef<number | null>(null);
  const ref = React.useRef<HTMLSpanElement>(null);

  React.useEffect(() => {
    const from = fromRef.current ?? 0;
    fromRef.current = value;
    if (prefersReducedMotion() || from === value) {
      setShown(value);
      return;
    }
    let raf = 0;
    let start: number | null = null;
    // First view: wait until the figure is on screen so the count-up is actually seen.
    const run = () => {
      const tick = (now: number) => {
        start ??= now;
        const t = Math.min(1, (now - start) / durationMs);
        setShown(countUpValue(from, value, t));
        if (t < 1) raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    };
    const el = ref.current;
    if (el && typeof IntersectionObserver !== "undefined") {
      setShown(from);
      const io = new IntersectionObserver((entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          io.disconnect();
          run();
        }
      });
      io.observe(el);
      return () => {
        io.disconnect();
        cancelAnimationFrame(raf);
      };
    }
    run();
    return () => cancelAnimationFrame(raf);
  }, [value, durationMs]);

  const final = format(value, kind);
  return (
    <span ref={ref} className={cn("relative inline-grid tabular-nums", className)}>
      <span className="sr-only">{final}</span>
      {/* ghost sets the width to the final value: no layout shift while counting */}
      <span aria-hidden className="invisible col-start-1 row-start-1">{final}</span>
      <span aria-hidden className="col-start-1 row-start-1 text-right">{format(shown, kind)}</span>
    </span>
  );
}
