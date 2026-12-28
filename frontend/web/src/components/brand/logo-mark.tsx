import type { CSSProperties } from "react";
import { cn } from "@/lib/utils";

/**
 * Homi "H" mark: two stems = the walls, a chevron = the roof, the crossbar = a warmly lit window (amber, with a soft glow).
 * Pure SVG + CSS keyframes from globals.css, so it renders on the server and works without JS.
 *
 *  - static   the logo
 *  - draw     intro (≈1.2 s, once): stems draw upward, roof drops in and settles, window lights up with a soft glow
 *  - loader   window pulses 0.4 → 1 (900 ms, alternate) — page loading
 *  - success  window turns green and a check draws in — after a payment / when every meter is recorded
 *
 * Reduced motion (OS or in-app switch): globals.css collapses every animation to its end state, i.e. the static logo.
 */
export type LogoMarkVariant = "static" | "draw" | "loader" | "success";

const STEM_LEFT = "M11 35 V15.5";
const STEM_RIGHT = "M29 35 V15.5";
const ROOF = "M5.5 17.5 20 6l14.5 11.5";
const CHECK = "M16.2 24.1l2.6 2.5 5.2-5.1";

function anim(name: string, ms: string, delay: string, easing = "var(--ease-enter)"): CSSProperties {
  return { animation: `${name} ${ms} ${easing} ${delay} both` };
}

export function LogoMark({
  variant = "static",
  className,
  title,
}: {
  variant?: LogoMarkVariant;
  className?: string;
  /** accessible name; omit when a visible wordmark sits next to it */
  title?: string;
}) {
  const draw = variant === "draw";
  const success = variant === "success";
  const dash = draw ? { strokeDasharray: 1, strokeDashoffset: 1 } : undefined;
  return (
    <svg
      viewBox="0 0 40 40"
      className={cn("shrink-0 overflow-visible", className)}
      role={title ? "img" : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      data-variant={variant}
    >
      <g fill="none" stroke="currentColor" strokeWidth={4} strokeLinecap="round" strokeLinejoin="round">
        <path d={STEM_LEFT} pathLength={1} style={draw ? { ...dash, ...anim("logo-draw", "520ms", "0ms") } : undefined} />
        <path d={STEM_RIGHT} pathLength={1} style={draw ? { ...dash, ...anim("logo-draw", "520ms", "90ms") } : undefined} />
        <path d={ROOF} style={draw ? anim("logo-roof", "360ms", "480ms", "var(--ease-emphasized)") : undefined} />
      </g>
      <rect
        x={11}
        y={20}
        width={18}
        height={8.5}
        rx={2.5}
        className={cn(success ? "fill-success" : "fill-window", variant === "loader" && "animate-loader")}
        style={
          draw
            ? anim("logo-window", "460ms", "760ms", "var(--ease-standard)")
            : success
              ? { transition: "fill var(--dur-base) var(--ease-standard)" }
              : undefined
        }
      />
      {success ? (
        <path
          d={CHECK}
          pathLength={1}
          fill="none"
          strokeWidth={2.4}
          strokeLinecap="round"
          strokeLinejoin="round"
          className="stroke-on-strong"
          style={{ strokeDasharray: 1, strokeDashoffset: 1, ...anim("logo-draw", "360ms", "180ms") }}
        />
      ) : null}
    </svg>
  );
}

/** Centered page loader: the mark with a pulsing window. */
export function LogoLoader({ label = "Đang tải", className }: { label?: string; className?: string }) {
  return (
    <div role="status" className={cn("flex flex-col items-center gap-3 text-primary", className)}>
      <LogoMark variant="loader" className="size-10" />
      <span className="sr-only">{label}</span>
    </div>
  );
}
