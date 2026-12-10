import Link from "next/link";
import { Building2, DoorOpen, MapPin } from "lucide-react";
import { Card } from "@/components/ui/card";
import { IconTile } from "@/components/ui/icon-tile";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState } from "@/components/ui/states";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { CreatePropertyDialog } from "@/components/forms/property-forms";
import { ProgressFill } from "@/components/motion/progress-fill";
import { Stagger } from "@/components/motion/stagger";
import { ownerContext } from "@/lib/page";
import { formatPercent } from "@/lib/utils";

export const metadata = { title: "Khu nhà trọ" };

export default async function PropertiesPage() {
  const { ds, ownerId } = await ownerContext("property.manage");
  const properties = await ds.listProperties(ownerId);
  return (
    <>
      <PageHeader title="Khu nhà trọ" actions={<CreatePropertyDialog />} />
      {properties.length === 0 ? (
        <Card>
          <EmptyState icon={MapPin} title="Chưa có khu trọ nào" action={<CreatePropertyDialog />} />
        </Card>
      ) : (
        <Stagger className="grid gap-4 md:grid-cols-2">
          {properties.map((p) => {
            const rate = p.roomCount ? p.occupiedCount / p.roomCount : 0;
            return (
              <Card key={p.id} className="p-5">
                <section aria-labelledby={`p-${p.id}`}>
                  <div className="flex items-start gap-3">
                    <IconTile icon={MapPin} tone="blue" />
                    <div className="min-w-0 flex-1">
                      <h2 id={`p-${p.id}`} className="text-[19px] font-semibold">{p.name}</h2>
                      <p className="text-[15px] text-muted-foreground-subtle">{[p.address, p.ward, p.district, p.province].filter(Boolean).join(", ")}</p>
                    </div>
                    <Badge tone={p.status === "active" ? "success" : "neutral"}>{p.status === "active" ? "Đang hoạt động" : "Đã lưu trữ"}</Badge>
                  </div>
                  <dl className="mt-4 grid grid-cols-3 gap-2">
                    {[
                      { k: "Tòa nhà", v: String(p.buildingCount) },
                      { k: "Phòng", v: String(p.roomCount) },
                      { k: "Lấp đầy", v: formatPercent(rate) },
                    ].map((x) => (
                      <div key={x.k} className="rounded-xl bg-surface-muted px-3 py-2.5">
                        <dt className="text-[13px] text-muted-foreground-subtle">{x.k}</dt>
                        <dd className="text-[22px] font-semibold tabular-nums">{x.v}</dd>
                      </div>
                    ))}
                  </dl>
                  <ProgressFill percent={rate * 100} label={`Tỷ lệ lấp đầy ${p.name}`} tone="success" className="mt-3" />
                  <div className="mt-4 flex flex-wrap gap-2">
                    <Link className={buttonVariants({ variant: "secondary" })} href={`/dashboard/buildings?property=${p.id}`}>
                      <Building2 /> Tòa nhà
                    </Link>
                    <Link className={buttonVariants({ variant: "secondary" })} href={`/dashboard/rooms?property=${p.id}`}>
                      <DoorOpen /> Phòng
                    </Link>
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
