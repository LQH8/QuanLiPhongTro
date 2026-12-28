"use client";

/**
 * "Tạo nhiều phòng" — 3 bước: (1) số lượng & mẫu tên → (2) thông tin chung → (3) dịch vụ & thiết bị.
 * The preview is derived from the step-1 settings; per-room edits (mã, giá, bỏ phòng, thiết bị riêng) are kept by row key
 * (tầng + số thứ tự) so changing the settings does not throw them away. Saving calls ONE server action → ONE DB
 * transaction (create_rooms_bulk): every room is created, or none.
 */
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, Check, CircleAlert, RotateCcw, X } from "lucide-react";
import type { RoomServicePick } from "@smarthost/schemas";
import { buildRoomBatch, findDuplicateCodes, formatVND, normalizeRoomCode, planRoomQuota, roomCodeFromPattern } from "@smarthost/shared";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input, Select } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import { safeAction } from "@/lib/safe-action";
import { createRoomsBatchAction, type RoomSetupContext } from "@/lib/server/room-actions";
import { cn } from "@/lib/utils";
import { toastResult } from "./use-action-form";
import { AssetEditor, assetProblem, cloneAssets, type AssetDraft, ServicePicker, toAssetInput } from "./room-extras";
import type { BuildingOption } from "./room-forms";

type Override = Partial<{ code: string; areaM2: number | null; baseRentAmount: number; depositAmount: number; maxOccupants: number }>;
interface Defaults {
  areaM2: number | null;
  baseRentAmount: number;
  depositAmount: number;
  maxOccupants: number;
}

const PATTERNS = ["{tầng}{số}", "A{tầng}{số}", "P{tầng}.{số}"];
const MAX_BATCH = 200;
const STEPS = ["Số lượng & tên", "Thông tin chung", "Dịch vụ & thiết bị"] as const;

const intOr = (raw: string, fallback: number) => (raw === "" || Number.isNaN(Number(raw)) ? fallback : Math.max(0, Math.round(Number(raw))));

