"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

/**
 * Horizontal bar that fills from 0 to `percent` on first view (700 ms ease-out) and glides on updates.
 * transform: scaleX only (no layout). The track carries role="progressbar" with the real value.
 */
export function ProgressFill({
  percent,
  label,
  tone = "brand",
  className,
  barClassName,
}: {
  percent: number;
  label: string;
  tone?: "brand" | "success" | "warning" | "danger" | "secondary";
  className?: string;
  barClassName?: string;
}) {
  const clamped = Math.max(0, Math.min(100, Math.round(percent)));
  const [shown, setShown] = React.useState(0);
  React.useEffect(() => {
    const id = requestAnimationFrame(() => setShown(clamped));
    return () => cancelAnimationFrame(id);
  }, [clamped]);
  const toneClass = {
    brand: "bg-brand",
    success: "bg-success",
    warning: "bg-warning",
    danger: "bg-danger",
    secondary: "bg-secondary",
  }[tone];
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={clamped}
      className={cn("h-2 overflow-hidden rounded-full bg-surface-muted", className)}
    >
      <div
        className={cn("h-full w-full origin-left rounded-full", toneClass, barClassName)}
        style={{
          transform: `scaleX(${shown / 100})`,
          transition: "transform var(--dur-fill) var(--ease-enter), background-color var(--dur-base) var(--ease-standard)",
        }}
      />
    </div>
  );
}
