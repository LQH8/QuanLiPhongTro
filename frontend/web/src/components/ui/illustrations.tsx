import * as React from "react";
import { cn } from "@/lib/utils";

/**
 * Hand-drawn spot illustrations for empty / error / forbidden / sent states. Pure SVG with token fills, so they follow
 * light/dark mode. Decorative: always aria-hidden (the heading next to them carries the meaning).
 */
type Props = { className?: string };

function Frame({ className, children }: Props & { children: React.ReactNode }) {
  return (
    <svg viewBox="0 0 160 120" className={cn("h-28 w-auto", className)} aria-hidden fill="none" strokeLinecap="round" strokeLinejoin="round">
      {children}
    </svg>
  );
}

/** Empty: a small house with an open door and a mint path. */
export function EmptyIllustration({ className }: Props) {
  return (
    <Frame className={className}>
      <ellipse cx="80" cy="104" rx="58" ry="8" className="fill-brand-soft" />
      <path d="M40 60 80 28l40 32v40H40z" className="fill-surface stroke-brand" strokeWidth="3" />
      <path d="M32 64 80 24l48 40" className="stroke-primary" strokeWidth="4" />
      <rect x="70" y="72" width="20" height="28" rx="3" className="fill-brand-soft stroke-brand" strokeWidth="3" />
      <rect x="50" y="66" width="14" height="10" rx="2.5" className="fill-window" />
      <rect x="96" y="66" width="14" height="10" rx="2.5" className="fill-window" />
      <circle cx="132" cy="30" r="5" className="fill-coral" />
      <circle cx="24" cy="40" r="3.5" className="fill-info" />
      <path d="M140 52l4 4m0-4-4 4" className="stroke-warning" strokeWidth="2.5" />
    </Frame>
  );
}

/** Error: an unplugged cable with a coral spark. */
export function ErrorIllustration({ className }: Props) {
  return (
    <Frame className={className}>
      <ellipse cx="80" cy="104" rx="58" ry="8" className="fill-danger-soft" />
      <path d="M18 70h34a10 10 0 0 0 10-10v-6" className="stroke-primary" strokeWidth="4" />
      <rect x="54" y="38" width="18" height="18" rx="4" className="fill-surface stroke-primary" strokeWidth="3.5" />
      <path d="M142 70h-34a10 10 0 0 1-10-10v-6" className="stroke-primary" strokeWidth="4" />
      <rect x="88" y="38" width="18" height="18" rx="4" className="fill-danger-soft stroke-danger" strokeWidth="3.5" />
      <path d="M92 38v-8m10 8v-8" className="stroke-danger" strokeWidth="3" />
      <path d="M80 20l-4 10h8l-4 10" className="stroke-coral" strokeWidth="3" />
      <circle cx="38" cy="30" r="4" className="fill-warning" />
    </Frame>
  );
}

/** Forbidden: a door with a lock. */
export function ForbiddenIllustration({ className }: Props) {
  return (
    <Frame className={className}>
      <ellipse cx="80" cy="104" rx="58" ry="8" className="fill-warning-soft" />
      <rect x="52" y="22" width="56" height="78" rx="6" className="fill-surface stroke-primary" strokeWidth="3.5" />
      <rect x="62" y="32" width="36" height="58" rx="4" className="fill-primary-soft" />
      <rect x="68" y="58" width="24" height="20" rx="4" className="fill-warning stroke-warning-strong" strokeWidth="2.5" />
      <path d="M73 58v-6a7 7 0 0 1 14 0v6" className="stroke-warning-strong" strokeWidth="3" />
      <circle cx="80" cy="67" r="2.5" className="fill-primary" />
      <circle cx="128" cy="36" r="4" className="fill-brand" />
      <circle cx="30" cy="52" r="3" className="fill-coral" />
    </Frame>
  );
}

/** Sent: a paper plane leaving a dashed mint trail. */
export function SentIllustration({ className }: Props) {
  return (
    <Frame className={className}>
      <ellipse cx="80" cy="104" rx="58" ry="8" className="fill-brand-soft" />
      <path d="M20 86c20-6 34-18 48-34" className="stroke-brand" strokeWidth="3" strokeDasharray="2 8" />
      <path d="M66 54 136 22l-22 70-18-24z" className="fill-surface stroke-primary" strokeWidth="3.5" />
      <path d="m96 68 40-46" className="stroke-primary" strokeWidth="3" />
      <path d="m96 68-4 22 14-12" className="fill-brand-soft stroke-primary" strokeWidth="3" />
      <circle cx="132" cy="80" r="4" className="fill-window" />
      <circle cx="30" cy="34" r="3.5" className="fill-info" />
    </Frame>
  );
}
