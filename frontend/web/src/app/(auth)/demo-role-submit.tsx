"use client";

import * as React from "react";
import { useFormStatus } from "react-dom";
import { ArrowUpRight, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Submit card for one demo role. While the sign-in action runs, the arrow turns into a spinner and the
 * button is busy (no double submit). The label stays first, so the accessible name still starts with the role (e2e).
 */
export function DemoRoleSubmit({ children, className }: { children: React.ReactNode; className?: string }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      aria-busy={pending || undefined}
      className={cn(
        "motion-press motion-lift relative block h-full min-h-[6.5rem] w-full rounded-2xl border-2 border-transparent bg-surface p-3 text-left shadow-card focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring aria-busy:cursor-progress",
        className,
      )}
    >
      {children}
      <span className="absolute right-3 top-3 text-muted-foreground" aria-hidden>
        {pending ? <Loader2 className="size-4 animate-spin" /> : <ArrowUpRight className="size-4" />}
      </span>
    </button>
  );
}
