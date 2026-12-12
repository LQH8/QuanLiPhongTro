import type { RoomListItem } from "@smarthost/types";

/**
 * Room map tile kinds (shared by the server-rendered map and the client tile).
 * Colour always comes with a word (legend + the tile's second line), never colour alone.
 */
export type RoomKind = "rented" | "debt" | "vacant" | "reserved" | "maintenance";

export const ROOM_KIND: Record<RoomKind, { label: string; tile: string; dot: string }> = {
  rented: { label: "Đang thuê", tile: "border-brand/30 bg-brand-soft text-brand-strong", dot: "bg-brand" },
  debt: { label: "Còn nợ", tile: "border-danger/35 bg-danger-soft text-danger-strong", dot: "bg-danger" },
  vacant: { label: "Trống", tile: "border-dashed border-border-strong bg-surface text-muted-foreground-subtle", dot: "bg-border-strong" },
  reserved: { label: "Đã cọc", tile: "border-warning/40 bg-warning-soft text-warning-strong", dot: "bg-warning" },
  maintenance: { label: "Sửa chữa", tile: "border-coral/40 bg-coral-soft text-coral-strong", dot: "bg-coral" },
};

export function roomKindOf(r: Pick<RoomListItem, "status" | "outstandingAmount">): RoomKind {
  if (r.status === "maintenance") return "maintenance";
  if (r.status === "reserved") return "reserved";
  if (r.status === "vacant") return "vacant";
  return r.outstandingAmount > 0 ? "debt" : "rented";
}
