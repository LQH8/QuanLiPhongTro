import Link from "next/link";
import { DoorOpen, LayoutGrid, List } from "lucide-react";
import { ROOM_STATUSES, type RoomStatus } from "@smarthost/types";
import { can, formatVND, ROOM_STATUS } from "@smarthost/shared";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState } from "@/components/ui/states";
import { StatusBadge } from "@/components/ui/badge";
import { CreateRoomDialog } from "@/components/forms/room-forms";
import { FilterBar } from "@/components/shared/filter-bar";
import { FilterChips } from "@/components/owner/filter-chips";
import { RoomChip } from "@/components/owner/room-chip";
import { RoomMap, RoomMapLegend } from "@/components/owner/room-map";
import { SharedElement } from "@/components/motion/shared-element";
import { ownerContext, sp, type SearchParams } from "@/lib/page";
import { cn } from "@/lib/utils";

export const metadata = { title: "Phòng" };

export default async function RoomsPage({ searchParams }: { searchParams: SearchParams }) {
  const { user, ds, ownerId } = await ownerContext("room.view");
  const params = await searchParams;
  const status = sp(params, "status") as RoomStatus | undefined;
  const view = sp(params, "view") === "list" ? "list" : "map";
  const filters = {
    propertyId: sp(params, "property"),
    buildingId: sp(params, "building"),
    status: status && (ROOM_STATUSES as readonly string[]).includes(status) ? status : undefined,
    search: sp(params, "q"),
  };
  const scope = { propertyId: filters.propertyId, buildingId: filters.buildingId };
  const [rooms, allRooms, buildings, properties, scopedRooms] = await Promise.all([
    ds.listRooms(ownerId, filters),
    ds.listRooms(ownerId, { ...scope, search: filters.search }),
    ds.listBuildings(ownerId),
    ds.listProperties(ownerId),
    // Map view keeps every room of the chosen khu/tòa on screen and dims the ones the status/search filter excludes.
    view === "map" && filters.search ? ds.listRooms(ownerId, scope) : Promise.resolve(null),
  ]);
  const mapRooms = scopedRooms ?? allRooms;
  const filtering = Boolean(filters.status || filters.search);
  const matchIds = filtering ? new Set(rooms.map((r) => r.id)) : undefined;
  const counts = Object.fromEntries(ROOM_STATUSES.map((s) => [s, allRooms.filter((r) => r.status === s).length])) as Record<RoomStatus, number>;
  const createBtn = can(user.roles, "room.manage") && buildings.length ? (
    <CreateRoomDialog buildings={buildings.map((b) => ({ id: b.id, name: b.name, propertyName: b.propertyName, floors: b.floors.map((f) => ({ id: f.id, name: f.name })) }))} />
  ) : null;

  const qs = (over: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    const all = { property: filters.propertyId, building: filters.buildingId, q: filters.search, status: filters.status, view: view === "list" ? "list" : undefined, ...over };
    for (const [k, v] of Object.entries(all)) if (v) p.set(k, v);
    const s = p.toString();
    return s ? `/dashboard/rooms?${s}` : "/dashboard/rooms";
  };

  return (
    <>
      <PageHeader title="Phòng" actions={createBtn} />
      <FilterChips
        label="Lọc theo trạng thái phòng"
        className="mb-4"
        items={[
          { href: qs({ status: undefined }), label: "Tất cả", count: allRooms.length, active: !filters.status },
          ...ROOM_STATUSES.map((s) => ({ href: qs({ status: s }), label: ROOM_STATUS[s].label, count: counts[s], active: filters.status === s })),
        ]}
      />
      <Card>
        <div className="flex flex-col gap-3 border-b border-border lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0 flex-1 [&>form]:border-b-0">
            <FilterBar
              action="/dashboard/rooms"
              search={{ name: "q", placeholder: "Tìm phòng, khách thuê…", defaultValue: filters.search }}
              selects={[
                { name: "property", label: "Khu trọ", allLabel: "Tất cả khu trọ", defaultValue: filters.propertyId, options: properties.map((p) => ({ value: p.id, label: p.name })) },
                { name: "building", label: "Tòa nhà", allLabel: "Tất cả tòa nhà", defaultValue: filters.buildingId, options: buildings.map((b) => ({ value: b.id, label: `${b.name} (${b.code})` })) },
              ]}
              extra={
                <>
                  {filters.status ? <input type="hidden" name="status" value={filters.status} /> : null}
                  {view === "list" ? <input type="hidden" name="view" value="list" /> : null}
                </>
              }
            />
          </div>
          <div className="flex gap-1 px-4 pb-4 lg:pb-0" role="group" aria-label="Cách xem">
            {[
              { v: "map", label: "Sơ đồ", icon: LayoutGrid },
              { v: "list", label: "Danh sách", icon: List },
            ].map((o) => (
              <Link
                key={o.v}
                href={qs({ view: o.v === "list" ? "list" : undefined })}
                aria-current={view === o.v ? "page" : undefined}
                className={cn(
                  "inline-flex min-h-11 items-center gap-2 rounded-lg px-3 text-[15px] font-medium",
                  view === o.v ? "bg-secondary-soft text-secondary-hover" : "text-muted-foreground-subtle hover:bg-surface-muted",
                )}
              >
                <o.icon className="size-5" aria-hidden /> {o.label}
              </Link>
            ))}
          </div>
        </div>
        {rooms.length === 0 ? (
          <EmptyState icon={DoorOpen} title="Không có phòng phù hợp" action={createBtn} />
        ) : view === "map" ? (
          <div className="p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
              <RoomMapLegend />
              {matchIds ? (
                <p role="status" className="animate-fade-in text-[13px] font-medium text-muted-foreground-subtle">
                  {rooms.length}/{mapRooms.length} phòng khớp lọc
                </p>
              ) : null}
            </div>
            <RoomMap rooms={mapRooms} matchIds={matchIds} />
          </div>
        ) : (
          <ul className="grid gap-3 p-4 sm:grid-cols-2 xl:grid-cols-3">
            {rooms.map((r) => (
              <li key={r.id}>
                <SharedElement name={`room-${r.id}`}>
                  <Link href={`/dashboard/rooms/${r.id}`} className="motion-press flex h-full items-start gap-3 rounded-xl border border-border bg-surface p-4 hover:bg-surface-muted">
                    <RoomChip code={r.code} tone="blue" />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-start justify-between gap-2">
                        <span className="truncate font-semibold">{r.currentTenantName ?? "Chưa có khách"}</span>
                        <StatusBadge status={r.status} map={ROOM_STATUS} />
                      </span>
                      <span className="mt-0.5 block text-[13px] text-muted-foreground-subtle">
                        {r.buildingName} · {r.floorName ?? "Chưa xếp tầng"}
                      </span>
                      <span className="mt-2 flex items-baseline justify-between gap-2 text-[15px]">
                        <span className="tabular-nums">
                          {formatVND(r.base_rent_amount)}
                          <span className="text-muted-foreground-subtle">/tháng</span>
                        </span>
                        {r.outstandingAmount > 0 ? <span className="font-semibold tabular-nums text-danger-strong">Nợ {formatVND(r.outstandingAmount)}</span> : null}
                      </span>
                    </span>
                  </Link>
                </SharedElement>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
