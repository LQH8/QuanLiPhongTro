import * as React from "react";
import { cn } from "@/lib/utils";

/**
 * Invoice "ticket": white paper with a perforation line and zig-zag teeth at the bottom.
 * Use <ReceiptDivider /> between the header and the line items.
 */
export function Receipt({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <div className={cn("drop-shadow-[0_10px_24px_rgb(var(--shadow-color)/0.14)]", className)}>
      <div className="receipt-edge rounded-t-3xl bg-surface">{children}</div>
    </div>
  );
}

export function ReceiptDivider({ className }: { className?: string }) {
  return (
    <div className={cn("relative my-1 h-6", className)} aria-hidden>
      <span className="absolute -left-3 top-1/2 size-6 -translate-y-1/2 rounded-full bg-background" />
      <span className="absolute -right-3 top-1/2 size-6 -translate-y-1/2 rounded-full bg-background" />
      <span className="absolute inset-x-5 top-1/2 border-t-2 border-dashed border-border" />
    </div>
  );
}
