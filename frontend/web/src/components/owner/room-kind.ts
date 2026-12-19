import { Banknote, Wrench, type LucideIcon } from "lucide-react";
import type { RoomListItem, RoomStatus } from "@smarthost/types";
import { ROOM_STATUS, type StatusTone } from "@smarthost/shared";
import type { TileTone } from "@/components/ui/icon-tile";

/**
 * Room status look — the ONE source for every room chip, map tile, legend, filter chip and table badge on the web.
 * Names come from ROOM_STATUS (@smarthost/shared, also used by mobile): Trống · Đang thuê · Đã cọc · Bảo trì,
 * plus the map-only overlay "Còn nợ" (an occupied room with an outstanding balance).
 *
 *  Trống      neutral grey, dashed tile (a stronger dashed edge in dark mode so empty rooms do not vanish)
 *  Đang thuê  emerald (success)
 *  Đã cọc     sky (info) — NOT amber: amber sat too close to the coral "Còn nợ" on a projector
 *  Bảo trì    ruby (danger) + wrench icon + heavier border — never mistaken for an amber deposit
 *  Còn nợ     coral + banknote icon (map overlay only; the icon keeps it apart from sky and ruby)
 *
 * Colour always comes with a word (legend, the tile's second line, badges); Bảo trì and Còn nợ also carry an icon.
 */
export type RoomKind = "rented" | "debt" | "vacant" | "reserved" | "maintenance";

export interface RoomKindMeta {
  label: string;
  /** StatusBadge / FilterChips tone */
  tone: StatusTone;
  /** RoomChip tone in lists */
  chip: TileTone;
  /** map tile classes */
  tile: string;
  /** legend / status dot */
  dot: string;
  /** small icon on the tile (status not by colour alone) */
  icon?: LucideIcon;
  /** icon colour outside the tile (legend) */
  iconClass?: string;
}

export const ROOM_KIND: Record<RoomKind, RoomKindMeta> = {
  rented: {
    label: ROOM_STATUS.occupied.label,
    tone: ROOM_STATUS.occupied.tone,
    chip: "green",
    tile: "border-success/35 bg-success-soft text-success-strong",
    dot: "bg-success",
  },
  debt: {
    label: "Còn nợ",
    tone: "warning",
    chip: "coral",
    tile: "border-coral/45 bg-coral-soft text-coral-strong",
    dot: "bg-coral",
    icon: Banknote,
    iconClass: "text-coral-strong",
  },
  vacant: {
    label: ROOM_STATUS.vacant.label,
    tone: ROOM_STATUS.vacant.tone,
    chip: "gray",
    tile: "border-dashed border-border-strong bg-surface text-muted-foreground-subtle dark:border-muted-foreground/70 dark:bg-transparent",
    dot: "bg-border-strong dark:bg-muted-foreground",
  },
  reserved: {
    label: ROOM_STATUS.reserved.label,
    tone: "info",
    chip: "sky",
    tile: "border-info/45 bg-info-soft text-info-strong",
    dot: "bg-info",
  },
  maintenance: {
    label: ROOM_STATUS.maintenance.label,
    tone: ROOM_STATUS.maintenance.tone,
    chip: "red",
    tile: "border-2 border-danger/60 bg-danger-soft text-danger-strong",
    dot: "bg-danger",
    icon: Wrench,
    iconClass: "text-danger-strong",
  },
};

/** Room status (DB enum) → kind, without the debt overlay — for filter chips and badges. */
export const KIND_OF_STATUS: Record<RoomStatus, RoomKind> = { vacant: "vacant", occupied: "rented", reserved: "reserved", maintenance: "maintenance" };

export function roomKindOf(r: Pick<RoomListItem, "status" | "outstandingAmount">): RoomKind {
  if (r.status === "maintenance") return "maintenance";
  if (r.status === "reserved") return "reserved";
  if (r.status === "vacant") return "vacant";
  return r.outstandingAmount > 0 ? "debt" : "rented";
}
