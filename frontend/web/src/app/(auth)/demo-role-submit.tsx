"use client";

import * as React from "react";
import { useFormStatus } from "react-dom";
import { ChevronRight, Loader2 } from "lucide-react";

/**
 * Submit button for one demo role. While the sign-in action runs, the chevron turns into a spinner and the
 * button is busy (no double submit). The label stays, so the accessible name still starts with the role (e2e).
 */
export function DemoRoleSubmit({ children }: { children: React.ReactNode }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      aria-busy={pending || undefined}
      className="motion-press flex min-h-14 w-full items-center gap-2.5 rounded-xl border border-border bg-surface px-2.5 py-2 text-left shadow-card hover:border-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring aria-busy:cursor-progress aria-busy:border-secondary"
    >
      {children}
      {pending ? (
        <Loader2 className="size-4 shrink-0 animate-spin text-secondary" aria-hidden />
      ) : (
        <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      )}
    </button>
  );
}
