"use client";

import * as React from "react";
import { useMotionValueEvent, useScroll } from "motion/react";
import { cn } from "@/lib/utils";
import { ROOM_KIND, type RoomKindMeta } from "@/components/owner/room-kind";
import { useReducedMotionPreference } from "./use-media-query";

/* ────────────────────────────────────────────────────────────────────────────────────────────────────────────
 * Illustrative only (labelled "Minh họa"): same sample building as the hero mockup — 24 rooms, 21 rented.
 * ──────────────────────────────────────────────────────────────────────────────────────────────────────────── */
const FLOORS = 6;
const PER_FLOOR = 4;
const TOTAL = FLOORS * PER_FLOOR;
const RENTED = 21;
/** Order in which windows light up (a fixed shuffle so it looks like a real building filling up). */
const LIGHT_ORDER = [9, 2, 14, 21, 5, 17, 0, 11, 22, 7, 15, 3, 19, 12, 6, 23, 1, 16, 10, 20, 4, 13, 8, 18];

// SVG geometry (viewBox units)
const BODY = { x: 24, y: 52, w: 192, h: 238 };
const WIN = { w: 32, h: 24 };
const PAD_Y = 16;
const GAP_X = (BODY.w - PER_FLOOR * WIN.w) / (PER_FLOOR + 1);
const GAP_Y = (BODY.h - 2 * PAD_Y - FLOORS * WIN.h) / (FLOORS - 1);

/** Scroll progress 0…1 → number of lit windows. */
const toLit = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * RENTED);

/**
 * Building whose windows light up one by one while it scrolls through the viewport, with an occupancy
 * counter rising alongside. Server render, no-JS and reduced motion show the end state (21/24).
 * Windows cross-fade (opacity only). Screen readers get the final figure once, not the moving count.
 */
export function OccupancyBuilding({ className }: { className?: string }) {
  const ref = React.useRef<HTMLDivElement>(null);
  const reduce = useReducedMotionPreference();
  const [progressLit, setProgressLit] = React.useState(RENTED);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start 0.85", "center 0.45"] });

  useMotionValueEvent(scrollYProgress, "change", (v) => setProgressLit(toLit(v)));
  React.useEffect(() => {
    // sync once after layout is measured (the change event only fires on scroll)
    const id = requestAnimationFrame(() => setProgressLit(toLit(scrollYProgress.get())));
    return () => cancelAnimationFrame(id);
  }, [scrollYProgress]);

  const lit = reduce ? RENTED : progressLit;
  const litSet = new Set(LIGHT_ORDER.slice(0, lit));
  const percent = Math.round((lit / TOTAL) * 100);

  return (
    <figure ref={ref} data-testid="occupancy-building" data-lit={lit} className={cn("flex flex-col items-center gap-4 sm:flex-row sm:items-end sm:gap-8", className)}>
      <svg viewBox="0 0 240 300" className="w-full max-w-[15rem] shrink-0" aria-hidden>
        {/* roof: the Homi chevron */}
        <path d="M14 58 120 14l106 44" fill="none" strokeWidth={8} strokeLinecap="round" strokeLinejoin="round" className="stroke-primary" />
        <rect x={BODY.x} y={BODY.y} width={BODY.w} height={BODY.h} rx={8} strokeWidth={2} className="fill-surface stroke-border-strong" />
        {Array.from({ length: TOTAL }, (_, i) => {
          const floor = Math.floor(i / PER_FLOOR);
          const col = i % PER_FLOOR;
          const x = BODY.x + GAP_X + col * (WIN.w + GAP_X);
          const y = BODY.y + PAD_Y + floor * (WIN.h + GAP_Y);
          const on = litSet.has(i);
          return (
            <g key={i}>
              <rect x={x} y={y} width={WIN.w} height={WIN.h} rx={4} className="fill-surface-muted" />
              <rect
                x={x}
                y={y}
                width={WIN.w}
                height={WIN.h}
                rx={4}
                className="fill-brand transition-opacity duration-[var(--dur-base)] ease-[var(--ease-standard)]"
                style={{ opacity: on ? 1 : 0 }}
              />
            </g>
          );
        })}
        <path d="M8 292h224" strokeWidth={4} strokeLinecap="round" className="stroke-border-strong" />
      </svg>
      <figcaption className="w-full text-center sm:text-left">
        <span className="sr-only">
          Minh họa: tòa nhà {TOTAL} phòng, {RENTED} phòng đang thuê.
        </span>
        <span aria-hidden className="block text-[44px] font-semibold leading-none tabular-nums text-foreground">
          {lit}
          <span className="text-[28px] text-muted-foreground">/{TOTAL}</span>
        </span>
        <span aria-hidden className="mt-1 block text-[17px] font-semibold text-foreground">phòng đang thuê</span>
        <span aria-hidden className="mt-3 block h-2 w-full overflow-hidden rounded-full bg-surface-muted sm:max-w-[12rem]">
          <span
            className="block h-full origin-left rounded-full bg-brand transition-transform duration-[var(--dur-base)] ease-[var(--ease-standard)]"
            style={{ transform: `scaleX(${percent / 100})` }}
          />
        </span>
        <span aria-hidden className="mt-1.5 block text-[15px] tabular-nums text-muted-foreground-subtle">Lấp đầy {percent}%</span>
        <span className="mt-3 inline-block rounded-full bg-surface-muted px-2.5 py-1 text-[13px] font-medium text-muted-foreground-subtle">Minh họa</span>
      </figcaption>
    </figure>
  );
}

