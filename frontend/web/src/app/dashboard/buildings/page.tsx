import Link from "next/link";
import { Box, Building2, ChevronRight, MapPin } from "lucide-react";
import { can } from "@smarthost/shared";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { IconTile } from "@/components/ui/icon-tile";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState } from "@/components/ui/states";
import { CreateBuildingDialog, EditBuildingDialog } from "@/components/forms/property-forms";
import { FilterChips } from "@/components/owner/filter-chips";
import { Stagger } from "@/components/motion/stagger";
import { ownerContext, sp, type SearchParams } from "@/lib/page";
import { cn, formatPercent } from "@/lib/utils";

export const metadata = { title: "Tòa nhà" };

export default async function BuildingsPage({ searchParams }: { searchParams: SearchParams }) {
  const { user, ds, ownerId } = await ownerContext("room.view");
  const params = await searchParams;
  const propertyId = sp(params, "property");
  const [buildings, properties, rooms] = await Promise.all([
    ds.listBuildings(ownerId, propertyId ? { propertyId } : undefined),
    ds.listProperties(ownerId),
    ds.listRooms(ownerId, propertyId ? { propertyId } : undefined),
  ]);
  const canManage = can(user.roles, "property.manage");
  const createBtn = canManage && properties.length ? <CreateBuildingDialog properties={properties.map((p) => ({ id: p.id, name: p.name }))} /> : null;
  // floor id → room statuses, to draw each floor as a strip of rooms
  const byFloor = new Map<string, string[]>();
  for (const r of rooms) {
    if (!r.floor_id) continue;
    byFloor.set(r.floor_id, [...(byFloor.get(r.floor_id) ?? []), r.status]);
  }
  return (
    <>
      <PageHeader title="Tòa nhà" eyebrow={buildings.length ? `${buildings.length} tòa · ${rooms.length} phòng` : undefined} actions={createBtn} />
      {properties.length > 1 ? (
        <FilterChips
          label="Lọc theo khu trọ"
          className="mb-4"
          items={[
            { href: "/dashboard/buildings", label: "Tất cả khu trọ", active: !propertyId },
            ...properties.map((p) => ({ href: `/dashboard/buildings?property=${p.id}`, label: p.name, active: propertyId === p.id })),
          ]}
        />
      ) : null}
      {buildings.length === 0 ? (
        <Card>
          <EmptyState
            icon={Building2}
            title="Chưa có tòa nhà"
            description={properties.length ? "Thêm tòa nhà, hệ thống sẽ tự tạo các tầng." : "Tạo khu trọ trước khi thêm tòa nhà."}
            action={createBtn}
          />
        </Card>
      ) : (
        <Stagger as="ul" className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {buildings.map((b) => {
            const rate = b.roomCount ? b.occupiedCount / b.roomCount : 0;
            const floors = [...b.floors].reverse(); // top floor first, like the real building
            return (
              <li key={b.id}>
                <Card interactive className="flex h-full flex-col p-5">
                  <div className="flex items-start gap-3">
                    <IconTile icon={Building2} tone="sky" />
                    <div className="min-w-0 flex-1">
                      <h2 className="font-display text-[19px] font-bold text-primary">{b.name}</h2>
                      <p className="flex items-center gap-1 text-[14px] text-muted-foreground-subtle">
                        <MapPin className="size-3.5" aria-hidden /> {b.propertyName} · {b.floors_count} tầng
                      </p>
                    </div>
                    <span className="text-right leading-tight">
                      <span className="block font-display text-[22px] font-extrabold tabular-nums text-brand-strong">{formatPercent(rate)}</span>
                      <span className="text-[12px] text-muted-foreground">lấp đầy</span>
                    </span>
                  </div>

                  {/* Building elevation: one row per floor, one block per room (teal = có người ở) */}
                  <div className="mt-4 rounded-2xl bg-surface-muted/70 p-3" role="img" aria-label={`${b.name}: ${b.occupiedCount} trên ${b.roomCount} phòng có người ở`}>
                    <div className="mx-auto mb-1 h-2 w-3/4 rounded-t-full bg-border-strong" aria-hidden />
                    <ul className="space-y-1.5">
                      {floors.map((f) => {
                        const st = byFloor.get(f.id) ?? [];
                        return (
                          <li key={f.id} className="flex items-center gap-2">
                            <span className="w-14 shrink-0 text-[12px] font-medium text-muted-foreground-subtle">{f.name}</span>
                            <span className="flex flex-1 gap-1">
                              {st.length ? (
                                st.map((s, i) => (
                                  <span
                                    key={i}
                                    className={cn(
                                      "h-4 flex-1 rounded-[4px]",
                                      s === "occupied" ? "bg-brand" : s === "reserved" ? "bg-warning" : s === "maintenance" ? "bg-coral" : "border border-dashed border-border-strong bg-surface",
                                    )}
                                  />
                                ))
                              ) : (
                                <span className="h-4 flex-1 rounded-[4px] bg-border/60" />
                              )}
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                  <ul className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[12px] text-muted-foreground-subtle" aria-hidden>
                    <li className="inline-flex items-center gap-1"><span className="size-2.5 rounded-sm bg-brand" />Có người</li>
                    <li className="inline-flex items-center gap-1"><span className="size-2.5 rounded-sm bg-warning" />Đã cọc</li>
                    <li className="inline-flex items-center gap-1"><span className="size-2.5 rounded-sm bg-coral" />Sửa chữa</li>
                    <li className="inline-flex items-center gap-1"><span className="size-2.5 rounded-sm border border-dashed border-border-strong" />Trống</li>
                  </ul>

                  <div className="mt-auto flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-t border-border pt-3">
                    <span className="flex flex-1 items-center justify-between gap-2 whitespace-nowrap text-[15px] font-semibold text-secondary">
                      {b.occupiedCount}/{b.roomCount} phòng đang thuê
                      {canManage ? <EditBuildingDialog building={{ buildingId: b.id, name: b.name, code: b.code, floorsCount: b.floors_count }} /> : null}
                    </span>
                    <span className="flex items-center gap-1">
                      <Button asChild variant="soft" className="px-3">
                        <Link href={`/dashboard/rooms?view=3d&building=${b.id}`} aria-label={`Xem 3D ${b.name}`}>
                          <Box aria-hidden /> Xem 3D
                        </Link>
                      </Button>
                      <Link
                        href={`/dashboard/rooms?building=${b.id}`}
                        aria-label={`Xem phòng ${b.name}`}
                        className="inline-flex min-h-11 items-center rounded-xl px-2 text-[15px] font-semibold text-secondary hover:text-secondary-hover"
                      >
                        Xem phòng <ChevronRight className="size-4" aria-hidden />
                      </Link>
                    </span>
                  </div>
                </Card>
              </li>
            );
          })}
        </Stagger>
      )}
    </>
  );
}
