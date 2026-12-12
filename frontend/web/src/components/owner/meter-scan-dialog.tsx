"use client";

import * as React from "react";
import { Camera, Droplets, ImagePlus, RotateCcw, ScanLine, Sparkles, TriangleAlert, Zap } from "lucide-react";
import { formatPeriod, UTILITY_LABEL } from "@smarthost/shared";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { Input, Select } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import { ThinkingDots } from "@/components/motion/celebrate";
import { ProgressFill } from "@/components/motion/progress-fill";
import { toastResult } from "@/components/forms/use-action-form";
import { recordUtilityReadingAction } from "@/lib/server/owner-actions";
import { prefersReducedMotion } from "@/lib/motion";
import { cn } from "@/lib/utils";

type UType = "electricity" | "water";
export interface ScanRoom {
  id: string;
  label: string;
  lastElectricity?: number;
  lastWater?: number;
  usageElectricity?: number;
  usageWater?: number;
}

/**
 * "Chụp đồng hồ": camera capture → scan beam → suggested reading with confidence → the user confirms or corrects.
 *
 * Automatic recognition (OCR-001) is not built yet. Until it is:
 *  - demo mode shows a clearly labelled SAMPLE suggestion so the flow can be presented;
 *  - real mode never invents a number — the photo is a reference and the user types what they see.
 * Either way the reading is saved as `source: "manual"` and the photo never leaves the device.
 */
export function MeterScanDialog({ rooms, period, demo }: { rooms: ScanRoom[]; period: string; demo: boolean }) {
  const [open, setOpen] = React.useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="coral">
          <Camera /> Chụp đồng hồ
        </Button>
      </DialogTrigger>
      <DialogContent title="Chụp đồng hồ" description={`Kỳ ${formatPeriod(period)} · chụp rõ dãy số, ảnh chỉ ở trên máy bạn.`} size="md">
        {open ? <ScanFlow rooms={rooms} period={period} demo={demo} onDone={() => setOpen(false)} /> : null}
      </DialogContent>
    </Dialog>
  );
}

type Phase = "capture" | "reading" | "review";

