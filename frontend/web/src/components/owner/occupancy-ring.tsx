import type { CSSProperties } from "react";
import { duration } from "@smarthost/config";
import { AnimatedNumber } from "@/components/motion/animated-number";
import { cn } from "@/lib/utils";

/**
 * Occupancy gauge: a ring that fills 0 → value on first paint (--dur-fill, ease-enter) plus the figure in words.
 * Pure CSS (@starting-style via Tailwind `starting:`), so it works in Server Components; reduced motion shows
 * the final ring at once (globals.css). Colour by threshold, never colour alone (the % and label are text):
 * < 70 % danger · 70–90 % warning · > 90 % brand.
 */
export function OccupancyRing({ occupied, total, className }: { occupied: number; total: number; className?: string }) {
  const pct = total > 0 ? Math.round((occupied / total) * 100) : 0;
  const tone = pct < 70 ? "danger" : pct <= 90 ? "warning" : "brand";
  const stroke = { danger: "stroke-danger", warning: "stroke-warning", brand: "stroke-brand" }[tone];
  const text = { danger: "text-danger-strong", warning: "text-warning-strong", brand: "text-brand-strong" }[tone];
  return (
    <div className={cn("flex items-center gap-3", className)}>
      <svg viewBox="0 0 40 40" className="size-14 shrink-0 -rotate-90" aria-hidden>
        <circle cx={20} cy={20} r={16} fill="none" strokeWidth={5} className="stroke-surface-muted" />
        <circle
          cx={20}
          cy={20}
          r={16}
          fill="none"
          strokeWidth={5}
          strokeLinecap={pct > 0 ? "round" : "butt"}
          pathLength={100}
          strokeDasharray="100 100"
          style={{ "--ring-offset": 100 - pct } as CSSProperties}
          className={cn(
            stroke,
            "[stroke-dashoffset:var(--ring-offset)] starting:[stroke-dashoffset:100]",
            "transition-[stroke-dashoffset,stroke] duration-(--dur-fill) ease-(--ease-enter)",
          )}
        />
      </svg>
      <div className="leading-tight">
        <p className={cn("text-[22px] font-semibold", text)}>
          <AnimatedNumber value={pct} format="percent" durationMs={duration.fill} />
        </p>
        <p className="text-[13px] text-muted-foreground-subtle">
          Lấp đầy · {occupied}/{total} phòng
        </p>
      </div>
    </div>
  );
}
