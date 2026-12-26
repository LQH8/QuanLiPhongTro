import Link from "next/link";
import { Building2, ChevronRight, DoorOpen, Layers, MapPin } from "lucide-react";
import { fireSafetyProgress, PROPERTY_STATUS, todayVN } from "@smarthost/shared";
import { Card } from "@/components/ui/card";
import { IconTile } from "@/components/ui/icon-tile";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState } from "@/components/ui/states";
import { StatusBadge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { ArchivePropertyButton, CreatePropertyDialog, EditPropertyDialog, RestorePropertyButton } from "@/components/forms/property-forms";
import { FireSafetyDialog } from "@/components/owner/fire-safety-dialog";
import { ProgressFill } from "@/components/motion/progress-fill";
import { Stagger } from "@/components/motion/stagger";
import { ownerContext } from "@/lib/page";
import { cn, formatPercent } from "@/lib/utils";

export const metadata = { title: "Khu nhà trọ" };

/** Occupancy colour: words always come with it (the % is printed next to the bar). */
function rateTone(rate: number) {
  return rate >= 0.9 ? "success" : rate >= 0.7 ? "brand" : rate >= 0.5 ? "warning" : "danger";
}

export default async function PropertiesPage() {
  const { ds, ownerId } = await ownerContext("property.manage");
  const [properties, buildings, rooms] = await Promise.all([ds.listProperties(ownerId), ds.listBuildings(ownerId), ds.listRooms(ownerId)]);
  // floor → room counts, for the tree's leaves
  const floorRooms = new Map<string, { total: number; occupied: number }>();
  for (const r of rooms) {
    const key = r.floor_id ?? `${r.building_id}:none`;
    const v = floorRooms.get(key) ?? { total: 0, occupied: 0 };
    v.total += 1;
    if (r.status === "occupied") v.occupied += 1;
    floorRooms.set(key, v);
  }
  const today = todayVN();
  const totalRooms = properties.reduce((s, p) => s + p.roomCount, 0);
  return (
    <>
      <PageHeader
        title="Khu nhà trọ"
        eyebrow={properties.length ? `${properties.length} khu · ${buildings.length} tòa · ${totalRooms} phòng` : undefined}
        actions={<CreatePropertyDialog />}
      />
      {properties.length === 0 ? (
        <Card>
          <EmptyState
            icon={MapPin}
            title="Chưa có khu trọ nào"
            description="Bắt đầu bằng khu trọ đầu tiên, sau đó thêm tòa nhà, tầng và phòng."
            action={<CreatePropertyDialog />}
          />
        </Card>
      ) : (
        <Stagger className="space-y-4">
          {properties.map((p) => {
            const rate = p.roomCount ? p.occupiedCount / p.roomCount : 0;
            const own = buildings.filter((b) => b.property_id === p.id);
            return (
              <Card key={p.id} className={cn("overflow-hidden", p.status !== "active" && "opacity-75")}>
                <section aria-labelledby={`p-${p.id}`}>
                  {/* Level 1 — property */}
                  <div className="flex flex-wrap items-start gap-4 p-5">
                    <IconTile icon={MapPin} tone="teal" size="lg" />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 id={`p-${p.id}`} className="font-display text-[21px] font-bold text-primary">
                          {p.name}
                        </h2>
                        <StatusBadge status={p.status === "active" ? "active" : "archived"} map={PROPERTY_STATUS} />
                      </div>
                      <p className="mt-0.5 text-[15px] text-muted-foreground-subtle">{[p.address, p.ward, p.district, p.province].filter(Boolean).join(", ")}</p>
                      <div className="mt-3 flex max-w-md items-center gap-3">
                        <ProgressFill percent={rate * 100} label={`Tỷ lệ lấp đầy ${p.name}`} tone={rateTone(rate)} className="h-2.5 flex-1" />
                        <span className="whitespace-nowrap text-[13px] font-semibold tabular-nums">
                          {p.occupiedCount}/{p.roomCount} phòng · {formatPercent(rate)}
                        </span>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Link className={buttonVariants({ variant: "secondary" })} href={`/dashboard/rooms?property=${p.id}`}>
                        <DoorOpen /> Xem phòng
                      </Link>
                      {p.status === "active" ? (
                        <EditPropertyDialog
                          property={{ propertyId: p.id, name: p.name, address: p.address, ward: p.ward, district: p.district, province: p.province, description: p.description }}
                        />
                      ) : null}
                      {p.status === "active" ? (
                        <FireSafetyDialog
                          propertyId={p.id}
                          name={p.name}
                          checklist={p.fire_safety_checklist ?? {}}
                          progress={fireSafetyProgress(p.fire_safety_checklist, today)}
                          today={today}
                        />
                      ) : null}
                      {p.status === "active" ? <ArchivePropertyButton propertyId={p.id} name={p.name} /> : <RestorePropertyButton propertyId={p.id} name={p.name} />}
                    </div>
                  </div>

                  {/* Level 2 — buildings, Level 3 — floors */}
                  <div className="border-t border-border bg-surface-muted/50 px-5 py-4">
                    {own.length === 0 ? (
                      <p className="flex items-center gap-2 text-[15px] text-muted-foreground-subtle">
                        <Building2 className="size-4" aria-hidden /> Chưa có tòa nhà —{" "}
                        <Link href={`/dashboard/buildings?property=${p.id}`} className="font-semibold text-secondary hover:underline">
                          thêm tòa nhà
                        </Link>
                      </p>
                    ) : (
                      <ul className="relative space-y-3 pl-5 before:absolute before:bottom-4 before:left-[7px] before:top-1 before:w-0.5 before:rounded-full before:bg-border-strong before:content-['']" aria-label={`Tòa nhà của ${p.name}`}>
                        {own.map((b) => {
                          const bRate = b.roomCount ? b.occupiedCount / b.roomCount : 0;
                          return (
                            <li key={b.id} className="relative">
                              <span className="absolute -left-5 top-5 h-0.5 w-4 rounded-full bg-border-strong" aria-hidden />
                              <div className="rounded-2xl border border-border bg-surface p-3.5 shadow-card">
                                <div className="flex flex-wrap items-center gap-3">
                                  <IconTile icon={Building2} tone="sky" size="sm" />
                                  <Link href={`/dashboard/rooms?building=${b.id}`} className="group min-w-0 flex-1">
                                    <span className="flex items-center gap-1 text-[16px] font-semibold group-hover:text-secondary">
                                      {b.name} <ChevronRight className="size-4 opacity-60" aria-hidden />
                                    </span>
                                    <span className="text-[13px] text-muted-foreground-subtle">
                                      {b.floors_count} tầng · {b.roomCount} phòng · lấp đầy {formatPercent(bRate)}
                                    </span>
                                  </Link>
                                </div>
                                {b.floors.length ? (
                                  <ul className="mt-3 flex flex-wrap gap-1.5" aria-label={`Tầng của ${b.name}`}>
                                    {b.floors.map((f) => {
                                      const c = floorRooms.get(f.id) ?? { total: 0, occupied: 0 };
                                      return (
                                        <li key={f.id}>
                                          <Link
                                            href={`/dashboard/rooms?building=${b.id}`}
                                            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-surface-muted px-2.5 text-[13px] font-medium hover:bg-brand-soft hover:text-brand-strong"
                                          >
                                            <Layers className="size-3.5 text-muted-foreground-subtle" aria-hidden />
                                            {f.name}
                                            <span className="tabular-nums text-muted-foreground-subtle">
                                              {c.occupied}/{c.total}
                                            </span>
                                          </Link>
                                        </li>
                                      );
                                    })}
                                  </ul>
                                ) : null}
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>
                </section>
              </Card>
            );
          })}
        </Stagger>
      )}
    </>
  );
}
