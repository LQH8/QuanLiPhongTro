import { cn } from "@/lib/utils";

/** Label → value rows inside a card (short labels, values right-aligned). */
export function InfoList({ rows, className }: { rows: Array<{ label: string; value: React.ReactNode; tone?: "danger" | "success"; strong?: boolean }>; className?: string }) {
  return (
    <dl className={cn("divide-y divide-border", className)}>
      {rows.map((r) => (
        <div key={r.label} className="flex items-baseline justify-between gap-4 py-2.5 text-[15px]">
          <dt className="text-muted-foreground-subtle">{r.label}</dt>
          <dd className={cn("text-right tabular-nums", r.strong && "font-semibold", r.tone === "danger" && "font-semibold text-danger-strong", r.tone === "success" && "font-semibold text-success-strong")}>{r.value}</dd>
        </div>
      ))}
    </dl>
  );
}
