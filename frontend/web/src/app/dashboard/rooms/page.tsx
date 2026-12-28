import Link from "next/link";
import { Archive, Box, DoorOpen, LayoutGrid, Map as MapIcon, Table2 } from "lucide-react";
import { ROOM_STATUSES, type RoomStatus } from "@smarthost/types";
import { addMonthsToPeriod, BASELINE_MONTHS, can, formatDate, formatVND, periodOf } from "@smarthost/shared";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState } from "@/components/ui/states";
import { Segmented } from "@/components/ui/segmented";
import { DataTable } from "@/components/ui/table";
import type { RoomListItem } from "@smarthost/types";
import { CreateRoomDialog } from "@/components/forms/room-forms";
import { FilterBar } from "@/components/shared/filter-bar";
import { FilterChips } from "@/components/owner/filter-chips";
import { RoomChip } from "@/components/owner/room-chip";
import { LegendMark, RoomMap, RoomMapLegend } from "@/components/owner/room-map";
import { KIND_OF_STATUS, ROOM_KIND, roomKindOf } from "@/components/owner/room-kind";
import { RoomStatusBadge } from "@/components/owner/room-status-badge";
import { SharedElement } from "@/components/motion/shared-element";
import { Building3D } from "@/components/owner/building-3d";
import { toRooms3D } from "@/components/owner/building-3d/model";
import { ownerContext, sp, type SearchParams } from "@/lib/page";

export const metadata = { title: "Phòng" };

