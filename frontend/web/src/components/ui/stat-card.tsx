import * as React from "react";
import { cn } from "@/lib/utils";
import { IconTile, type TileTone } from "./icon-tile";

/**
 * One figure with its name, in its own card. Optional icon tile; tone only marks values that need attention.
 * `value` may be a node, e.g. <AnimatedNumber value={…} /> for money/KPI figures that count up on first view.
 */
export function StatCard({
  label,
  value,
  hint,
  change,
  tone = "default",
  icon,
  iconTone = "blue",
}: {
  label: string;
  value: React.ReactNode;
  hint?: string;
  change?: number | null;
  tone?: "default" | "warning" | "danger" | "success";
  icon?: React.ComponentType<{ className?: string }>;
  iconTone?: TileTone;
}) {
  return (
    <div className="flex min-w-0 items-start gap-3 rounded-xl border border-border bg-surface p-4 shadow-card">
      {icon ? <IconTile icon={icon} tone={iconTone} /> : null}
      <div className="min-w-0">
        <p className="text-sm text-muted-foreground-subtle">{label}</p>
        <p
          className={cn(
            "mt-0.5 break-words text-2xl font-semibold tabular-nums",
            tone === "default" && "text-foreground",
            tone === "success" && "text-success-strong",
            tone === "warning" && "text-warning-strong",
            tone === "danger" && "text-danger-strong",
          )}
        >
          {value}
        </p>
        <div className="flex flex-wrap items-center gap-x-2 text-[13px]">
          {typeof change === "number" ? (
            <span className={cn("font-medium tabular-nums", change >= 0 ? "text-success-strong" : "text-danger-strong")}>
              {change >= 0 ? "+" : "−"}
              {Math.abs(change * 100).toFixed(1).replace(".", ",")}%
              <span className="sr-only">{change >= 0 ? "tăng" : "giảm"} so với tháng trước</span>
            </span>
          ) : null}
          {hint ? <span className="text-muted-foreground">{hint}</span> : null}
        </div>
      </div>
    </div>
  );
}
