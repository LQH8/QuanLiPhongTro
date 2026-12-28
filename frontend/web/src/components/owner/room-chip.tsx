import type { TileTone } from "@/components/ui/icon-tile";
import { cn } from "@/lib/utils";

const TONE: Record<TileTone, string> = {
  blue: "bg-brand-soft text-brand-strong",
  teal: "bg-brand-soft text-brand-strong",
  sky: "bg-info-soft text-info-strong",
  coral: "bg-coral-soft text-coral-strong",
  green: "bg-success-soft text-success-strong",
  amber: "bg-warning-soft text-warning-strong",
  red: "bg-danger-soft text-danger-strong",
  navy: "bg-primary-soft text-primary",
  gray: "bg-surface-muted text-foreground",
};

/** Room code in a soft rounded tile — the row anchor in lists (same look as the home page). */
export function RoomChip({ code, tone = "navy", className }: { code: string; tone?: TileTone; className?: string }) {
  return <span className={cn("inline-flex h-11 min-w-14 shrink-0 items-center justify-center rounded-xl px-2 text-[15px] font-bold", TONE[tone], className)}>{code}</span>;
}