export default async function RoomsPage({ searchParams }: { searchParams: SearchParams }) {
  const { user, ds, ownerId } = await ownerContext("room.view");
  const params = await searchParams;
  const status = sp(params, "status") as RoomStatus | undefined;
  // "Ngừng sử dụng" rooms live outside the normal views (no map / 3D): their own list, to open and restore them
  const archivedMode = sp(params, "status") === "archived";
  const rawView = sp(params, "view");
  const view = rawView === "list" || rawView === "table" || rawView === "3d" ? rawView : "map";
  const filters = {
    propertyId: sp(params, "property"),
    buildingId: sp(params, "building"),
    status: status && (ROOM_STATUSES as readonly string[]).includes(status) ? status : undefined,
    search: sp(params, "q"),
  };
  const scope = { propertyId: filters.propertyId, buildingId: filters.buildingId };
  const spatial = view === "map" || view === "3d";
  const [rooms, allRooms, buildings, properties, scopedRooms, invoices, archivedRooms, utility, assets] = await Promise.all([
    ds.listRooms(ownerId, filters),
    ds.listRooms(ownerId, { ...scope, search: filters.search }),
    ds.listBuildings(ownerId),
    ds.listProperties(ownerId),
    // Map view keeps every room of the chosen khu/tòa on screen and dims the ones the status/search filter excludes.
    spatial && filters.search ? ds.listRooms(ownerId, scope) : Promise.resolve(null),
    // 3D "Thanh toán" lens (read-only): this month's invoices + every unpaid one — not the whole history
    view === "3d"
      ? Promise.all([
          ds.listInvoices(ownerId, { period: periodOf() }),
          ...(["issued", "partially_paid", "overdue"] as const).map((status) => ds.listInvoices(ownerId, { status })),
        ]).then((lists) => [...new Map(lists.flat().map((i) => [i.id, i])).values()])
      : Promise.resolve([]),
    ds.listRooms(ownerId, { ...scope, search: filters.search, archived: true }),
    // 3D "Điện nước" lens: this month's readings + the 6 months before (each meter's usual level)
    view === "3d"
      ? Promise.all([
          ds.listUtilityReadings(ownerId, { period: periodOf() }),
          ds.listReadingsBetween(ownerId, addMonthsToPeriod(periodOf(), -BASELINE_MONTHS), addMonthsToPeriod(periodOf(), -1)),
        ]).then(([readings, history]) => ({ period: periodOf(), readings, history }))
      : Promise.resolve(undefined),
    // 3D: the equipment drawn inside opened rooms
    view === "3d" ? ds.listRoomEquipment(ownerId) : Promise.resolve([]),
  ]);
  const mapRooms = scopedRooms ?? allRooms;
  const filtering = Boolean(filters.status || filters.search);
  const matchIds = filtering ? new Set(rooms.map((r) => r.id)) : undefined;
  const counts = Object.fromEntries(ROOM_STATUSES.map((s) => [s, allRooms.filter((r) => r.status === s).length])) as Record<RoomStatus, number>;
  const createBtn = can(user.roles, "room.manage") && buildings.length ? (
    <CreateRoomDialog buildings={buildings.map((b) => ({ id: b.id, name: b.name, propertyName: b.propertyName, floors: b.floors.map((f) => ({ id: f.id, name: f.name, level: f.level })) }))} />
  ) : null;

  const qs = (over: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    const all = { property: filters.propertyId, building: filters.buildingId, q: filters.search, status: filters.status, view: view === "map" ? undefined : view, ...over };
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
          { href: qs({ status: undefined }), label: "Tất cả", count: allRooms.length, active: !filters.status && !archivedMode },
          ...ROOM_STATUSES.map((s) => {
            const kind = KIND_OF_STATUS[s];
            return { href: qs({ status: s }), label: ROOM_KIND[kind].label, count: counts[s], active: filters.status === s, tone: ROOM_KIND[kind].tone, mark: ROOM_KIND[kind].icon ? <LegendMark kind={kind} /> : undefined };
          }),
          ...(archivedRooms.length || archivedMode
            ? [{ href: qs({ status: "archived", view: undefined }), label: "Ngừng sử dụng", count: archivedRooms.length, active: archivedMode, mark: <Archive className="size-3.5" aria-hidden /> }]
            : []),
        ]}
      />
      {archivedMode ? (
        <Card>
          {archivedRooms.length === 0 ? (
            <EmptyState icon={Archive} title="Không có phòng ngừng sử dụng" description="Phòng bạn chuyển sang Ngừng sử dụng sẽ nằm ở đây, mở lại được bất cứ lúc nào." />
          ) : (
            <>
              <p className="border-b border-border px-5 py-3 text-[15px] text-muted-foreground">
                Các phòng này không hiện trong sơ đồ, mô hình 3D và không tính vào gói. Mở một phòng để xem lịch sử hoặc mở lại phòng.
              </p>
              <ul className="grid gap-3 p-4 sm:grid-cols-2 xl:grid-cols-3">
                {archivedRooms.map((r) => (
                  <li key={r.id}>
                    <Link href={`/dashboard/rooms/${r.id}`} className="motion-press flex h-full items-start gap-3 rounded-2xl border border-dashed border-border-strong bg-surface-muted/60 p-4">
                      <RoomChip code={r.code} tone={ROOM_KIND.vacant.chip} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-semibold">Phòng {r.code}</span>
                        <span className="mt-0.5 block text-[13px] text-muted-foreground-subtle">
                          {r.buildingName} · {r.floorName ?? "Chưa xếp tầng"}
                        </span>
                        <span className="mt-2 block text-[13px] text-muted-foreground">Ngừng từ {r.archived_at ? formatDate(r.archived_at) : "—"}</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          )}
        </Card>
      ) : (
      <Card>
        <div className="flex flex-col gap-3 border-b border-border xl:flex-row xl:items-center xl:justify-between">
          <div className="min-w-0 flex-1 [&>form]:border-b-0">
            <FilterBar
              action="/dashboard/rooms"
              inline
              search={{ name: "q", placeholder: "Tìm phòng, khách thuê…", defaultValue: filters.search }}
              selects={[
                { name: "property", label: "Khu trọ", allLabel: "Tất cả khu trọ", defaultValue: filters.propertyId, options: properties.map((p) => ({ value: p.id, label: p.name })) },
                { name: "building", label: "Tòa nhà", allLabel: "Tất cả tòa nhà", defaultValue: filters.buildingId, options: buildings.map((b) => ({ value: b.id, label: `${b.name} (${b.code})` })) },
              ]}
              extra={
                <>
                  {filters.status ? <input type="hidden" name="status" value={filters.status} /> : null}
                  {view !== "map" ? <input type="hidden" name="view" value={view} /> : null}
                </>
              }
            />
          </div>
          <div className="shrink-0 px-4 pb-4 xl:pb-0 xl:pl-0">
            <Segmented
              label="Cách xem"
              value={view}
              items={[
                { value: "map", href: qs({ view: undefined }), label: "Sơ đồ", icon: <MapIcon className="hidden size-4 sm:block" aria-hidden /> },
                { value: "list", href: qs({ view: "list" }), label: "Lưới", icon: <LayoutGrid className="hidden size-4 sm:block" aria-hidden /> },
                { value: "table", href: qs({ view: "table" }), label: "Bảng", icon: <Table2 className="hidden size-4 sm:block" aria-hidden /> },
                { value: "3d", href: qs({ view: "3d" }), label: "3D", icon: <Box className="hidden size-4 sm:block" aria-hidden /> },
              ]}
            />
          </div>
        </div>
        {view === "3d" && (!filtering || rooms.length > 0) ? (
          <div className="p-3 sm:p-4">
            <Building3D
              buildings={buildings
                .filter((b) => (!filters.propertyId || b.property_id === filters.propertyId) && (!filters.buildingId || b.id === filters.buildingId))
                .map((b) => ({ id: b.id, name: b.name, code: b.code, propertyId: b.property_id, propertyName: b.propertyName, floors: b.floors.map((f) => ({ id: f.id, name: f.name, level: f.level })) }))}
              rooms={toRooms3D(mapRooms, invoices, new Date(), utility, assets)}
              matchIds={matchIds ? [...matchIds] : null}
              canManage={can(user.roles, "room.manage")}
              emptyAction={createBtn}
            />
          </div>
        ) : rooms.length === 0 ? (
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
        ) : view === "table" ? (
          <DataTable<RoomListItem>
            caption="Danh sách phòng"
            rows={rooms}
            rowKey={(r) => r.id}
            columns={[
              { key: "code", header: "Phòng", primary: true, mobile: "title", nowrap: true, cell: (r) => <Link href={`/dashboard/rooms/${r.id}`} className="font-bold text-secondary hover:underline">{r.code}</Link> },
              { key: "status", header: "Trạng thái", mobile: "badge", cell: (r) => <RoomStatusBadge status={r.status} /> },
              { key: "tenant", header: "Khách thuê", mobile: "subtitle", cell: (r) => r.currentTenantName ?? "—" },
              { key: "building", header: "Tòa · Tầng", mobile: "subtitle", cell: (r) => `${r.buildingName} · ${r.floorName ?? "Chưa xếp tầng"}` },
              { key: "rent", header: "Giá thuê", align: "right", nowrap: true, mobile: "value", cell: (r) => formatVND(r.base_rent_amount) },
              { key: "debt", header: "Còn nợ", align: "right", nowrap: true, cell: (r) => (r.outstandingAmount > 0 ? <span className="font-semibold text-danger-strong">{formatVND(r.outstandingAmount)}</span> : "—") },
            ]}
          />
        ) : (
          <ul className="grid gap-3 p-4 sm:grid-cols-2 xl:grid-cols-3">
            {rooms.map((r) => (
              <li key={r.id}>
                <SharedElement name={`room-${r.id}`}>
                  <Link href={`/dashboard/rooms/${r.id}`} className="motion-press motion-lift flex h-full items-start gap-3 rounded-2xl border border-border bg-surface p-4 shadow-card">
                    <RoomChip code={r.code} tone={ROOM_KIND[roomKindOf(r)].chip} />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-start justify-between gap-2">
                        <span className="truncate font-semibold">{r.currentTenantName ?? "Chưa có khách"}</span>
                        <RoomStatusBadge status={r.status} />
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
      )}
    </>
  );
}
