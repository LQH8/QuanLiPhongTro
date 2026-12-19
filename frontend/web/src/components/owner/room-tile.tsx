"use client";

import * as React from "react";
import Link from "next/link";
import { formatVND } from "@smarthost/shared";
import { SharedElement } from "@/components/motion/shared-element";
import { cn } from "@/lib/utils";
import { ROOM_KIND, type RoomKind } from "./room-kind";

type Align = "start" | "center" | "end";
const PREVIEW_WIDTH = 176; // w-44

/**
 * One room on the map. Motion only explains a change:
 *  - hover (mouse) / keyboard focus: 2 px lift + a mini preview card after 150 ms (never on touch: Tailwind's
 *    hover variant only applies to hover-capable pointers, and taps do not match :focus-visible)
 *  - status changes after mount: colours cross-fade (220 ms) and the status dot ripples once
 *  - status filter: non-matching tiles dim (opacity .25 + scale .96) so the building layout stays put;
 *    matching tiles pulse once
 *  - click: the tile morphs into the room detail header (SharedElement)
 */
export function RoomTile({
  id,
  code,
  kind,
  line,
  ariaLabel,
  tenantName,
  rentAmount,
  debtAmount,
  match,
}: {
  id: string;
  code: string;
  kind: RoomKind;
  /** second line on the tile (tenant short name or status word) */
  line: string;
  ariaLabel: string;
  tenantName: string | null;
  rentAmount: number;
  debtAmount: number;
  /** undefined = no filter active */
  match?: boolean;
}) {
  const meta = ROOM_KIND[kind];

  // Status changed after mount → one ripple on the dot (adjusting state during render, no effect needed).
  const [prevKind, setPrevKind] = React.useState(kind);
  const [ripples, setRipples] = React.useState(0);
  if (prevKind !== kind) {
    setPrevKind(kind);
    setRipples((n) => n + 1);
  }

  // Filter: matching tiles pulse once (on mount with a filter active, or when they start matching).
  const [prevMatch, setPrevMatch] = React.useState(match);
  const [pulse, setPulse] = React.useState(match === true);
  if (prevMatch !== match) {
    setPrevMatch(match);
    if (match) setPulse(true);
  }

  // Keep the preview inside the map: centre it unless the tile sits near the left/right edge.
  const [align, setAlign] = React.useState<Align>("center");
  const place = (el: HTMLElement) => {
    const map = el.closest("[data-room-map]");
    if (!map) return;
    const m = map.getBoundingClientRect();
    const t = el.getBoundingClientRect();
    const mid = t.left + t.width / 2;
    setAlign(mid - PREVIEW_WIDTH / 2 < m.left ? "start" : mid + PREVIEW_WIDTH / 2 > m.right ? "end" : "center");
  };

  return (
    <li
      className="group/tile relative hover:z-10 focus-within:z-10"
      onPointerEnter={(e) => place(e.currentTarget)}
      onFocus={(e) => place(e.currentTarget)}
    >
      <SharedElement name={`room-${id}`}>
        <div
          className={cn(
            "transition-[opacity,scale] duration-(--dur-base) ease-(--ease-standard)",
            match === false && "scale-96 opacity-25",
            pulse && "animate-pulse-once",
          )}
          onAnimationEnd={(e) => {
            if (e.target === e.currentTarget) setPulse(false);
          }}
        >
          <Link
            href={`/dashboard/rooms/${id}`}
            className={cn(
              "motion-lift motion-press relative flex h-16 flex-col justify-center rounded-xl border px-2.5 outline-offset-2",
              "[transition:transform_var(--dur-fast)_var(--ease-standard),box-shadow_var(--dur-fast)_var(--ease-standard),background-color_var(--dur-base)_var(--ease-standard),border-color_var(--dur-base)_var(--ease-standard),color_var(--dur-base)_var(--ease-standard)]",
              "focus-visible:shadow-pop focus-visible:[transform:translateY(-2px)]",
              meta.tile,
            )}
          >
            <span className="text-[15px] font-bold leading-tight">{code}</span>
            <span className="truncate text-[13px] font-medium leading-tight">{line}</span>
            {/* full status for screen readers, AFTER the visible text so the accessible name starts with what is shown */}
            <span className="sr-only"> — {ariaLabel}</span>
            {meta.icon ? (
              // Bảo trì (wrench) / Còn nợ (banknote): an icon instead of the dot, so the status never rests on colour alone
              <meta.icon aria-hidden className="absolute right-1.5 top-1.5 size-3.5" />
            ) : (
              <span aria-hidden className="absolute right-2 top-2 inline-flex size-2">
                {ripples > 0 ? <span key={ripples} className={cn("absolute inset-0 animate-ripple rounded-full", meta.dot)} /> : null}
                <span className={cn("relative size-2 rounded-full transition-colors duration-(--dur-base)", meta.dot)} />
              </span>
            )}
          </Link>
        </div>
      </SharedElement>

      {/* Mini preview: mouse hover / keyboard focus only, after 150 ms; hides at once. Info is also in the sr-only text. */}
      <div
        aria-hidden
        className={cn(
          "pointer-events-none absolute bottom-full z-20 mb-2 w-44 translate-y-1 rounded-lg border border-border bg-surface p-2.5 text-[13px] text-foreground opacity-0 shadow-pop",
          "transition-[opacity,translate] duration-(--dur-fast) ease-(--ease-enter)",
          "group-hover/tile:translate-y-0 group-hover/tile:opacity-100 group-hover/tile:delay-(--dur-fast)",
          "group-has-focus-visible/tile:translate-y-0 group-has-focus-visible/tile:opacity-100 group-has-focus-visible/tile:delay-(--dur-fast)",
          align === "center" && "left-1/2 -translate-x-1/2",
          align === "start" && "left-0",
          align === "end" && "right-0",
        )}
      >
        <p className="flex items-center gap-1.5 font-semibold">
          <span className={cn("size-2 shrink-0 rounded-full", meta.dot)} />
          <span className="truncate">Phòng {code}</span>
        </p>
        <p className="mt-0.5 truncate text-muted-foreground-subtle">{tenantName ?? meta.label}</p>
        <p className="mt-1.5 flex justify-between gap-2 tabular-nums">
          <span className="text-muted-foreground-subtle">Giá</span>
          <span className="font-medium">{formatVND(rentAmount)}</span>
        </p>
        {debtAmount > 0 ? (
          <p className="flex justify-between gap-2 tabular-nums">
            <span className="text-muted-foreground-subtle">Nợ</span>
            <span className="font-semibold text-danger-strong">{formatVND(debtAmount)}</span>
          </p>
        ) : null}
      </div>
    </li>
  );
}
