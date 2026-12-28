import Link from "next/link";
import { CircleCheck, Clock, Droplets, Gauge, LayoutList, Layers, QrCode, Table2, TriangleAlert, Zap } from "lucide-react";
import type { UtilityReadingListItem } from "@smarthost/types";
import {
  addMonthsToPeriod,
  BASELINE_MONTHS,
  can,
  detectUsageAnomaly,
  formatNumber,
  formatPeriod,
  meterKey,
  periodAnomalies,
  periodOf,
  usageBaselines,
  UTILITY_LABEL,
} from "@smarthost/shared";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState } from "@/components/ui/states";
import { Badge } from "@/components/ui/badge";
import { GenerateInvoicesDialog, MeterIcon, QuickReadingForm, RecordReadingDialog } from "@/components/forms/billing-forms";
import { Segmented } from "@/components/ui/segmented";
import { ConfirmReadingsDialog } from "@/components/owner/confirm-readings-dialog";
import { MeterScanDialog } from "@/components/owner/meter-scan-dialog";
import { isDemoMode } from "@/lib/env";
import { FilterBar } from "@/components/shared/filter-bar";
import { RoomChip } from "@/components/owner/room-chip";
import { LogoMark } from "@/components/brand/logo-mark";
import { ProgressFill } from "@/components/motion/progress-fill";
import { MeterList, MeterRow } from "./meter-rows";
import { MeterTable, type MeterTableRow } from "./meter-table";
import { PendingToggle } from "./pending-toggle";
import { ownerContext, sp, type SearchParams } from "@/lib/page";
import { ocrAvailable } from "@/lib/ocr/engine";
import { buttonVariants } from "@/components/ui/button";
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
  const view = sp(params, "view") === "cards" ? "cards" : "table";
  const buildingId = sp(params, "building");
  const floor = sp(params, "floor");
  const onlyPending = sp(params, "pending") === "1";
  const onlyAnomaly = sp(params, "anomaly") === "1";
  // opened from a meter sticker QR: /dashboard/utilities?scan=<roomId>&meter=electricity|water
  const scanRoom = sp(params, "scan");
  const scanMeter = sp(params, "meter");
  const scanInitial =
    scanRoom && /^[0-9a-f-]{36}$/i.test(scanRoom) ? { roomId: scanRoom, type: scanMeter === "water" ? ("water" as const) : ("electricity" as const) } : null;

  const [periodReadings, prevReadings, baselines, allRooms, properties, history] = await Promise.all([
    // Always both meters: the electricity / water progress bars stay true when the list is filtered to one type.
    ds.listUtilityReadings(ownerId, { period }),
    ds.listUtilityReadings(ownerId, { period: addMonthsToPeriod(period, -1) }),
    // the old value = the latest earlier reading, even when the room had none last month (vacant) — never a silent 0
    ds.listLatestReadingsBefore(ownerId, period),
    ds.listRooms(ownerId),
    canInvoice ? ds.listProperties(ownerId) : Promise.resolve([]),
    // usage of the 6 periods before → each meter's usual level (anomaly reference)
    ds.listReadingsBetween(ownerId, addMonthsToPeriod(period, -BASELINE_MONTHS), addMonthsToPeriod(period, -1)),
  ]);
  const readings = utilityType ? periodReadings.filter((r) => r.utility_type === utilityType) : periodReadings;
  const rooms = allRooms.filter((r) => r.status === "occupied");
  const roomById = new Map(allRooms.map((r) => [r.id, r]));
  const prevOf = (roomId: string, t: UType) => prevReadings.find((r) => r.room_id === roomId && r.utility_type === t);
  const last = (roomId: string, t: UType) => baselines.find((r) => r.room_id === roomId && r.utility_type === t)?.current_value;
  const saved = (roomId: string, t: UType) => periodReadings.find((r) => r.room_id === roomId && r.utility_type === t);
  const periods = Array.from({ length: 6 }, (_, i) => addMonthsToPeriod(current, -i));
  const types: UType[] = utilityType ? [utilityType] : ["electricity", "water"];
  const usual = usageBaselines(history, period);
  const usualOf = (roomId: string, t: UType) => usual.get(meterKey(roomId, t));
  const anomalies = periodAnomalies({ readings: periodReadings, history, period, occupiedRoomIds: new Set(rooms.map((r) => r.id)) });
  const hasAnomaly = (id: string) => types.some((t) => anomalies.has(meterKey(id, t)));

  // Occupied rooms first, then any room that already has a reading this period but is no longer occupied.
  const rows = [
    ...[...rooms]
      .sort((a, b) => a.code.localeCompare(b.code, "vi", { numeric: true }))
      .map((r) => ({ id: r.id, code: r.code, building: r.buildingName, buildingId: r.building_id, floor: r.floorName, tenant: r.currentTenantName, occupied: true })),
    ...[...new Map(readings.filter((r) => !rooms.some((x) => x.id === r.room_id)).map((r) => [r.room_id, r])).values()].map((r) => {
      const room = roomById.get(r.room_id);
      return { id: r.room_id, code: r.roomCode, building: r.buildingName, buildingId: room?.building_id ?? "", floor: room?.floorName ?? null, tenant: null, occupied: false };
    }),
  ];
  const isPending = (id: string) => types.some((t) => !saved(id, t));
  // Building / floor / "chưa ghi" filters apply to both views; progress above always counts every occupied room.
  const inPlace = (r: (typeof rows)[number]) => (!buildingId || r.buildingId === buildingId) && (!floor || (r.floor ?? "Chưa xếp tầng") === floor);
  const shownRows = rows.filter((r) => inPlace(r) && (!onlyPending || isPending(r.id)) && (!onlyAnomaly || hasAnomaly(r.id)));
  const pendingCount = rows.filter((r) => inPlace(r) && isPending(r.id)).length;
  // counted in meters, like the dashboard's "N đồng hồ dùng bất thường" that links here
  const anomalyCount = rows.filter(inPlace).reduce((n, r) => n + types.filter((t) => anomalies.has(meterKey(r.id, t))).length, 0);
  const buildingOptions = [...new Map(rows.map((r) => [r.buildingId, roomById.get(r.id)])).entries()]
    .filter(([id]) => id)
    .map(([id, room]) => ({ value: id, label: room ? `${room.buildingName} · ${room.propertyName}` : id }));
  const floorOptions = [...new Set(rows.filter((r) => !buildingId || r.buildingId === buildingId).map((r) => r.floor ?? "Chưa xếp tầng"))]
    .sort((a, b) => a.localeCompare(b, "vi", { numeric: true }))
    .map((f) => ({ value: f, label: f }));
  const tableRows: MeterTableRow[] = rows.map((r) => ({
    id: r.id,
    code: r.code,
    tenant: r.tenant,
    place: `${r.building} · ${r.floor ?? "Chưa xếp tầng"}`,
    occupied: r.occupied,
    meters: Object.fromEntries(
      types.map((t) => {
        const s = saved(r.id, t);
        return [
          t,
          {
            previousValue: s ? s.previous_value : (last(r.id, t) ?? null),
            previousUsage: prevOf(r.id, t)?.consumption,
            baselineUsage: usualOf(r.id, t),
            saved: s ? { value: s.current_value, previousValue: s.previous_value, usage: s.consumption, confirmed: Boolean(s.confirmed_at), meterReset: s.meter_reset } : undefined,
          },
        ];
      }),
    ),
  }));
  const missing = Math.max(rooms.length * types.length - readings.filter((r) => rooms.some((x) => x.id === r.room_id)).length, 0);
  // Rooms (occupied) whose every shown meter is recorded for this period — drives "Đã ghi x/y phòng".
  const doneRooms = rooms.filter((r) => types.every((t) => saved(r.id, t))).length;

  // recorded by staff, not approved yet: generateInvoices leaves these rooms out
  const waiting = periodReadings
    .filter((r) => !r.confirmed_at)
    .sort((a, b) => a.roomCode.localeCompare(b.roomCode, "vi", { numeric: true }) || a.utility_type.localeCompare(b.utility_type))
    .map((r) => ({
      id: r.id,
      roomCode: r.roomCode,
      building: r.buildingName,
      type: r.utility_type,
      previousValue: r.previous_value,
      currentValue: r.current_value,
      usage: r.consumption,
      updatedAt: r.updated_at,
      warning: anomalies.get(meterKey(r.room_id, r.utility_type))?.message ?? null,
    }));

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
        usualElectricity: usualOf(r.id, "electricity"),
        usualWater: usualOf(r.id, "water"),
      }))}
      options={{ ownerId, canOcr: can(user.roles, "ai.use"), ocrReady: ocrAvailable(), initial: scanInitial }}
    />
  );
  const stickersHref = `/print/meter-stickers${buildingId ? `?building=${encodeURIComponent(buildingId)}` : ""}`;
  const doneOf = (t: UType) => rooms.filter((r) => saved(r.id, t)).length;
  const genBtn = canInvoice ? <GenerateInvoicesDialog period={period} properties={properties.map((p) => ({ id: p.id, name: p.name }))} /> : null;
  const qs = (over: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    const all = { period, type: utilityType, view: view === "cards" ? "cards" : undefined, building: buildingId, floor, pending: onlyPending ? "1" : undefined, anomaly: onlyAnomaly ? "1" : undefined, ...over };
    for (const [k, v] of Object.entries(all)) if (v) p.set(k, v);
    return `/dashboard/utilities?${p.toString()}`;
  };
  const href = (t?: UType) => qs({ type: t });
  const filtered = Boolean(buildingId || floor || onlyPending || onlyAnomaly);

  return (
    <>
      <PageHeader title="Điện nước" eyebrow={formatPeriod(period)} actions={rooms.length ? (
          <>
            <Link href={stickersHref} className={buttonVariants({ variant: "outline" })}>
              <QrCode aria-hidden /> In tem QR
            </Link>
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

      {waiting.length ? (
        <Card className="mb-4 flex flex-wrap items-center gap-3 p-4 ring-1 ring-inset ring-info/30">
          <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-info-soft text-info-strong">
            <Clock className="size-5" aria-hidden />
          </span>
          <div className="min-w-0 flex-1 basis-56">
            <p className="font-semibold">{waiting.length} chỉ số nhân viên ghi đang chờ duyệt</p>
            <p className="text-[14px] text-muted-foreground-subtle">
              {canInvoice ? "Phòng có chỉ số chưa duyệt sẽ không được lập hóa đơn." : "Chủ nhà hoặc quản lý duyệt rồi mới lập hóa đơn."}
            </p>
          </div>
          {canInvoice ? <ConfirmReadingsDialog items={waiting} periodLabel={formatPeriod(period)} /> : null}
        </Card>
      ) : null}

      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <Segmented
          label="Loại chỉ số"
          value={utilityType ?? "all"}
          items={[
            { value: "all", href: href(), label: "Điện và nước", icon: <Layers className="size-4" aria-hidden />, tone: "brand" },
            { value: "electricity", href: href("electricity"), label: "Điện", icon: <Zap className="size-4" aria-hidden />, tone: "coral" },
            { value: "water", href: href("water"), label: "Nước", icon: <Droplets className="size-4" aria-hidden />, tone: "info" },
          ]}
        />
        <Segmented
          label="Cách xem"
          value={view}
          items={[
            { value: "table", href: qs({ view: undefined }), label: "Bảng", icon: <Table2 className="size-4" aria-hidden /> },
            { value: "cards", href: qs({ view: "cards" }), label: "Thẻ", icon: <LayoutList className="size-4" aria-hidden /> },
          ]}
        />
      </div>
      <div className="mb-4 flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0 [&>form]:border-0 [&>form]:p-0">
          <FilterBar
            action="/dashboard/utilities"
            inline
            selects={[
              { name: "period", label: "Kỳ", required: true, defaultValue: period, options: periods.map((p) => ({ value: p, label: formatPeriod(p) })) },
              { name: "building", label: "Tòa nhà", allLabel: "Tất cả tòa nhà", defaultValue: buildingId, options: buildingOptions },
              { name: "floor", label: "Tầng", allLabel: "Tất cả tầng", defaultValue: floor, options: floorOptions },
            ]}
            extra={
              <>
                {utilityType ? <input type="hidden" name="type" value={utilityType} /> : null}
                {view === "cards" ? <input type="hidden" name="view" value="cards" /> : null}
                {onlyPending ? <input type="hidden" name="pending" value="1" /> : null}
                {onlyAnomaly ? <input type="hidden" name="anomaly" value="1" /> : null}
              </>
            }
          />
        </div>
        <div className="flex flex-wrap gap-2">
          <PendingToggle checked={onlyPending} href={qs({ pending: onlyPending ? undefined : "1" })} count={pendingCount} />
          <PendingToggle
            checked={onlyAnomaly}
            href={qs({ anomaly: onlyAnomaly ? undefined : "1" })}
            count={anomalyCount}
            label="Chỉ hiện đồng hồ bất thường"
          />
        </div>
      </div>

      {rows.length === 0 ? (
        <Card>
          <EmptyState icon={Gauge} title="Chưa có phòng đang thuê" />
        </Card>
      ) : shownRows.length === 0 ? (
        <Card>
          <EmptyState
            icon={onlyPending || onlyAnomaly ? CircleCheck : Gauge}
            title={
              onlyPending && !onlyAnomaly
                ? "Các phòng đã ghi đủ chỉ số"
                : onlyAnomaly && !onlyPending
                  ? "Không có đồng hồ nào dùng bất thường"
                  : "Không có phòng khớp bộ lọc"
            }
            action={
              filtered ? (
                <Link href={qs({ building: undefined, floor: undefined, pending: undefined, anomaly: undefined })} className="font-semibold text-secondary hover:underline">
                  Xem tất cả phòng
                </Link>
              ) : null
            }
          />
        </Card>
      ) : view === "table" ? (
        <Card className="overflow-clip p-0">
          <MeterTable rows={tableRows} shownIds={shownRows.map((r) => r.id)} types={types} period={period} />
        </Card>
      ) : (
        <MeterList className="grid gap-3 2xl:grid-cols-2">
          {shownRows.map((room) => (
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
                      <SavedReading key={t} reading={r} previousUsage={prevOf(room.id, t)?.consumption} baselineUsage={usualOf(room.id, t)} occupied={room.occupied} />
                    ) : (
                      <QuickReadingForm
                        key={t}
                        roomId={room.id}
                        roomCode={room.code}
                        utilityType={t}
                        period={period}
                        previousValue={last(room.id, t)}
                        previousUsage={prevOf(room.id, t)?.consumption}
                        baselineUsage={usualOf(room.id, t)}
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

function SavedReading({
  reading: r,
  previousUsage,
  baselineUsage,
  occupied,
}: {
  reading: UtilityReadingListItem;
  previousUsage?: number;
  baselineUsage?: number;
  occupied: boolean;
}) {
  const meta = UTILITY_LABEL[r.utility_type];
  const anomaly = detectUsageAnomaly({
    utilityType: r.utility_type,
    previousValue: r.previous_value,
    currentValue: r.current_value,
    previousUsage,
    baselineUsage,
    occupied,
    meterReset: r.meter_reset,
  });
  return (
    <div className="min-w-0">
      <div className="flex items-baseline justify-between gap-2 text-[13px]">
        <span className="inline-flex items-center gap-1.5 font-semibold text-foreground">
          <MeterIcon type={r.utility_type} />
          {meta.label}
        </span>
        <span className="text-muted-foreground-subtle">
          Cũ <span className="font-semibold tabular-nums text-foreground">{formatNumber(r.previous_value)}</span>
        </span>
      </div>
      <div className={cn("mt-1.5 flex min-h-12 items-center rounded-xl px-3", r.utility_type === "water" ? "bg-info-soft/60" : "bg-coral-soft/60")}>
        <span className="text-[20px] font-semibold tabular-nums">{formatNumber(r.current_value)}</span>
      </div>
      <p className="mt-1 flex min-h-5 flex-wrap items-center gap-x-2 text-[13px] text-muted-foreground-subtle">
        <span>
          Dùng <strong className="tabular-nums text-foreground">{formatNumber(r.consumption)}</strong> {meta.unit}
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
      {anomaly ? (
        <p className="mt-0.5 flex items-center gap-1 text-[13px] font-semibold text-warning-strong">
          <TriangleAlert className="size-3.5 shrink-0" aria-hidden />
          {anomaly.message}
        </p>
      ) : null}
    </div>
  );
}
