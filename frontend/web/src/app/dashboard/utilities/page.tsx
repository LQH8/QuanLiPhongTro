import { CircleCheck, Droplets, Gauge, Layers, Zap } from "lucide-react";
import type { UtilityReadingListItem } from "@smarthost/types";
import { addMonthsToPeriod, can, formatPeriod, periodOf, UTILITY_LABEL } from "@smarthost/shared";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState } from "@/components/ui/states";
import { Badge } from "@/components/ui/badge";
import { GenerateInvoicesDialog, MeterIcon, QuickReadingForm, RecordReadingDialog } from "@/components/forms/billing-forms";
import { Segmented } from "@/components/ui/segmented";
import { MeterScanDialog } from "@/components/owner/meter-scan-dialog";
import { isDemoMode } from "@/lib/env";
import { FilterBar } from "@/components/shared/filter-bar";
import { RoomChip } from "@/components/owner/room-chip";
import { LogoMark } from "@/components/brand/logo-mark";
import { ProgressFill } from "@/components/motion/progress-fill";
import { MeterList, MeterRow } from "./meter-rows";
import { ownerContext, sp, type SearchParams } from "@/lib/page";
import { cn } from "@/lib/utils";

export const metadata = { title: "Điện nước" };

type UType = "electricity" | "water";

export default async function UtilitiesPage({ searchParams }: { searchParams: SearchParams }) {
  const { user, ds, ownerId } = await ownerContext("utility.record");
  const params = await searchParams;
  const current = periodOf();
  const periodParam = sp(params, "period");
  const period = periodParam && /^\d{4}-\d{2}-01$/.test(periodParam) ? periodParam : current;
  const typeParam = sp(params, "type");
  const utilityType = typeParam === "electricity" || typeParam === "water" ? typeParam : undefined;
  const canInvoice = can(user.roles, "invoice.manage");

  const [readings, prevReadings, rooms, properties] = await Promise.all([
    ds.listUtilityReadings(ownerId, { period, utilityType }),
    ds.listUtilityReadings(ownerId, { period: addMonthsToPeriod(period, -1) }),
    ds.listRooms(ownerId, { status: "occupied" }),
    canInvoice ? ds.listProperties(ownerId) : Promise.resolve([]),
  ]);
  const prevOf = (roomId: string, t: UType) => prevReadings.find((r) => r.room_id === roomId && r.utility_type === t);
  const last = (roomId: string, t: UType) => prevOf(roomId, t)?.current_value;
  const saved = (roomId: string, t: UType) => readings.find((r) => r.room_id === roomId && r.utility_type === t);
  const periods = Array.from({ length: 6 }, (_, i) => addMonthsToPeriod(current, -i));
  const types: UType[] = utilityType ? [utilityType] : ["electricity", "water"];

  // Occupied rooms first, then any room that already has a reading this period but is no longer occupied.
  const rows = [
    ...[...rooms].sort((a, b) => a.code.localeCompare(b.code, "vi", { numeric: true })).map((r) => ({ id: r.id, code: r.code, building: r.buildingName, tenant: r.currentTenantName })),
    ...[...new Map(readings.filter((r) => !rooms.some((x) => x.id === r.room_id)).map((r) => [r.room_id, r])).values()].map((r) => ({ id: r.room_id, code: r.roomCode, building: r.buildingName, tenant: null })),
  ];
  const missing = Math.max(rooms.length * types.length - readings.filter((r) => rooms.some((x) => x.id === r.room_id)).length, 0);
  // Rooms (occupied) whose every shown meter is recorded for this period — drives "Đã ghi x/y phòng".
  const doneRooms = rooms.filter((r) => types.every((t) => saved(r.id, t))).length;

  const recordBtn = (
    <RecordReadingDialog
      period={period}
      rooms={rooms.map((r) => ({ id: r.id, label: `${r.code} · ${r.buildingName}`, lastElectricity: last(r.id, "electricity"), lastWater: last(r.id, "water") }))}
    />
  );
  const scanBtn = (
    <MeterScanDialog
      period={period}
      demo={isDemoMode()}
      rooms={rooms.map((r) => ({
        id: r.id,
        label: `${r.code} · ${r.buildingName}`,
        lastElectricity: last(r.id, "electricity"),
        lastWater: last(r.id, "water"),
        usageElectricity: prevOf(r.id, "electricity")?.consumption,
        usageWater: prevOf(r.id, "water")?.consumption,
      }))}
    />
  );
  const doneOf = (t: UType) => rooms.filter((r) => saved(r.id, t)).length;
  const genBtn = canInvoice ? <GenerateInvoicesDialog period={period} properties={properties.map((p) => ({ id: p.id, name: p.name }))} /> : null;
  const href = (t?: UType) => `/dashboard/utilities?period=${period}${t ? `&type=${t}` : ""}`;

  return (
    <>
      <PageHeader title="Điện nước" eyebrow={formatPeriod(period)} actions={rooms.length ? (
          <>
            {scanBtn}
            {recordBtn}
          </>
        ) : null} />

      {rows.length ? (
        <Card className={cn("surface-tint mb-4 grid gap-4 p-4 sm:p-5 lg:grid-cols-[1.2fr_1fr_1fr_auto] lg:items-center", missing === 0 && "ring-1 ring-inset ring-success/30")}>
          <div className="flex items-center gap-3" role="status">
            {missing > 0 ? (
              <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-coral-soft text-coral-strong">
                <Gauge className="size-6" aria-hidden />
              </span>
            ) : (
              // Every meter recorded: the Homi window turns green and a check draws in (static under reduced motion).
              <span className="inline-flex size-12 shrink-0 items-center justify-center rounded-2xl bg-surface text-primary shadow-card">
                <LogoMark variant="success" className="size-8" />
              </span>
            )}
            <div>
              <p className={cn("font-display text-[19px] font-bold", missing > 0 ? "text-coral-strong" : "text-success-strong")}>
                {missing > 0 ? `Còn ${missing} chỉ số chưa ghi` : "Đã ghi đủ chỉ số"}
              </p>
              <p className="text-[13px] font-medium tabular-nums text-muted-foreground-subtle">Đã ghi đủ {doneRooms}/{rooms.length} phòng</p>
            </div>
          </div>
          {(["electricity", "water"] as const).map((t) => (
            <div key={t} className="min-w-0">
              <div className="mb-1.5 flex items-center justify-between gap-2 text-sm">
                <span className="inline-flex items-center gap-1.5 font-semibold">
                  <MeterIcon type={t} /> {t === "electricity" ? "Điện" : "Nước"}
                </span>
                <span className="tabular-nums text-muted-foreground-subtle">
                  {doneOf(t)}/{rooms.length}
                </span>
              </div>
              <ProgressFill
                percent={rooms.length ? (doneOf(t) / rooms.length) * 100 : 0}
                label={`Tiến độ ghi ${t === "electricity" ? "điện" : "nước"}`}
                barClassName={t === "electricity" ? "bg-coral" : "bg-info"}
                className="h-2.5 bg-surface"
              />
            </div>
          ))}
          {genBtn ? <div className="lg:justify-self-end">{genBtn}</div> : null}
        </Card>
      ) : null}

      <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <Segmented
          label="Loại chỉ số"
          value={utilityType ?? "all"}
          className="self-start"
          items={[
            { value: "all", href: href(), label: "Điện và nước", icon: <Layers className="size-4" aria-hidden />, tone: "brand" },
            { value: "electricity", href: href("electricity"), label: "Điện", icon: <Zap className="size-4" aria-hidden />, tone: "coral" },
            { value: "water", href: href("water"), label: "Nước", icon: <Droplets className="size-4" aria-hidden />, tone: "info" },
          ]}
        />
        <div className="[&>form]:border-0 [&>form]:p-0">
          <FilterBar
            action="/dashboard/utilities"
            selects={[{ name: "period", label: "Kỳ", required: true, defaultValue: period, options: periods.map((p) => ({ value: p, label: formatPeriod(p) })) }]}
            extra={utilityType ? <input type="hidden" name="type" value={utilityType} /> : null}
          />
        </div>
      </div>

      {rows.length === 0 ? (
        <Card>
          <EmptyState icon={Gauge} title="Chưa có phòng đang thuê" />
        </Card>
      ) : (
        <MeterList className="grid gap-3 2xl:grid-cols-2">
          {rows.map((room) => (
            <MeterRow key={room.id} id={room.id}>
              <Card className="flex flex-col gap-4 p-4 transition-shadow focus-within:shadow-lift sm:flex-row">
                <div className="flex items-center gap-3 sm:w-44 sm:flex-col sm:items-start sm:gap-1.5">
                  <RoomChip code={room.code} tone={types.every((t) => saved(room.id, t)) ? "green" : "teal"} />
                  <span className="min-w-0">
                    <span className="block truncate font-semibold">{room.tenant ?? "Không có khách"}</span>
                    <span className="block text-[13px] text-muted-foreground-subtle">{room.building}</span>
                  </span>
                </div>
                <div className={cn("grid flex-1 gap-3 sm:gap-4", types.length > 1 && "grid-cols-2")}>
                  {types.map((t) => {
                    const r = saved(room.id, t);
                    return r ? (
                      <SavedReading key={t} reading={r} />
                    ) : (
                      <QuickReadingForm
                        key={t}
                        roomId={room.id}
                        roomCode={room.code}
                        utilityType={t}
                        period={period}
                        previousValue={last(room.id, t) ?? 0}
                        previousUsage={prevOf(room.id, t)?.consumption}
                      />
                    );
                  })}
                </div>
              </Card>
            </MeterRow>
          ))}
        </MeterList>
      )}

    </>
  );
}

