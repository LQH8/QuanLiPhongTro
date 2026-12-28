import type { ContractListItem } from "@smarthost/types";
import { daysBetween, formatDate, todayVN } from "@smarthost/shared";
import { ProgressFill } from "@/components/motion/progress-fill";
import { Badge, StatusIcon } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

/**
 * Days left on an active contract, in words + colour (never colour alone): ≤ 30 info · ≤ 15 warning ·
 * ≤ 7 / overdue danger. `daysUntilEnd` comes from the data source (end_date − today).
 */
export function ContractDaysLeft({ contract: c }: { contract: Pick<ContractListItem, "status" | "daysUntilEnd"> }) {
  if (c.status !== "active") return null;
  const d = c.daysUntilEnd;
  const tone = d <= 7 ? "danger" : d <= 15 ? "warning" : d <= 30 ? "info" : "neutral";
  return (
    <Badge tone={tone} className="animate-fade-in">
      <StatusIcon tone={tone} />
      {d < 0 ? `Quá hạn ${-d} ngày` : d === 0 ? "Hết hạn hôm nay" : `Còn ${d} ngày`}
    </Badge>
  );
}

/**
 * Tạo → Ký → Hiệu lực → Kết thúc, drawn only from the contract's real dates (created_at, signed_at, start_date,
 * end_date / terminated_at). While active, the last segment fills by the share of the term already elapsed.
 */
export function ContractTimeline({
  contract: c,
  className,
}: {
  contract: Pick<ContractListItem, "created_at" | "signed_at" | "start_date" | "end_date" | "terminated_at" | "status">;
  className?: string;
}) {
  const today = todayVN();
  const ended = c.end_date <= today || Boolean(c.terminated_at) || c.status === "expired" || c.status === "terminated";
  const started = c.status !== "draft" && c.start_date <= today;
  const steps = [
    { label: "Tạo", date: c.created_at, done: true },
    { label: "Ký", date: c.signed_at, done: Boolean(c.signed_at) },
    { label: "Hiệu lực", date: c.start_date, done: started },
    { label: "Kết thúc", date: c.terminated_at ?? c.end_date, done: ended },
  ];
  const last = steps.reduce((k, s, i) => (s.done ? i : k), 0);
  const term = daysBetween(c.start_date, c.end_date);
  const elapsed = last === 2 && term > 0 ? Math.min(1, Math.max(0, daysBetween(c.start_date, today) / term)) : 0;
  const fill = ((last + elapsed) / (steps.length - 1)) * 100;
  return (
    <div className={cn("rounded-xl bg-surface-muted/70 px-3 pb-2 pt-3", className)}>
      <div className="relative mx-2">
        <ProgressFill percent={fill} label="Tiến trình hợp đồng" className="h-1.5 bg-border" barClassName={ended ? "bg-muted-foreground" : "bg-info"} />
        {steps.map((s, i) => (
          <span
            key={s.label}
            aria-hidden
            className={cn(
              "absolute top-1/2 size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] transition-colors duration-(--dur-base)",
              s.done ? (ended ? "border-surface bg-muted-foreground" : "border-surface bg-info") : "border-border-strong bg-surface",
              i === last && !ended && "ring-4 ring-info/20",
            )}
            style={{ left: `${(i / (steps.length - 1)) * 100}%` }}
          />
        ))}
      </div>
      <ol className="mt-2 grid grid-cols-4 gap-x-1 text-[13px] leading-tight text-muted-foreground-subtle">
        {steps.map((s, i) => (
          <li
            key={s.label}
            className={cn(i === 0 ? "text-left" : i === steps.length - 1 ? "text-right" : "text-center", s.done && "font-semibold text-foreground")}
          >
            {s.label}
            <span className="block text-[11px] font-normal tabular-nums text-muted-foreground-subtle sm:text-[13px]">{s.done && s.date ? formatDate(s.date) : "—"}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}
