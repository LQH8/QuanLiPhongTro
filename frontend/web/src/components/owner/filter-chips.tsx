import Link from "next/link";
import { cn } from "@/lib/utils";

/** Pill filter chips (server links → query-param filtering). Active chip is filled; count is optional. */
export function FilterChips({ items, label, className }: { items: Array<{ href: string; label: string; count?: number; active: boolean }>; label: string; className?: string }) {
  return (
    <nav aria-label={label} className={cn("-mx-1 flex gap-2 overflow-x-auto px-1 pb-1", className)}>
      {items.map((it) => (
        <Link
          key={it.href}
          href={it.href}
          aria-current={it.active ? "page" : undefined}
          className={cn(
            "motion-press inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full border px-4 text-[15px] font-medium",
            it.active ? "border-primary bg-primary text-primary-foreground" : "border-border-strong bg-surface text-foreground hover:bg-surface-muted",
          )}
        >
          {it.label}
          {typeof it.count === "number" ? (
            <span className={cn("rounded-full px-2 py-0.5 text-[13px] font-semibold tabular-nums", it.active ? "bg-surface/20" : "bg-surface-muted text-muted-foreground-subtle")}>{it.count}</span>
          ) : null}
        </Link>
      ))}
    </nav>
  );
}
