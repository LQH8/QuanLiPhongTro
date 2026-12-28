"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { cn } from "@/lib/utils";

/** A filter switch (role=switch) that flips one search param — "Chỉ hiện phòng chưa ghi" by default. */
export function PendingToggle({
  checked,
  href,
  count,
  label = "Chỉ hiện phòng chưa ghi",
}: {
  checked: boolean;
  href: string;
  count: number;
  label?: string;
}) {
  const router = useRouter();
  const [busy, start] = useTransition();
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-busy={busy || undefined}
      onClick={() => start(() => router.push(href, { scroll: false }))}
      className="motion-press inline-flex min-h-11 items-center gap-2.5 rounded-full border border-border bg-surface px-3 text-[15px] font-semibold text-foreground hover:border-border-strong sm:min-h-10"
    >
      <span
        aria-hidden
        className={cn(
          "relative inline-flex h-5 w-9 shrink-0 rounded-full transition-colors duration-(--dur-fast)",
          checked ? "bg-secondary" : "bg-border-strong",
        )}
      >
        <span
          className={cn(
            "absolute top-0.5 size-4 rounded-full bg-surface shadow-card transition-[left] duration-(--dur-fast) ease-(--ease-standard)",
            checked ? "left-[18px]" : "left-0.5",
          )}
        />
      </span>
      {label}
      <span className="rounded-full bg-surface-muted px-2 py-0.5 text-[13px] font-bold tabular-nums text-muted-foreground-subtle">{count}</span>
    </button>
  );
}
