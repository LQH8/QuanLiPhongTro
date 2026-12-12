import { Wrench, type LucideIcon } from "lucide-react";
import type { RoomListItem, RoomStatus } from "@smarthost/types";
import { ROOM_STATUS, type StatusTone } from "@smarthost/shared";
import type { TileTone } from "@/components/ui/icon-tile";

/**
 * Room status look — the ONE source for every room chip, map tile, legend, filter chip and table badge on the web.
 * Names come from ROOM_STATUS (@smarthost/shared, also used by mobile): Trống · Đang thuê · Đã cọc · Bảo trì,
 * plus the map-only overlay "Còn nợ" (an occupied room with an outstanding balance).
 *
 *  Trống      neutral grey, dashed tile
 *  Đang thuê  emerald (success)
 *  Còn nợ     ruby (danger)
 *  Đã cọc     amber (warning)
 *  Bảo trì    sky (info) + wrench icon — far from amber and ruby so it is never mistaken for a deposit or a debt
 *
 * Colour always comes with a word (legend, the tile's second line, badges), and Bảo trì also carries an icon.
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
  debt: { label: "Còn nợ", tone: "danger", chip: "red", tile: "border-danger/35 bg-danger-soft text-danger-strong", dot: "bg-danger" },
  vacant: {
    label: ROOM_STATUS.vacant.label,
    tone: ROOM_STATUS.vacant.tone,
    chip: "gray",
    tile: "border-dashed border-border-strong bg-surface text-muted-foreground-subtle",
    dot: "bg-border-strong",
  },
  reserved: {
    label: ROOM_STATUS.reserved.label,
    tone: ROOM_STATUS.reserved.tone,
    chip: "amber",
    tile: "border-warning/45 bg-warning-soft text-warning-strong",
    dot: "bg-warning",
  },
  maintenance: {
    label: ROOM_STATUS.maintenance.label,
    tone: ROOM_STATUS.maintenance.tone,
    chip: "sky",
    tile: "border-2 border-info/60 bg-info-soft text-info-strong",
    dot: "bg-info",
    icon: Wrench,
    iconClass: "text-info-strong",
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