export function RoomBatchWizard({ buildings, setup, onDone }: { buildings: BuildingOption[]; setup: RoomSetupContext; onDone: () => void }) {
  const router = useRouter();
  const [step, setStep] = React.useState(0);
  const [buildingId, setBuildingId] = React.useState(buildings[0]?.id ?? "");
  const building = buildings.find((b) => b.id === buildingId);
  const floors = React.useMemo(() => (building?.floors ?? []).map((f, i) => ({ id: f.id, name: f.name, level: f.level ?? i + 1 })), [building]);
  const [floorIds, setFloorIds] = React.useState<Set<string>>(() => new Set(buildings[0]?.floors.map((f) => f.id)));
  const [perFloor, setPerFloor] = React.useState(4);
  const [pattern, setPattern] = React.useState(PATTERNS[0]!);
  const [pad, setPad] = React.useState<1 | 2>(2);
  const [start, setStart] = React.useState(1);
  const [overrides, setOverrides] = React.useState<Record<string, Override>>({});
  const [removed, setRemoved] = React.useState<Set<string>>(new Set());
  const [defaults, setDefaults] = React.useState<Defaults>({ areaM2: 20, baseRentAmount: 3_000_000, depositAmount: 3_000_000, maxOccupants: 2 });
  const [services, setServices] = React.useState<RoomServicePick[]>([]);
  const [commonAssets, setCommonAssets] = React.useState<AssetDraft[]>([]);
  const [roomAssets, setRoomAssets] = React.useState<Record<string, AssetDraft[]>>({});
  const [openRoom, setOpenRoom] = React.useState<string | null>(null);
  const [serverErrors, setServerErrors] = React.useState<Record<string, string>>({});
  const [pending, startTransition] = React.useTransition();
  const headingRef = React.useRef<HTMLHeadingElement>(null);

  const changeBuilding = (id: string) => {
    setBuildingId(id);
    setFloorIds(new Set(buildings.find((b) => b.id === id)?.floors.map((f) => f.id)));
    setOverrides({});
    setRemoved(new Set());
    setRoomAssets({});
    setServerErrors({});
  };

  const seeds = React.useMemo(
    () => buildRoomBatch({ floors: floors.filter((f) => floorIds.has(f.id)), perFloor: Math.min(perFloor, 50), pattern, pad, start }),
    [floors, floorIds, perFloor, pattern, pad, start],
  );
  const rows = seeds
    .filter((s) => !removed.has(s.key))
    .map((s) => {
      const o = overrides[s.key] ?? {};
      return {
        ...s,
        code: o.code ?? s.code,
        areaM2: o.areaM2 !== undefined ? o.areaM2 : defaults.areaM2,
        baseRentAmount: o.baseRentAmount ?? defaults.baseRentAmount,
        depositAmount: o.depositAmount ?? defaults.depositAmount,
        maxOccupants: o.maxOccupants ?? defaults.maxOccupants,
        custom: Object.keys(o).some((k) => k !== "code"),
      };
    });
  const existing = setup.codesByBuilding[buildingId] ?? [];
  const dup = findDuplicateCodes(rows.map((r) => r.code), existing);
  const takenSet = new Set(existing.map(normalizeRoomCode));
  const quota = planRoomQuota({ maxRooms: setup.maxRooms, currentRooms: setup.currentRooms, requested: rows.length });
  const badCode = rows.filter((r) => !r.code.trim() || r.code.trim().length > 20);
  const dupCount = rows.filter((r) => dup.has(normalizeRoomCode(r.code))).length;

  const step1Problem =
    !building ? "Chọn tòa nhà." :
    !floorIds.size ? "Chọn ít nhất một tầng." :
    perFloor < 1 || perFloor > 50 ? "Số phòng mỗi tầng từ 1 đến 50." :
    !rows.length ? "Danh sách đang trống — thêm lại phòng hoặc tăng số phòng mỗi tầng." :
    rows.length > MAX_BATCH ? `Tối đa ${MAX_BATCH} phòng mỗi lần (đang có ${rows.length}).` :
    badCode.length ? "Mã phòng phải có 1–20 ký tự." :
    dupCount ? `${dupCount} phòng bị trùng mã — sửa mã hoặc bỏ phòng đó.` :
    !quota.allowed ? `Vượt hạn mức gói ${quota.over} phòng.` :
    null;
  const step2Problem = rows.some((r) => r.maxOccupants < 1 || r.maxOccupants > 20)
    ? "Số người tối đa từ 1 đến 20."
    : rows.some((r) => r.areaM2 !== null && (r.areaM2 <= 0 || r.areaM2 > 1000))
      ? "Diện tích phải lớn hơn 0 và tối đa 1000 m²."
      : null;
  const step3Problem = assetProblem(commonAssets) ?? Object.values(roomAssets).map(assetProblem).find(Boolean) ?? null;
  const problems = [step1Problem, step2Problem, step3Problem];
  const firstBlocked = problems.findIndex(Boolean);

  const go = (to: number) => {
    setStep(to);
    requestAnimationFrame(() => headingRef.current?.focus());
  };
  const patch = (key: string, o: Override) => {
    setOverrides((prev) => ({ ...prev, [key]: { ...prev[key], ...o } }));
    if (o.code !== undefined && serverErrors[key]) setServerErrors((prev) => Object.fromEntries(Object.entries(prev).filter(([k]) => k !== key)));
  };
  const toggleFloor = (id: string) =>
    setFloorIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const submit = () => {
    if (firstBlocked !== -1) return go(firstBlocked);
    startTransition(async () => {
      const result = await safeAction(createRoomsBatchAction({
        buildingId,
        services,
        rooms: rows.map((r) => ({
          code: r.code.trim(),
          floorId: r.floorId,
          areaM2: r.areaM2,
          baseRentAmount: r.baseRentAmount,
          depositAmount: r.depositAmount,
          maxOccupants: r.maxOccupants,
          assets: (roomAssets[r.key] ?? commonAssets).map(toAssetInput),
        })),
      }));
      if (!result.ok && result.error.fieldErrors) {
        const errs: Record<string, string> = {};
        for (const [path, msgs] of Object.entries(result.error.fieldErrors)) {
          const m = /^rooms\.(\d+)\./.exec(path);
          const row = m ? rows[Number(m[1])] : undefined;
          if (row && msgs[0]) errs[row.key] = msgs[0];
        }
        setServerErrors(errs);
      }
      if (toastResult(result, `Đã tạo ${rows.length} phòng`)) {
        onDone();
        router.refresh();
      }
    });
  };

  const example = roomCodeFromPattern(pattern, { floor: floors[0]?.level ?? 1, index: start, pad });

  return (
    <div className="grid gap-5">
      <ol className="grid grid-cols-3 gap-2" aria-label="Các bước tạo phòng">
        {STEPS.map((label, i) => {
          const done = i < step;
          const current = i === step;
          return (
            <li key={label}>
              <button
                type="button"
                onClick={() => (i <= step || (firstBlocked === -1 || firstBlocked >= i) ? go(i) : undefined)}
                aria-current={current ? "step" : undefined}
                disabled={i > step && firstBlocked !== -1 && firstBlocked < i}
                className={cn(
                  "flex w-full min-h-12 items-center gap-2 rounded-2xl border px-2.5 py-2 text-left text-[13px] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-60 sm:text-sm",
                  current ? "border-secondary bg-secondary-soft text-secondary-hover" : "border-border bg-surface text-muted-foreground-subtle hover:bg-surface-muted",
                )}
              >
                <span
                  className={cn(
                    "grid size-7 shrink-0 place-items-center rounded-full text-[13px] tabular-nums",
                    done ? "bg-secondary text-on-strong" : current ? "bg-surface text-secondary-hover ring-2 ring-inset ring-secondary" : "bg-surface-muted",
                  )}
                  aria-hidden
                >
                  {done ? <Check className="size-4" /> : i + 1}
                </span>
                <span className="leading-tight">
                  <span className="sr-only">Bước {i + 1}: </span>
                  {label}
                </span>
              </button>
            </li>
          );
        })}
      </ol>

      <h3 ref={headingRef} tabIndex={-1} className="sr-only">
        Bước {step + 1}: {STEPS[step]}
      </h3>

      {step === 0 ? (
        <section className="grid gap-4" aria-label="Số lượng và mẫu tên">
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField id="bw-building" label="Tòa nhà" required>
              <Select value={buildingId} onChange={(e) => changeBuilding(e.target.value)}>
                {buildings.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.propertyName} · {b.name}
                  </option>
                ))}
              </Select>
            </FormField>
            <FormField id="bw-per" label="Số phòng mỗi tầng" required hint="1–50 phòng">
              <Input type="number" inputMode="numeric" min={1} max={50} value={perFloor} onChange={(e) => setPerFloor(Math.min(50, intOr(e.target.value, 0)))} />
            </FormField>
          </div>

          <fieldset className="grid gap-2">
            <legend className="mb-1.5 text-sm font-medium">
              Tầng <span className="font-normal text-muted-foreground-subtle">· đã chọn {floorIds.size}/{floors.length}</span>
            </legend>
            {floors.length ? (
              <div className="flex flex-wrap gap-1.5">
                {floors.map((f) => {
                  const on = floorIds.has(f.id);
                  return (
                    <button
                      key={f.id}
                      type="button"
                      aria-pressed={on}
                      onClick={() => toggleFloor(f.id)}
                      className={cn(
                        "inline-flex min-h-10 items-center gap-1.5 rounded-full border px-3.5 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                        on ? "border-secondary bg-secondary text-on-strong" : "border-border-strong bg-surface hover:bg-surface-muted",
                      )}
                    >
                      {on ? <Check className="size-4" aria-hidden /> : null}
                      {f.name}
                    </button>
                  );
                })}
                <Button type="button" variant="ghost" size="sm" onClick={() => setFloorIds(floorIds.size === floors.length ? new Set() : new Set(floors.map((f) => f.id)))}>
                  {floorIds.size === floors.length ? "Bỏ chọn tất cả" : "Chọn tất cả"}
                </Button>
              </div>
            ) : (
              <p className="text-[15px] text-muted-foreground-subtle">
                Tòa này chưa có tầng. <Link href="/dashboard/buildings" className="font-semibold text-secondary hover:underline">Thêm tầng</Link> trước khi tạo nhiều phòng.
              </p>
            )}
          </fieldset>

          <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_auto_7rem] sm:items-start">
            <FormField id="bw-pattern" label="Mẫu tên phòng" hint={`{tầng} = số tầng, {số} = thứ tự phòng · VD: ${example}`}>
              <Input value={pattern} maxLength={20} onChange={(e) => setPattern(e.target.value)} spellCheck={false} />
            </FormField>
            <div className="flex flex-col gap-1.5">
              <span className="text-sm font-medium" id="bw-pad-label">Số thứ tự</span>
              <Segmented
                label="Số thứ tự có số 0 đứng trước"
                size="sm"
                value={String(pad)}
                onChange={(v) => setPad(v === "1" ? 1 : 2)}
                items={[
                  { value: "2", label: "01, 02" },
                  { value: "1", label: "1, 2" },
                ]}
              />
            </div>
            <FormField id="bw-start" label="Bắt đầu từ">
              <Input type="number" inputMode="numeric" min={0} max={999} value={start} onChange={(e) => setStart(Math.min(999, intOr(e.target.value, 1)))} />
            </FormField>
          </div>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Mẫu tên gợi ý">
            {PATTERNS.map((p) => (
              <button
                key={p}
                type="button"
                aria-pressed={pattern === p}
                onClick={() => setPattern(p)}
                className={cn(
                  "min-h-9 rounded-full border px-3 text-[13px] font-semibold tabular-nums transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                  pattern === p ? "border-secondary bg-secondary-soft text-secondary-hover" : "border-border bg-surface hover:bg-surface-muted",
                )}
              >
                {p} → {roomCodeFromPattern(p, { floor: floors[0]?.level ?? 1, index: start, pad })}
              </button>
            ))}
          </div>

          <QuotaNote setup={setup} requested={rows.length} />

          <RowsHeader count={rows.length} removed={removed.size} onRestore={() => setRemoved(new Set())} dupCount={dupCount} />
          <ul className="grid max-h-[40vh] gap-2 overflow-y-auto rounded-2xl border border-border bg-surface-muted/50 p-2 sm:grid-cols-2 lg:grid-cols-3" aria-label="Danh sách phòng sẽ tạo">
            {rows.map((r) => {
              const isDup = dup.has(normalizeRoomCode(r.code));
              const err = serverErrors[r.key] ?? (isDup ? (takenSet.has(normalizeRoomCode(r.code)) ? "Đã có phòng mã này trong tòa" : "Trùng mã trong danh sách") : null);
              return (
                <li key={r.key} className={cn("grid grid-cols-[3.75rem_minmax(0,1fr)_auto] items-start gap-2 rounded-xl border bg-surface px-2.5 py-2", err ? "border-danger/40 bg-danger-soft/40" : "border-border")}>
                  <span className="truncate pt-2.5 text-[13px] text-muted-foreground-subtle">{r.floorName}</span>
                  <div className="min-w-0">
                    <Input
                      aria-label={`Mã phòng ${r.floorName}, vị trí ${r.key.split(":")[1]}`}
                      value={r.code}
                      maxLength={20}
                      aria-invalid={err ? true : undefined}
                      onChange={(e) => patch(r.key, { code: e.target.value })}
                      className="h-10 font-semibold tabular-nums"
                    />
                    {err ? (
                      <p className="mt-1 flex items-center gap-1 text-[13px] font-semibold text-danger-strong">
                        <CircleAlert className="size-3.5" aria-hidden /> {err}
                      </p>
                    ) : null}
                  </div>
                  <Button type="button" variant="ghost" size="icon-sm" className="mt-0.5" aria-label={`Bỏ phòng ${r.code || "này"}`} onClick={() => setRemoved((prev) => new Set(prev).add(r.key))}>
                    <X />
                  </Button>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      {step === 1 ? (
        <section className="grid gap-4" aria-label="Thông tin chung">
          <p className="text-[15px] text-muted-foreground-subtle">Áp dụng cho cả {rows.length} phòng. Phòng góc, ban công… sửa riêng trong bảng bên dưới.</p>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <FormField id="bw-area" label="Diện tích (m²)">
              <Input type="number" inputMode="decimal" step="0.5" min={0} value={defaults.areaM2 ?? ""} onChange={(e) => setDefaults({ ...defaults, areaM2: e.target.value === "" ? null : Number(e.target.value) })} />
            </FormField>
            <FormField id="bw-rent" label="Giá thuê (đ/tháng)" required hint={formatVND(defaults.baseRentAmount)}>
              <Input type="number" inputMode="numeric" step={50000} min={0} value={defaults.baseRentAmount} onChange={(e) => setDefaults({ ...defaults, baseRentAmount: intOr(e.target.value, 0) })} />
            </FormField>
            <FormField id="bw-deposit" label="Tiền cọc (đ)" required hint={formatVND(defaults.depositAmount)}>
              <Input type="number" inputMode="numeric" step={50000} min={0} value={defaults.depositAmount} onChange={(e) => setDefaults({ ...defaults, depositAmount: intOr(e.target.value, 0) })} />
            </FormField>
            <FormField id="bw-max" label="Số người tối đa" required>
              <Input type="number" inputMode="numeric" min={1} max={20} value={defaults.maxOccupants} onChange={(e) => setDefaults({ ...defaults, maxOccupants: Math.min(20, intOr(e.target.value, 1)) })} />
            </FormField>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-semibold">
              {rows.filter((r) => r.custom).length ? `${rows.filter((r) => r.custom).length} phòng có giá riêng` : "Chưa có phòng nào giá riêng"}
            </p>
            {rows.some((r) => r.custom) ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setOverrides((prev) => Object.fromEntries(Object.entries(prev).map(([k, o]) => [k, o.code === undefined ? {} : { code: o.code }])))}
              >
                <RotateCcw /> Bỏ giá riêng
              </Button>
            ) : null}
          </div>
          <div className="max-h-[42vh] overflow-y-auto rounded-2xl border border-border">
            <div className="sticky top-0 z-[1] hidden grid-cols-[5rem_repeat(4,minmax(0,1fr))] gap-2 bg-surface-muted px-3 py-2 text-[13px] font-semibold text-muted-foreground-subtle sm:grid">
              <span>Phòng</span>
              <span>Diện tích</span>
              <span>Giá thuê</span>
              <span>Tiền cọc</span>
              <span>Số người</span>
            </div>
            <ul className="divide-y divide-border">
              {rows.map((r) => (
                <li key={r.key} className={cn("grid grid-cols-2 gap-2 px-3 py-2.5 sm:grid-cols-[5rem_repeat(4,minmax(0,1fr))] sm:items-center", r.custom && "bg-secondary-soft/40")}>
                  <span className="col-span-2 flex items-center gap-2 font-semibold tabular-nums sm:col-span-1">
                    {r.code}
                    {r.custom ? <span className="rounded-full bg-secondary-soft px-2 py-0.5 text-[11px] font-semibold text-secondary-hover sm:hidden">Giá riêng</span> : null}
                  </span>
                  <Input aria-label={`Diện tích phòng ${r.code}`} type="number" inputMode="decimal" step="0.5" min={0} value={r.areaM2 ?? ""} onChange={(e) => patch(r.key, { areaM2: e.target.value === "" ? null : Number(e.target.value) })} className="h-10" />
                  <Input aria-label={`Giá thuê phòng ${r.code}`} type="number" inputMode="numeric" step={50000} min={0} value={r.baseRentAmount} onChange={(e) => patch(r.key, { baseRentAmount: intOr(e.target.value, 0) })} className="h-10 tabular-nums" />
                  <Input aria-label={`Tiền cọc phòng ${r.code}`} type="number" inputMode="numeric" step={50000} min={0} value={r.depositAmount} onChange={(e) => patch(r.key, { depositAmount: intOr(e.target.value, 0) })} className="h-10 tabular-nums" />
                  <Input aria-label={`Số người tối đa phòng ${r.code}`} type="number" inputMode="numeric" min={1} max={20} value={r.maxOccupants} onChange={(e) => patch(r.key, { maxOccupants: Math.min(20, intOr(e.target.value, 1)) })} className="h-10" />
                </li>
              ))}
            </ul>
          </div>
          <p className="text-sm text-muted-foreground-subtle">
            Tổng tiền thuê dự kiến mỗi tháng: <strong className="tabular-nums text-foreground">{formatVND(rows.reduce((s, r) => s + r.baseRentAmount, 0))}</strong>
          </p>
        </section>
      ) : null}

      {step === 2 ? (
        <section className="grid gap-5" aria-label="Dịch vụ và thiết bị">
          <div className="grid gap-2">
            <h4 className="font-display text-[17px] font-bold">Dịch vụ hằng tháng</h4>
            <p className="text-sm text-muted-foreground-subtle">Gắn cho cả {rows.length} phòng; hóa đơn tháng tự cộng. Điện, nước tính theo chỉ số.</p>
            <ServicePicker services={setup.services} value={services} onChange={setServices} idPrefix="bw" />
          </div>
          <div className="grid gap-2">
            <h4 className="font-display text-[17px] font-bold">Bộ thiết bị chung</h4>
            <p className="text-sm text-muted-foreground-subtle">Ghi khi bàn giao để đối chiếu lúc trả phòng. Đền bù tính cho mỗi cái.</p>
            <AssetEditor value={commonAssets} onChange={setCommonAssets} idPrefix="bw-common" label="Bộ thiết bị chung" />
          </div>
          <div className="grid gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="font-display text-[17px] font-bold">Thiết bị từng phòng</h4>
              <Button type="button" variant="outline" size="sm" disabled={!Object.keys(roomAssets).length} onClick={() => { setRoomAssets({}); setOpenRoom(null); }}>
                Sao chép bộ chung cho tất cả phòng
              </Button>
            </div>
            <ul className="max-h-[36vh] divide-y divide-border overflow-y-auto rounded-2xl border border-border">
              {rows.map((r) => {
                const own = roomAssets[r.key];
                const open = openRoom === r.key;
                return (
                  <li key={r.key} className="px-3 py-2.5">
                    <div className="flex items-center gap-3">
                      <span className="w-16 shrink-0 font-semibold tabular-nums">{r.code}</span>
                      <span className="min-w-0 flex-1 truncate text-[15px] text-muted-foreground-subtle">
                        {own ? `Riêng · ${own.length} thiết bị` : `Bộ chung · ${commonAssets.length} thiết bị`}
                      </span>
                      <Button
                        type="button"
                        variant={open ? "soft" : "ghost"}
                        size="sm"
                        aria-expanded={open}
                        onClick={() => {
                          if (!own) setRoomAssets((prev) => ({ ...prev, [r.key]: cloneAssets(commonAssets) }));
                          setOpenRoom(open ? null : r.key);
                        }}
                      >
                        {open ? "Xong" : "Tùy chỉnh"}
                      </Button>
                      {own ? (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`Dùng lại bộ chung cho phòng ${r.code}`}
                          onClick={() => {
                            setRoomAssets((prev) => Object.fromEntries(Object.entries(prev).filter(([k]) => k !== r.key)));
                            if (open) setOpenRoom(null);
                          }}
                        >
                          <RotateCcw />
                        </Button>
                      ) : null}
                    </div>
                    {open && own ? (
                      <div className="mt-3">
                        <AssetEditor value={own} onChange={(next) => setRoomAssets((prev) => ({ ...prev, [r.key]: next }))} idPrefix={`bw-${r.key}`} label={`Thiết bị phòng ${r.code}`} />
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </div>
        </section>
      ) : null}

      {problems[step] ? (
        <p role="status" className="flex items-start gap-2 rounded-2xl bg-warning-soft px-3 py-2.5 text-[15px] font-semibold text-warning-strong">
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden /> {problems[step]}
        </p>
      ) : null}

      <div className="flex flex-col-reverse gap-2 border-t border-border pt-4 sm:flex-row sm:items-center sm:justify-between">
        <Button type="button" variant="outline" onClick={() => (step === 0 ? onDone() : go(step - 1))}>
          {step === 0 ? "Hủy" : (<><ArrowLeft /> Quay lại</>)}
        </Button>
        {step < 2 ? (
          <Button type="button" disabled={Boolean(problems[step])} onClick={() => go(step + 1)}>
            Tiếp: {STEPS[step + 1]} <ArrowRight />
          </Button>
        ) : (
          <Button type="button" size="lg" disabled={firstBlocked !== -1} loading={pending} loadingText="Đang tạo…" onClick={submit}>
            Tạo {rows.length} phòng
          </Button>
        )}
      </div>
    </div>
  );
}

function RowsHeader({ count, removed, dupCount, onRestore }: { count: number; removed: number; dupCount: number; onRestore: () => void }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="text-[15px] font-semibold" aria-live="polite">
        Sẽ tạo {count} phòng
        {dupCount ? <span className="ml-2 text-danger-strong">· {dupCount} trùng mã</span> : null}
      </p>
      {removed ? (
        <Button type="button" variant="ghost" size="sm" onClick={onRestore}>
          <RotateCcw /> Thêm lại {removed} phòng đã bỏ
        </Button>
      ) : null}
    </div>
  );
}

/** Plan quota shown from step 1 — the DB function re-checks it inside the transaction. */
export function QuotaNote({ setup, requested }: { setup: RoomSetupContext; requested: number }) {
  const q = planRoomQuota({ maxRooms: setup.maxRooms, currentRooms: setup.currentRooms, requested });
  if (setup.maxRooms === null) {
    return <p className="text-sm text-muted-foreground-subtle">{setup.planName}: không giới hạn số phòng · đang có {setup.currentRooms} phòng.</p>;
  }
  return (
    <p
      className={cn(
        "flex flex-wrap items-center gap-x-2 gap-y-1 rounded-2xl px-3 py-2.5 text-[15px]",
        q.allowed ? "bg-surface-muted text-muted-foreground-subtle" : "bg-danger-soft font-semibold text-danger-strong",
      )}
    >
      {q.allowed ? null : <CircleAlert className="size-4 shrink-0" aria-hidden />}
      <span>
        {setup.planName}: đã dùng {setup.currentRooms}/{setup.maxRooms} phòng, còn {q.remaining}.
        {q.allowed ? "" : ` Lần này vượt ${q.over} phòng — bỏ bớt phòng hoặc nâng gói.`}
      </span>
      {q.allowed ? null : (
        <Link href="/dashboard/subscription" className="font-semibold underline underline-offset-4">
          Xem gói dịch vụ
        </Link>
      )}
    </p>
  );
}
