import Link from "next/link";
import { ChevronRight } from "lucide-react";
import type { RoomListItem } from "@smarthost/types";
import { ROOM_KIND, roomKindOf, type RoomKind } from "@/components/owner/room-kind";
import { LegendMark } from "@/components/owner/room-map";
import { cn } from "@/lib/utils";

/**
 * Phone-size stand-in for the room map: one count per room kind (word + the legend's dot/icon, same source as the map legend)
 * and a link to the full map. Each count links to the rooms page; "Còn nợ" has no room status of its own, so it opens the full list.
 */
export function RoomSummary({ rooms, className }: { rooms: Array<Pick<RoomListItem, "status" | "outstandingAmount">>; className?: string }) {
  const counts = new Map<RoomKind, number>();
  for (const r of rooms) {
    const k = roomKindOf(r);
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  const kinds = Object.keys(ROOM_KIND) as RoomKind[];
  return (
    <div className={className}>
      <ul className="grid grid-cols-2 gap-2" aria-label="Số phòng theo trạng thái">
        {kinds.map((k) => {
          const n = counts.get(k) ?? 0;
          return (
            <li key={k}>
              <Link
                href={k === "debt" ? "/dashboard/rooms" : `/dashboard/rooms?status=${STATUS_PARAM[k]}`}
                className={cn(
                  "flex min-h-14 items-center gap-2.5 rounded-2xl border border-border bg-surface px-3 py-2 transition-colors hover:bg-surface-muted",
                  n === 0 && "text-muted-foreground",
                )}
              >
                <span className="inline-flex w-4 shrink-0 justify-center" aria-hidden>
                  <LegendMark kind={k} />
                </span>
                <span className="min-w-0 flex-1 text-[15px] font-medium">{ROOM_KIND[k].label}</span>
                <span className="text-[19px] font-bold tabular-nums text-foreground">{n}</span>
              </Link>
            </li>
          );
        })}
      </ul>
      <Link
        href="/dashboard/rooms"
        className="mt-3 inline-flex min-h-11 items-center gap-0.5 rounded-lg px-2 text-sm font-semibold text-secondary hover:bg-secondary-soft"
      >
        Xem sơ đồ phòng ({rooms.length} phòng) <ChevronRight className="size-4" aria-hidden />
      </Link>
    </div>
  );
}

/** Room-list `?status=` value per map kind ("debt" rooms are occupied, so they never map to a status filter). */
const STATUS_PARAM: Record<RoomKind, string> = {
  rented: "occupied",
  debt: "occupied",
  vacant: "vacant",
  reserved: "reserved",
  maintenance: "maintenance",
};
