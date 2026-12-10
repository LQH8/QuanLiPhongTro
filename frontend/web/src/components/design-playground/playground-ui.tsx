"use client";

import * as React from "react";
import { RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** One demo block: heading, one-line explanation, optional Replay, then the demo itself. */
export function DemoSection({
  id,
  title,
  note,
  onReplay,
  actions,
  className,
  children,
}: {
  id: string;
  title: string;
  note?: string;
  onReplay?: () => void;
  actions?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section aria-labelledby={`${id}-title`} className={cn("min-w-0 rounded-xl border border-border bg-surface p-5 shadow-card", className)}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id={`${id}-title`} className="text-[17px] font-semibold text-foreground">
            {title}
          </h2>
          {note ? <p className="mt-0.5 text-sm text-muted-foreground-subtle">{note}</p> : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {actions}
          {onReplay ? <ReplayButton onClick={onReplay} label={`Chạy lại: ${title}`} /> : null}
        </div>
      </div>
      <div className="mt-4">{children}</div>
    </section>
  );
}

export function ReplayButton({ onClick, label }: { onClick: () => void; label?: string }) {
  return (
    <Button variant="secondary" size="sm" onClick={onClick} aria-label={label} data-testid="replay">
      <RotateCcw aria-hidden /> Chạy lại
    </Button>
  );
}

/** Counter used as a React `key`: bumping it remounts the demo so its entrance animation plays again. */
export function useReplay(): [number, () => void] {
  const [run, setRun] = React.useState(0);
  return [run, React.useCallback(() => setRun((n) => n + 1), [])];
}

/** Small monospace token chip, e.g. "220 ms". */
export function TokenChip({ children }: { children: React.ReactNode }) {
  return <code className="rounded-md bg-surface-muted px-1.5 py-0.5 font-mono text-[13px] tabular-nums text-muted-foreground-subtle">{children}</code>;
}
