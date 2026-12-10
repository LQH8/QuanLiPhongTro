import type { RoomListItem } from "@smarthost/types";

/**
 * Room map tile kinds (shared by the server-rendered map and the client tile).
 * Colour always comes with a word (legend + the tile's second line), never colour alone.
 */
export type RoomKind = "rented" | "debt" | "vacant" | "reserved" | "maintenance";

export const ROOM_KIND: Record<RoomKind, { label: string; tile: string; dot: string }> = {
  rented: { label: "Đang thuê", tile: "border-success/35 bg-success-soft text-success-strong", dot: "bg-success" },
  debt: { label: "Còn nợ", tile: "border-danger/35 bg-danger-soft text-danger-strong", dot: "bg-danger" },
  vacant: { label: "Trống", tile: "border-secondary/30 bg-secondary-soft text-secondary-hover", dot: "bg-secondary" },
  reserved: { label: "Đã cọc", tile: "border-primary/20 bg-primary-soft text-primary", dot: "bg-primary" },
  maintenance: { label: "Sửa chữa", tile: "border-warning/40 bg-warning-soft text-warning-strong", dot: "bg-warning" },
};

export function roomKindOf(r: Pick<RoomListItem, "status" | "outstandingAmount">): RoomKind {
  if (r.status === "maintenance") return "maintenance";
  if (r.status === "reserved") return "reserved";
  if (r.status === "vacant") return "vacant";
  return r.outstandingAmount > 0 ? "debt" : "rented";
}
