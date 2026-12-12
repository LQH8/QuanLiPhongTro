"use client";

import * as React from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * FAQ accordion with smooth height: the panel animates grid-template-rows 0fr → 1fr (320 ms), so the real
 * content height is used without measuring. Collapsed panels are `inert` (not focusable, not read).
 * Reduced motion: globals.css drops the transition, panels simply open.
 */
export function FaqAccordion({ items }: { items: ReadonlyArray<readonly [string, string]> }) {
  const [open, setOpen] = React.useState<ReadonlySet<number>>(() => new Set());
  const baseId = React.useId();
  const toggle = (i: number) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(i)) next.delete(i);
      else next.add(i);
      return next;
    });

  return (
    <div className="grid content-start gap-3" data-testid="faq">
      {items.map(([q, a], i) => {
        const isOpen = open.has(i);
        const btnId = `${baseId}-q${i}`;
        const panelId = `${baseId}-a${i}`;
        return (
          <div key={q} className={cn("rounded-2xl border bg-surface px-5 shadow-card transition-colors duration-[var(--dur-fast)]", isOpen ? "border-brand/40" : "border-border")}>
            <h3 className="font-display text-[17px] font-bold">
              <button
                id={btnId}
                type="button"
                aria-expanded={isOpen}
                aria-controls={panelId}
                onClick={() => toggle(i)}
                className="flex min-h-14 w-full cursor-pointer items-center justify-between gap-4 py-3 text-left transition-colors duration-[var(--dur-fast)] hover:text-brand-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                {q}
                <ChevronDown
                  className={cn(
                    "size-5 shrink-0 text-brand-strong transition-transform duration-[var(--dur-fast)] ease-[var(--ease-standard)]",
                    isOpen && "rotate-180",
                  )}
                  aria-hidden
                />
              </button>
            </h3>
            <div
              id={panelId}
              aria-labelledby={btnId}
              role="region"
              inert={!isOpen}
              className={cn(
                "grid transition-[grid-template-rows,opacity] duration-[var(--dur-slow)] ease-[var(--ease-standard)]",
                isOpen ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0",
              )}
            >
              <div className="min-h-0 overflow-hidden">
                <p className="pb-4 text-base text-muted-foreground-subtle">{a}</p>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
