import type { CSSProperties } from "react";
import type { RoomListItem } from "@smarthost/types";
import { stagger } from "@smarthost/config";
import { cn } from "@/lib/utils";
import { ROOM_KIND, roomKindOf, type RoomKind } from "./room-kind";
import { RoomTile } from "./room-tile";

/**
 * Sơ đồ phòng — rooms as coloured tiles, floor by floor (the layout Vietnamese landlords already know).
 * Colour always comes with a word (legend + the tile's second line), never colour alone.
 * Floors enter one after another (40 ms apart, CSS only); tile interactions live in RoomTile.
 */
function shortName(name: string | null) {
  return name ? name.trim().split(/\s+/).at(-1) : null;
}

export function RoomMapLegend({ className }: { className?: string }) {
  return (
    <ul className={cn("flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-muted-foreground-subtle", className)} aria-label="Chú thích màu">
      {(Object.keys(ROOM_KIND) as RoomKind[]).map((k) => (
        <li key={k} className="inline-flex items-center gap-1.5">
          <LegendMark kind={k} />
          {ROOM_KIND[k].label}
        </li>
      ))}
    </ul>
  );
}

/** Legend swatch: the tile's dot, or its icon (Bảo trì) — the legend shows exactly what the tiles show. */
export function LegendMark({ kind, className }: { kind: RoomKind; className?: string }) {
  const meta = ROOM_KIND[kind];
  return meta.icon ? (
    <meta.icon className={cn("size-3.5", meta.iconClass, className)} aria-hidden />
  ) : (
    <span className={cn("size-2.5 rounded-full", meta.dot, className)} aria-hidden />
  );
}

/**
 * `matchIds`: when a filter is active, every room is still drawn (the building layout stays stable) and rooms
 * not in the set are dimmed. Omit it when nothing is filtered.
 */
export function RoomMap({ rooms, limit, matchIds }: { rooms: RoomListItem[]; limit?: number; matchIds?: ReadonlySet<string> }) {
  const shown = limit ? rooms.slice(0, limit) : rooms;
  // building → floor → rooms, in natural order
  const groups = new Map<string, Map<string, RoomListItem[]>>();
  for (const r of [...shown].sort((a, b) => a.code.localeCompare(b.code, "vi", { numeric: true }))) {
    const b = `${r.buildingName} · ${r.propertyName}`;
    const f = r.floorName ?? "Chưa xếp tầng";
    if (!groups.has(b)) groups.set(b, new Map());
    const floors = groups.get(b)!;
    if (!floors.has(f)) floors.set(f, []);
    floors.get(f)!.push(r);
  }
  const multiBuilding = groups.size > 1;
  let row = 0;
  return (
    // overflow-x-clip: hidden previews near the edge never cause horizontal scrolling (y stays visible)
    <div data-room-map className="grid gap-x-8 gap-y-6 overflow-x-clip [overflow-clip-margin:8px] md:grid-cols-2 xl:grid-cols-3">
      {[...groups].map(([building, floors]) => (
        <section key={building} aria-label={building}>
          {multiBuilding ? <h3 className="mb-2 text-[15px] font-semibold text-foreground">{building}</h3> : null}
          <div className="space-y-2.5">
            {[...floors].map(([floor, list]) => {
              const delay: CSSProperties = { animationDelay: `${Math.min(row++, stagger.max) * stagger.step}ms` };
              return (
                <div key={floor} className="flex animate-fade-up items-start gap-3" style={delay}>
                  <p className="w-12 shrink-0 pt-3 text-[13px] font-medium text-muted-foreground-subtle">{floor}</p>
                  <ul className="grid flex-1 grid-cols-[repeat(auto-fill,minmax(72px,1fr))] gap-2">
                    {list.map((r) => {
                      const k = roomKindOf(r);
                      const label = ROOM_KIND[k].label;
                      return (
                        <RoomTile
                          key={r.id}
                          id={r.id}
                          code={r.code}
                          kind={k}
                          line={k === "vacant" || k === "reserved" || k === "maintenance" ? label : (shortName(r.currentTenantName) ?? label)}
                          ariaLabel={`Phòng ${r.code}: ${label}${r.currentTenantName ? `, ${r.currentTenantName}` : ""}`}
                          tenantName={r.currentTenantName}
                          rentAmount={r.base_rent_amount}
                          debtAmount={r.outstandingAmount}
                          match={matchIds ? matchIds.has(r.id) : undefined}
                        />
                      );
                    })}
                  </ul>
                </div>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}
