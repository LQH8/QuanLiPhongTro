import * as React from "react";
import { CircleAlert, CircleCheck, CircleDashed, Clock3, Info } from "lucide-react";
import type { StatusMeta, StatusTone } from "@smarthost/shared";
import { cn } from "@/lib/utils";

const toneClass: Record<StatusTone, string> = {
  neutral: "bg-surface-muted text-muted-foreground-subtle border-border-strong",
  info: "bg-info-soft text-info-strong border-info/30",
  success: "bg-success-soft text-success-strong border-success/35",
  warning: "bg-warning-soft text-warning-strong border-warning/40",
  danger: "bg-danger-soft text-danger-strong border-danger/30",
};

/** Every status shows WORD + COLOUR + ICON (never colour alone). */
const toneIcon: Record<StatusTone, React.ComponentType<{ className?: string }>> = {
  neutral: CircleDashed,
  info: Info,
  success: CircleCheck,
  warning: Clock3,
  danger: CircleAlert,
};

export function Badge({ tone = "neutral", className, children }: { tone?: StatusTone; className?: string; children: React.ReactNode }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[13px] font-semibold", toneClass[tone], className)}>
      {children}
    </span>
  );
}

export function StatusIcon({ tone, className }: { tone: StatusTone; className?: string }) {
  const Icon = toneIcon[tone];
  return <Icon className={cn("size-3.5 shrink-0", className)} aria-hidden />;
}

/** Status is always label + tone + icon. */
export function StatusBadge<K extends string>({ status, map, className }: { status: K; map: Record<K, StatusMeta>; className?: string }) {
  const meta = map[status];
  return (
    <Badge tone={meta.tone} className={className}>
      <StatusIcon tone={meta.tone} />
      {meta.label}
    </Badge>
  );
}
