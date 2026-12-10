import { Droplets, Gauge, Zap } from "lucide-react";
import { formatPeriod, UTILITY_LABEL } from "@smarthost/shared";
import { Card } from "@/components/ui/card";
import { Stagger } from "@/components/motion/stagger";
import { IconTile } from "@/components/ui/icon-tile";
import { EmptyState } from "@/components/ui/states";
import { PortalTitle } from "@/components/portal/portal-ui";
import { tenantContext } from "@/lib/page";

export const metadata = { title: "Điện nước" };

export default async function PortalUtilitiesPage() {
  const { user, ds } = await tenantContext();
  const readings = await ds.listTenantUtilityReadings(user.id);
  return (
    <>
      <PortalTitle title="Điện nước" icon={Gauge} tone="amber" />
      <Card>
        {readings.length === 0 ? (
          <EmptyState icon={Gauge} title="Chưa có chỉ số" />
        ) : (
          <Stagger as="ul" className="divide-y divide-border">
            {readings.map((r) => {
              const elec = r.utility_type === "electricity";
              const used = r.meter_reset ? r.current_value : r.current_value - r.previous_value;
              return (
                <li key={r.id} className="flex items-center gap-3 px-4 py-4 sm:px-5">
                  <IconTile icon={elec ? Zap : Droplets} tone={elec ? "amber" : "blue"} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[17px] font-semibold">
                      {UTILITY_LABEL[r.utility_type].label} · {formatPeriod(r.period)}
                    </span>
                    <span className="block text-[15px] tabular-nums text-muted-foreground-subtle">
                      {r.previous_value.toLocaleString("vi-VN")} → {r.current_value.toLocaleString("vi-VN")}
                    </span>
                  </span>
                  <span className="shrink-0 whitespace-nowrap text-[17px] tabular-nums">
                    <span className="text-[22px] font-semibold">{used.toLocaleString("vi-VN")}</span> {UTILITY_LABEL[r.utility_type].unit}
                  </span>
                </li>
              );
            })}
          </Stagger>
        )}
      </Card>
    </>
  );
}
