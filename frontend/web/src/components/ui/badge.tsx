import * as React from "react";
import type { StatusMeta, StatusTone } from "@smarthost/shared";
import { cn } from "@/lib/utils";

const toneClass: Record<StatusTone, string> = {
  neutral: "bg-surface-muted text-muted-foreground-subtle border-border-strong",
  info: "bg-info-soft text-info-strong border-info/30",
  success: "bg-success-soft text-success-strong border-success/35",
  warning: "bg-warning-soft text-warning-strong border-warning/40",
  danger: "bg-danger-soft text-danger-strong border-danger/30",
};
const dotClass: Record<StatusTone, string> = {
  neutral: "bg-muted-foreground",
  info: "bg-info",
  success: "bg-success",
  warning: "bg-warning",
  danger: "bg-danger",
};

export function Badge({ tone = "neutral", className, children }: { tone?: StatusTone; className?: string; children: React.ReactNode }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[13px] font-medium", toneClass[tone], className)}>
      {children}
    </span>
  );
}

/** Status is always label + tone (never color alone). */
export function StatusBadge<K extends string>({ status, map, className }: { status: K; map: Record<K, StatusMeta>; className?: string }) {
  const meta = map[status];
  return (
    <Badge tone={meta.tone} className={className}>
      <span className={cn("size-1.5 rounded-full", dotClass[meta.tone])} aria-hidden />
      {meta.label}
    </Badge>
  );
}
