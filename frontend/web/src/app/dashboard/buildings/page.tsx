import Link from "next/link";
import { Building2 } from "lucide-react";
import { can } from "@smarthost/shared";
import { Card } from "@/components/ui/card";
import { IconTile } from "@/components/ui/icon-tile";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState } from "@/components/ui/states";
import { CreateBuildingDialog } from "@/components/forms/property-forms";
import { FilterChips } from "@/components/owner/filter-chips";
import { ProgressFill } from "@/components/motion/progress-fill";
import { Stagger } from "@/components/motion/stagger";
import { ownerContext, sp, type SearchParams } from "@/lib/page";
import { formatPercent } from "@/lib/utils";

export const metadata = { title: "Tòa nhà" };

export default async function BuildingsPage({ searchParams }: { searchParams: SearchParams }) {
  const { user, ds, ownerId } = await ownerContext("room.view");
  const params = await searchParams;
  const propertyId = sp(params, "property");
  const [buildings, properties] = await Promise.all([ds.listBuildings(ownerId, propertyId ? { propertyId } : undefined), ds.listProperties(ownerId)]);
  const canManage = can(user.roles, "property.manage");
  const createBtn = canManage && properties.length ? <CreateBuildingDialog properties={properties.map((p) => ({ id: p.id, name: p.name }))} /> : null;
  return (
    <>
      <PageHeader title="Tòa nhà" actions={createBtn} />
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
          <EmptyState icon={Building2} title="Chưa có tòa nhà" action={createBtn} />
        </Card>
      ) : (
        <Stagger as="ul" className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {buildings.map((b) => {
            const rate = b.roomCount ? b.occupiedCount / b.roomCount : 0;
            return (
              <li key={b.id}>
                <Card className="h-full p-5">
                  <div className="flex items-start gap-3">
                    <IconTile icon={Building2} tone="blue" />
                    <div className="min-w-0 flex-1">
                      <h2 className="text-[19px] font-semibold">{b.name}</h2>
                      <p className="text-[15px] text-muted-foreground-subtle">
                        {b.propertyName} · {b.floors_count} tầng
                      </p>
                    </div>
                  </div>
                  <p className="mt-4 flex items-baseline justify-between text-[15px]">
                    <span className="text-muted-foreground-subtle">Đang thuê</span>
                    <span>
                      <span className="text-[19px] font-semibold tabular-nums">{b.occupiedCount}</span>
                      <span className="tabular-nums text-muted-foreground-subtle">/{b.roomCount} phòng · {formatPercent(rate)}</span>
                    </span>
                  </p>
                  <ProgressFill percent={rate * 100} label={`Tỷ lệ lấp đầy ${b.name}`} tone="success" className="mt-2" />
                  <div className="mt-4 flex flex-wrap gap-2">
                    {b.floors.map((f) => (
                      <Link key={f.id} href={`/dashboard/rooms?building=${b.id}`} className="inline-flex min-h-10 items-center rounded-full border border-border-strong px-3 text-[14px] font-medium hover:bg-surface-muted">
                        {f.name}
                      </Link>
                    ))}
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
