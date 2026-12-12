import type { RoomStatus } from "@smarthost/types";
import { Badge, StatusIcon } from "@/components/ui/badge";
import { KIND_OF_STATUS, ROOM_KIND } from "./room-kind";

/** Room status badge from the single ROOM_KIND source: word + colour + icon (Bảo trì shows its wrench). */
export function RoomStatusBadge({ status, className }: { status: RoomStatus; className?: string }) {
  const meta = ROOM_KIND[KIND_OF_STATUS[status]];
  return (
    <Badge tone={meta.tone} className={className}>
      {meta.icon ? <meta.icon className="size-3.5 shrink-0" aria-hidden /> : <StatusIcon tone={meta.tone} />}
      {meta.label}
    </Badge>
  );
}
