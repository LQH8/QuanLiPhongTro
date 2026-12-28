import * as React from "react";
import { cn } from "@/lib/utils";

/**
 * Invoice "ticket": paper card with a dashed perforation line and zig-zag teeth at the bottom.
 * Use <ReceiptDivider /> between the header and the line items.
 */
export function Receipt({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <div className={cn("drop-shadow-[0_10px_24px_rgb(var(--shadow-color)/0.14)]", className)}>
      <div className="receipt-edge rounded-t-3xl bg-card">{children}</div>
    </div>
  );
}

/** Perforation line only: the old side "notches" were flat canvas-coloured discs that could not match the layered
 *  canvas (light pools) behind the card, so they read as grey blobs. */
export function ReceiptDivider({ className }: { className?: string }) {
  return (
    <div className={cn("relative my-1 h-6", className)} aria-hidden>
      <span className="absolute inset-x-5 top-1/2 border-t-2 border-dashed border-border-strong" />
    </div>
  );
}