/* ── Mini room map ──────────────────────────────────────────────────────────────────────────────────────── */
type Kind = "vacant" | "rented" | "debt";
const NEXT: Record<Kind, Kind> = { vacant: "rented", rented: "debt", debt: "vacant" };
// Same colours + words as the owner's real "Sơ đồ phòng": one source, components/owner/room-kind.ts.
const textOf = (tile: string) => tile.split(" ").filter((c) => c.startsWith("text-")).join(" ");
const KIND: Record<Kind, { label: string; layer: string; text: string; dot: string; icon?: RoomKindMeta["icon"] }> = {
  vacant: { label: ROOM_KIND.vacant.label, layer: ROOM_KIND.vacant.tile, text: textOf(ROOM_KIND.vacant.tile), dot: ROOM_KIND.vacant.dot },
  rented: { label: ROOM_KIND.rented.label, layer: ROOM_KIND.rented.tile, text: textOf(ROOM_KIND.rented.tile), dot: ROOM_KIND.rented.dot },
  debt: { label: ROOM_KIND.debt.label, layer: ROOM_KIND.debt.tile, text: textOf(ROOM_KIND.debt.tile), dot: ROOM_KIND.debt.dot, icon: ROOM_KIND.debt.icon },
};
const KINDS = Object.keys(KIND) as Kind[];

function KindIcon({ kind }: { kind: Kind }) {
  const Icon = KIND[kind].icon;
  return Icon ? <Icon className="size-3.5 shrink-0" /> : null;
}
const START: Array<[string, Kind]> = [
  ["101", "rented"],
  ["102", "vacant"],
  ["103", "debt"],
  ["201", "rented"],
  ["202", "rented"],
  ["203", "vacant"],
];

/**
 * A few room tiles; hovering (mouse) or tapping / pressing Enter cycles Trống → Đang thuê → Còn nợ.
 * Colour cross-fades (stacked layers, opacity only) and the word changes with it — colour is never alone.
 * Keyboard focus alone does not change anything (tabbing through must not edit), activation does.
 */
export function MiniRoomMap({ className }: { className?: string }) {
  const [rooms, setRooms] = React.useState(START);
  const [said, setSaid] = React.useState("");
  const cycle = (code: string) => {
    const current = rooms.find(([c]) => c === code);
    if (!current) return;
    setRooms((list) => list.map(([c, k]) => (c === code ? [c, NEXT[k]] : [c, k])));
    setSaid(`Phòng ${code}: ${KIND[NEXT[current[1]]].label}`);
  };

  return (
    <div className={className}>
      <ul className="grid grid-cols-3 gap-2" aria-label="Sơ đồ phòng minh họa" data-testid="mini-room-map">
        {rooms.map(([code, k]) => (
          <li key={code}>
            <button
              type="button"
              data-status={k}
              onClick={() => cycle(code)}
              onPointerEnter={(e) => {
                if (e.pointerType === "mouse") cycle(code);
              }}
              aria-label={`Phòng ${code}: ${KIND[k].label}. Bấm để đổi trạng thái`}
              className="motion-press relative isolate flex h-16 w-full flex-col justify-center overflow-hidden rounded-xl px-3 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              {KINDS.map((kind) => (
                <span
                  key={kind}
                  aria-hidden
                  className={cn(
                    "absolute inset-0 -z-10 rounded-xl border transition-opacity duration-[var(--dur-base)] ease-[var(--ease-standard)]",
                    KIND[kind].layer,
                  )}
                  style={{ opacity: kind === k ? 1 : 0 }}
                />
              ))}
              <span aria-hidden className={cn("text-[15px] font-bold leading-tight", KIND[k].text)}>
                {code}
              </span>
              <span key={k} aria-hidden className={cn("inline-flex animate-fade-in items-center gap-1 text-[13px] font-medium leading-tight", KIND[k].text)}>
                <KindIcon kind={k} />
                {KIND[k].label}
              </span>
            </button>
          </li>
        ))}
      </ul>
      <p aria-live="polite" className="sr-only">
        {said}
      </p>
      <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-muted-foreground-subtle" aria-label="Chú thích màu">
        {KINDS.map((k) => (
          <li key={k} className="inline-flex items-center gap-1.5">
            <span className={cn("size-2.5 rounded-full", KIND[k].dot)} aria-hidden />
            {KIND[k].label}
          </li>
        ))}
      </ul>
    </div>
  );
}