function SavedReading({ reading: r }: { reading: UtilityReadingListItem }) {
  const meta = UTILITY_LABEL[r.utility_type];
  return (
    <div className="min-w-0">
      <div className="flex items-baseline justify-between gap-2 text-[13px]">
        <span className="inline-flex items-center gap-1.5 font-semibold text-foreground">
          <MeterIcon type={r.utility_type} />
          {meta.label}
        </span>
        <span className="text-muted-foreground-subtle">
          Cũ <span className="font-semibold tabular-nums text-foreground">{r.previous_value.toLocaleString("vi-VN")}</span>
        </span>
      </div>
      <div className={cn("mt-1.5 flex min-h-12 items-center rounded-xl px-3", r.utility_type === "water" ? "bg-info-soft/60" : "bg-coral-soft/60")}>
        <span className="text-[20px] font-semibold tabular-nums">{r.current_value.toLocaleString("vi-VN")}</span>
      </div>
      <p className="mt-1 flex min-h-5 flex-wrap items-center gap-x-2 text-[13px] text-muted-foreground-subtle">
        <span>
          Dùng <strong className="tabular-nums text-foreground">{r.consumption.toLocaleString("vi-VN")}</strong> {meta.unit}
          {r.source === "ocr" ? ` · OCR${r.ocr_confidence ? ` ${Math.round(r.ocr_confidence * 100)}%` : ""}` : ""}
        </span>
        {r.confirmed_at ? (
          <span className="inline-flex items-center gap-1 font-medium text-success-strong">
            <CircleCheck className="size-3.5" aria-hidden /> Đã xác nhận
          </span>
        ) : (
          <Badge tone="warning">Chờ xác nhận</Badge>
        )}
      </p>
    </div>
  );
}
