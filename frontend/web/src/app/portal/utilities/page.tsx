import { Droplets, Gauge, ScanLine, Zap } from "lucide-react";
import { formatPeriod, formatPeriodShort, UTILITY_LABEL } from "@smarthost/shared";
import type { UtilityType } from "@smarthost/types";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Stagger } from "@/components/motion/stagger";
import { IconTile } from "@/components/ui/icon-tile";
import { EmptyState } from "@/components/ui/states";
import { Segmented } from "@/components/ui/segmented";
import { PortalTitle } from "@/components/portal/portal-ui";
import { sp, tenantContext, type SearchParams } from "@/lib/page";
import { cn } from "@/lib/utils";

export const metadata = { title: "Điện nước" };

const LOOK = {
  electricity: { icon: Zap, tone: "coral" as const, bar: "bg-coral", barMuted: "bg-coral/35", soft: "bg-coral-soft text-coral-strong" },
  water: { icon: Droplets, tone: "sky" as const, bar: "bg-info", barMuted: "bg-info/35", soft: "bg-info-soft text-info-strong" },
};

export default async function PortalUtilitiesPage({ searchParams }: { searchParams: SearchParams }) {
  const type: UtilityType = sp(await searchParams, "type") === "water" ? "water" : "electricity";
  const { user, ds } = await tenantContext();
  const all = await ds.listTenantUtilityReadings(user.id);
  const readings = all.filter((r) => r.utility_type === type);
  const usage = readings.map((r) => ({ ...r, used: r.meter_reset ? r.current_value : r.current_value - r.previous_value }));
  const recent = [...usage].sort((a, b) => a.period.localeCompare(b.period)).slice(-6);
  const max = Math.max(1, ...recent.map((r) => r.used));
  const latest = recent.at(-1);
  const prev = recent.at(-2);
  const delta = latest && prev && prev.used > 0 ? Math.round(((latest.used - prev.used) / prev.used) * 100) : null;
  const look = LOOK[type];
  const unit = UTILITY_LABEL[type].unit;

  return (
    <>
      <PortalTitle
        title="Điện nước"
        icon={Gauge}
        tone="coral"
        actions={
          <Segmented
            label="Loại chỉ số"
            value={type}
            items={[
              { value: "electricity", label: "Điện", href: "/portal/utilities", tone: "coral" },
              { value: "water", label: "Nước", href: "/portal/utilities?type=water", tone: "info" },
            ]}
          />
        }
      />
      {readings.length === 0 ? (
        <Card>
          <EmptyState icon={look.icon} title={`Chưa có chỉ số ${UTILITY_LABEL[type].label.toLocaleLowerCase("vi-VN")}`} description="Chủ nhà ghi chỉ số mỗi tháng, bạn sẽ thấy ở đây." />
        </Card>
      ) : (
        <div className="space-y-5">
          <Card>
            <CardHeader>
              <CardTitle>
                <IconTile icon={look.icon} tone={look.tone} size="sm" /> {UTILITY_LABEL[type].label} {recent.length} kỳ gần nhất
              </CardTitle>
              {delta !== null ? (
                <span className={cn("rounded-full px-3 py-1 text-[13px] font-bold", delta > 0 ? "bg-warning-soft text-warning-strong" : "bg-success-soft text-success-strong")}>
                  {delta > 0 ? "▲" : delta < 0 ? "▼" : "="} {Math.abs(delta)}% so với kỳ trước
                </span>
              ) : null}
            </CardHeader>
            <CardContent>
              <ul className="flex h-48 items-end gap-2 sm:gap-4" aria-label={`Lượng ${UTILITY_LABEL[type].label.toLocaleLowerCase("vi-VN")} theo kỳ`}>
                {recent.map((r, i) => {
                  const last = i === recent.length - 1;
                  return (
                    <li key={r.id} className="flex h-full flex-1 flex-col items-center justify-end gap-1.5">
                      <span className={cn("text-[13px] font-bold tabular-nums", last ? "text-foreground" : "text-muted-foreground-subtle")}>{r.used.toLocaleString("vi-VN")}</span>
                      <span
                        aria-hidden
                        className={cn("w-full max-w-14 origin-bottom animate-fade-up rounded-t-xl", last ? look.bar : look.barMuted)}
                        style={{ height: `${Math.max(6, (r.used / max) * 130)}px`, animationDelay: `${i * 60}ms` }}
                      />
                      <span className="text-[13px] text-muted-foreground">{formatPeriodShort(r.period)}</span>
                    </li>
                  );
                })}
              </ul>
              <p className="sr-only">Đơn vị: {unit}</p>
            </CardContent>
          </Card>

          <Card>
            <Stagger as="ul" className="divide-y divide-border">
              {usage.map((r) => (
                <li key={r.id} className="flex items-center gap-3 px-4 py-4 sm:px-5">
                  <IconTile icon={look.icon} tone={look.tone} />
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2 text-[17px] font-semibold">
                      {formatPeriod(r.period)}
                      {r.source === "ocr" ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-brand-soft px-2 py-0.5 text-[12px] font-semibold text-brand-strong">
                          <ScanLine className="size-3.5" aria-hidden /> Đọc từ ảnh
                        </span>
                      ) : null}
                    </span>
                    <span className="block text-[15px] tabular-nums text-muted-foreground-subtle">
                      {r.previous_value.toLocaleString("vi-VN")} → {r.current_value.toLocaleString("vi-VN")}
                      {r.meter_reset ? " · đồng hồ mới" : ""}
                    </span>
                  </span>
                  <span className={cn("shrink-0 whitespace-nowrap rounded-xl px-3 py-1.5 tabular-nums", look.soft)}>
                    <span className="text-[20px] font-extrabold">{r.used.toLocaleString("vi-VN")}</span> <span className="text-[14px]">{unit}</span>
                  </span>
                </li>
              ))}
            </Stagger>
          </Card>
        </div>
      )}
    </>
  );
}
