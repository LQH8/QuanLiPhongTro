"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
import { prefersReducedMotion } from "@/lib/motion";

const COLORS = ["bg-[var(--confetti-1)]", "bg-[var(--confetti-2)]", "bg-[var(--confetti-3)]", "bg-[var(--confetti-4)]", "bg-[var(--confetti-5)]"];

/** Deterministic pseudo-random (no hydration mismatch). */
function rand(i: number, salt: number) {
  const x = Math.sin(i * 12.9898 + salt * 78.233) * 43758.5453;
  return x - Math.floor(x);
}

/**
 * Confetti burst (CSS only, ~1.6 s, once). Skipped entirely under reduced motion. Decorative: aria-hidden.
 * Place inside a `relative` container; pieces fly out from the centre-top.
 */
export function Confetti({ pieces = 36, className }: { pieces?: number; className?: string }) {
  const [show, setShow] = React.useState(false);
  React.useEffect(() => {
    if (prefersReducedMotion()) return;
    const t = setTimeout(() => setShow(true), 0);
    return () => clearTimeout(t);
  }, []);
  if (!show) return null;
  return (
    <div aria-hidden className={cn("pointer-events-none absolute inset-x-0 top-0 h-0 overflow-visible", className)}>
      {Array.from({ length: pieces }, (_, i) => {
        const dx = (rand(i, 1) - 0.5) * 520;
        const dy = 180 + rand(i, 2) * 260;
        const rot = (rand(i, 3) - 0.5) * 1080;
        const w = 6 + Math.round(rand(i, 4) * 6);
        const round = rand(i, 5) > 0.6;
        return (
          <span
            key={i}
            className={cn("absolute left-1/2 top-0 block", COLORS[i % COLORS.length], round ? "rounded-full" : "rounded-[2px]")}
            style={
              {
                width: w,
                height: round ? w : w * 1.6,
                "--dx": `${dx}px`,
                "--dy": `${dy}px`,
                "--rot": `${rot}deg`,
                animation: `confetti-fall var(--dur-celebrate) var(--ease-exit) ${Math.round(rand(i, 6) * 160)}ms both`,
              } as React.CSSProperties
            }
          />
        );
      })}
    </div>
  );
}

/** Big success tick: a ring pops in, then the check draws (stroke). Reduced motion: static. */
export function SuccessTick({ className, label }: { className?: string; label?: string }) {
  return (
    <svg viewBox="0 0 96 96" className={cn("size-24", className)} role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      <circle cx="48" cy="48" r="44" className="fill-success-soft" style={{ animation: "pop-in var(--dur-slow) var(--ease-emphasized) both" }} />
      <circle cx="48" cy="48" r="34" className="fill-success" style={{ animation: "pop-in var(--dur-slow) var(--ease-emphasized) 80ms both" }} />
      <path
        d="M33 49.5 43.5 60 64 38"
        fill="none"
        strokeWidth={7}
        strokeLinecap="round"
        strokeLinejoin="round"
        pathLength={1}
        className="stroke-on-strong"
        style={{ strokeDasharray: 1, strokeDashoffset: 1, animation: "tick-draw 420ms var(--ease-emphasized) 320ms forwards" }}
      />
    </svg>
  );
}

/** "Đang xem hóa đơn…" — three bouncing dots next to a status line. */
export function ThinkingDots({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1", className)} aria-hidden>
      {[0, 1, 2].map((i) => (
        <span key={i} className="size-1.5 rounded-full bg-brand" style={{ animation: `thinking 1.2s ease-in-out ${i * 150}ms infinite` }} />
      ))}
    </span>
  );
}

/** Haptic-style feedback on the web: a short vibration where supported (phones). Respects reduced motion. */
export function buzz(pattern: number | number[] = 30) {
  if (prefersReducedMotion()) return;
  try {
    navigator.vibrate?.(pattern);
  } catch {}
}