function ScanFlow({ rooms, period, demo, onDone }: { rooms: ScanRoom[]; period: string; demo: boolean; onDone: () => void }) {
  const [roomId, setRoomId] = React.useState(rooms[0]?.id ?? "");
  const [type, setType] = React.useState<UType>("electricity");
  const [photo, setPhoto] = React.useState<string | null>(null);
  const [phase, setPhase] = React.useState<Phase>("capture");
  const [value, setValue] = React.useState("");
  const [pending, start] = React.useTransition();
  const fileRef = React.useRef<HTMLInputElement>(null);
  const room = rooms.find((r) => r.id === roomId);
  const previous = (type === "water" ? room?.lastWater : room?.lastElectricity) ?? 0;
  const lastUsage = type === "water" ? room?.usageWater : room?.usageElectricity;
  const unit = UTILITY_LABEL[type].unit;
  // Sample only (demo): previous reading + last month's usage, or a typical month.
  const sample = demo ? previous + Math.max(1, Math.round(lastUsage ?? (type === "water" ? 6 : 120))) : null;
  const confidence = 0.92;

  React.useEffect(() => () => (photo ? URL.revokeObjectURL(photo) : undefined), [photo]);

  const onFile = (file: File | undefined) => {
    if (!file) return;
    setPhoto(URL.createObjectURL(file));
    setPhase("reading");
    window.setTimeout(
      () => {
        setPhase("review");
        setValue(sample !== null ? String(sample) : "");
      },
      prefersReducedMotion() ? 300 : 1800,
    );
  };
  const reset = () => {
    setPhoto(null);
    setPhase("capture");
    setValue("");
    if (fileRef.current) fileRef.current.value = "";
  };

  const num = value === "" ? NaN : Number(value);
  const usage = Number.isFinite(num) ? num - previous : null;
  const abnormal = usage !== null && lastUsage !== undefined && lastUsage > 0 && usage > 2 * lastUsage;

  const save = () =>
    start(async () => {
      const ok = toastResult(
        await recordUtilityReadingAction({ roomId, utilityType: type, period, previousValue: previous, currentValue: num, meterReset: false, source: "manual" }),
        `Đã lưu chỉ số ${room?.label.split(" · ")[0] ?? ""}`,
      );
      if (ok) onDone();
    });

  return (
    <div className="grid gap-4">
      <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
        <label className="grid gap-1.5 text-sm font-semibold">
          Phòng
          <Select value={roomId} onChange={(e) => setRoomId(e.target.value)} disabled={phase === "reading"}>
            {rooms.map((r) => (
              <option key={r.id} value={r.id}>
                {r.label}
              </option>
            ))}
          </Select>
        </label>
        <Segmented
          label="Loại đồng hồ"
          value={type}
          onChange={(v) => setType(v as UType)}
          items={[
            { value: "electricity", label: "Điện", icon: Zap, tone: "coral" },
            { value: "water", label: "Nước", icon: Droplets, tone: "info" },
          ]}
        />
      </div>

      {/* Viewfinder */}
      <div className="relative aspect-[4/3] overflow-hidden rounded-3xl bg-primary">
        {photo ? (
          // eslint-disable-next-line @next/next/no-img-element -- local object URL preview, never uploaded
          <img src={photo} alt="Ảnh đồng hồ vừa chụp" className="size-full object-cover" />
        ) : (
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="flex size-full flex-col items-center justify-center gap-3 text-primary-foreground focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-brand-bright"
          >
            <span className="grid size-16 place-items-center rounded-2xl bg-primary-foreground/10 ring-1 ring-inset ring-primary-foreground/20">
              <ImagePlus className="size-8" aria-hidden />
            </span>
            <span className="text-[17px] font-bold">Chạm để chụp hoặc chọn ảnh</span>
            <span className="text-sm text-primary-foreground/75">Đặt dãy số {type === "water" ? "nước" : "điện"} vào giữa khung</span>
          </button>
        )}
        {/* corner brackets */}
        <span aria-hidden className="pointer-events-none absolute inset-6">
          <span className="absolute left-0 top-0 size-8 rounded-tl-2xl border-l-[3px] border-t-[3px] border-brand-bright" />
          <span className="absolute right-0 top-0 size-8 rounded-tr-2xl border-r-[3px] border-t-[3px] border-brand-bright" />
          <span className="absolute bottom-0 left-0 size-8 rounded-bl-2xl border-b-[3px] border-l-[3px] border-brand-bright" />
          <span className="absolute bottom-0 right-0 size-8 rounded-br-2xl border-b-[3px] border-r-[3px] border-brand-bright" />
        </span>
        {phase === "reading" ? (
          <>
            <span aria-hidden className="pointer-events-none absolute inset-6 [container-type:size]">
              <span className="absolute inset-x-2 top-0 h-1 animate-scan-loop rounded-full bg-brand-bright shadow-[0_0_24px_6px_var(--brand-bright)] [--scan-distance:calc(100cqh-4px)]" />
            </span>
            <div role="status" className="absolute inset-x-0 bottom-0 flex items-center justify-center gap-2 bg-primary/70 py-3 text-sm font-semibold text-primary-foreground backdrop-blur">
              <ScanLine className="size-4" aria-hidden /> Đang đọc chỉ số <ThinkingDots />
            </div>
          </>
        ) : null}
      </div>
      <input ref={fileRef} type="file" accept="image/*" capture="environment" className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => onFile(e.target.files?.[0])} />

      {phase === "review" ? (
        <div className="grid animate-fade-up gap-3 rounded-2xl border border-border bg-surface-muted p-4">
          {sample !== null ? (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-soft px-3 py-1 text-[13px] font-bold text-brand-strong">
                <Sparkles className="size-4" aria-hidden /> Gợi ý mẫu (demo)
              </span>
              <span className="text-[13px] text-muted-foreground-subtle">Độ tin cậy {Math.round(confidence * 100)}%</span>
              <ProgressFill percent={confidence * 100} label="Độ tin cậy" tone="brand" className="w-24" />
            </div>
          ) : (
            <p className="flex items-start gap-2 text-sm text-muted-foreground-subtle">
              <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warning-strong" aria-hidden />
              Nhận dạng tự động chưa bật. Nhìn ảnh và nhập chỉ số bạn thấy.
            </p>
          )}
          <label className="grid gap-1.5">
            <span className="flex items-baseline justify-between text-sm font-semibold">
              Chỉ số mới ({unit})
              <span className="font-normal text-muted-foreground-subtle">
                Cũ <strong className="tabular-nums text-foreground">{previous.toLocaleString("vi-VN")}</strong>
              </span>
            </span>
            <Input
              type="number"
              inputMode="numeric"
              min={0}
              step="any"
              autoFocus
              value={value}
              onChange={(e) => setValue(e.target.value)}
              className={cn("h-14 text-[26px] font-bold tabular-nums", abnormal && "border-warning bg-warning-soft")}
            />
          </label>
          <p aria-live="polite" className="min-h-5 text-[13px]">
            {usage === null ? null : usage < 0 ? (
              <span className="font-semibold text-danger-strong">Chỉ số mới nhỏ hơn chỉ số cũ — kiểm tra lại ảnh.</span>
            ) : (
              <span className={abnormal ? "font-semibold text-warning-strong" : "text-muted-foreground-subtle"}>
                Dùng <strong className="tabular-nums text-foreground">{usage.toLocaleString("vi-VN")}</strong> {unit}
                {abnormal && lastUsage ? ` · gấp ${(usage / lastUsage).toLocaleString("vi-VN", { maximumFractionDigits: 1 })} lần tháng trước` : ""}
              </span>
            )}
          </p>
        </div>
      ) : null}

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        {photo ? (
          <Button type="button" variant="outline" onClick={reset} disabled={phase === "reading"}>
            <RotateCcw /> Chụp lại
          </Button>
        ) : (
          <Button type="button" variant="outline" onClick={onDone}>
            Đóng
          </Button>
        )}
        {phase === "review" ? (
          <Button type="button" onClick={save} loading={pending} disabled={usage === null || usage < 0}>
            Xác nhận & lưu
          </Button>
        ) : (
          <Button type="button" variant="coral" onClick={() => fileRef.current?.click()} disabled={phase === "reading"}>
            <Camera /> {photo ? "Đang đọc…" : "Mở camera"}
          </Button>
        )}
      </div>
    </div>
  );
}
