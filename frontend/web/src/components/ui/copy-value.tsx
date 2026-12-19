"use client";

import * as React from "react";
import { Check, Copy } from "lucide-react";
import { cn } from "@/lib/utils";

/** Value + copy button (bank account number, transfer note). Announces "Đã sao chép" politely. */
export function CopyValue({ value, label, className, valueClassName }: { value: string; label: string; className?: string; valueClassName?: string }) {
  const [done, setDone] = React.useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setDone(true);
      window.setTimeout(() => setDone(false), 1400);
    } catch {}
  };
  return (
    <span className={cn("inline-flex items-center gap-1.5", className)}>
      <span className={cn("font-bold tabular-nums", valueClassName)}>{value}</span>
      <button
        type="button"
        onClick={copy}
        className="motion-press inline-flex size-9 items-center justify-center rounded-lg opacity-80 hover:bg-current/10 hover:opacity-100 print:hidden"
        aria-label={`Sao chép ${label}`}
      >
        {done ? <Check className="size-4 animate-pop-in" aria-hidden /> : <Copy className="size-4" aria-hidden />}
      </button>
      <span className="sr-only" role="status" aria-live="polite">
        {done ? `Đã sao chép ${label}` : ""}
      </span>
    </span>
  );
}
