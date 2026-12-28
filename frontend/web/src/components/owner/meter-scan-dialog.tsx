"use client";

import * as React from "react";
import { Camera, Droplets, ImagePlus, RotateCcw, ScanLine, Sparkles, TriangleAlert, Zap } from "lucide-react";
import { detectUsageAnomaly, formatNumber, formatPeriod, UTILITY_LABEL } from "@smarthost/shared";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { Input, Select } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import { ThinkingDots } from "@/components/motion/celebrate";
import { ProgressFill } from "@/components/motion/progress-fill";
import { toastResult } from "@/components/forms/use-action-form";
import { safeAction } from "@/lib/safe-action";
import { recordUtilityReadingAction } from "@/lib/server/owner-actions";
import { recognizeMeterAction, type MeterSuggestion } from "@/lib/server/meter-ocr-actions";
import { PhotoUnreadableError, shrinkPhoto } from "@/lib/photo";
import { prefillOf } from "@/lib/ocr/reply";
import { uploadMeterPhoto } from "./meter-upload";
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
  /** the meter's usual usage (anomaly reference) */
  usualElectricity?: number;
  usualWater?: number;
}

export interface ScanOptions {
  /** owner whose folder the photo goes to */
  ownerId: string;
  /** caller may use automatic reading (ai.use) */
  canOcr: boolean;
  /** the server has an OCR engine configured */
  ocrReady: boolean;
  /** opened from a meter sticker QR: this room + meter, dialog open on load */
  initial?: { roomId: string; type: UType } | null;
}

/**
 * "Chụp đồng hồ": camera capture → upload (private meter-photos) → AI reads the number (recognizeMeterAction) →
 * the owner confirms or corrects → saved with the photo, `source: "ocr"` + confidence when the suggestion was kept.
 *
 *  - The AI only suggests; low confidence, an unreadable photo or a value below the old reading asks for a check.
 *  - STAFF (no ai.use), OCR not configured, or an upload that failed → the photo is a reference and the number is typed.
 *  - Demo: a clearly labelled SAMPLE suggestion, nothing uploaded, no AI call.
 *  - Opened from a sticker QR (`?scan=<room>&meter=`): that room and meter are preselected and the dialog opens.
 */
export function MeterScanDialog({ rooms, period, demo, options }: { rooms: ScanRoom[]; period: string; demo: boolean; options: ScanOptions }) {
  const initial = options.initial && rooms.some((r) => r.id === options.initial!.roomId) ? options.initial : null;
  const [open, setOpen] = React.useState(Boolean(initial));
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="coral">
          <Camera /> Chụp đồng hồ
        </Button>
      </DialogTrigger>
      <DialogContent
        title="Chụp đồng hồ"
        description={`Kỳ ${formatPeriod(period)} · chụp rõ dãy số. ${options.canOcr && options.ocrReady && !demo ? "AI đọc số gợi ý, bạn xác nhận trước khi lưu." : "Bạn nhập số nhìn thấy trong ảnh."}`}
        size="md"
      >
        {open ? <ScanFlow rooms={rooms} period={period} demo={demo} options={{ ...options, initial }} onDone={() => setOpen(false)} /> : null}
      </DialogContent>
    </Dialog>
  );
}

type Phase = "capture" | "reading" | "review";

function ScanFlow({ rooms, period, demo, options, onDone }: { rooms: ScanRoom[]; period: string; demo: boolean; options: ScanOptions; onDone: () => void }) {
  const [roomId, setRoomId] = React.useState(options.initial?.roomId ?? rooms[0]?.id ?? "");
  const [type, setType] = React.useState<UType>(options.initial?.type ?? "electricity");
  const [photo, setPhoto] = React.useState<string | null>(null);
  const [phase, setPhase] = React.useState<Phase>("capture");
  const [value, setValue] = React.useState("");
  const [photoPath, setPhotoPath] = React.useState<string | null>(null);
  const [suggestion, setSuggestion] = React.useState<MeterSuggestion | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);
  const attempt = React.useRef(0);
  const [pending, start] = React.useTransition();
  const fileRef = React.useRef<HTMLInputElement>(null);
  const room = rooms.find((r) => r.id === roomId);
  const known = type === "water" ? room?.lastWater : room?.lastElectricity;
  // no earlier reading on record: never assume 0 (the whole meter value would be billed) — enter it in "Ghi chỉ số"
  const noBaseline = known === undefined;
  const previous = known ?? 0;
  const lastUsage = type === "water" ? room?.usageWater : room?.usageElectricity;
  const usual = type === "water" ? room?.usualWater : room?.usualElectricity;
  const unit = UTILITY_LABEL[type].unit;
  const auto = !demo && options.canOcr && options.ocrReady;
  // Sample only (demo): previous reading + last month's usage, or a typical month.
  const sample = demo ? previous + Math.max(1, Math.round(lastUsage ?? (type === "water" ? 6 : 120))) : null;
  const sampleConfidence = 0.92;

  React.useEffect(() => () => (photo ? URL.revokeObjectURL(photo) : undefined), [photo]);

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    const run = ++attempt.current;
    setPhoto(URL.createObjectURL(file));
    setPhase("reading");
    setSuggestion(null);
    setNotice(null);
    setPhotoPath(null);
    if (demo) {
      window.setTimeout(
        () => {
          if (run !== attempt.current) return;
          setPhase("review");
          setValue(sample !== null ? String(sample) : "");
        },
        prefersReducedMotion() ? 300 : 1800,
      );
      return;
    }
    try {
      const { blob, ext } = await shrinkPhoto(file);
      const up = noBaseline ? null : await uploadMeterPhoto(options.ownerId, roomId, period, blob, ext);
      if (run !== attempt.current) return;
      if (up && !up.ok) setNotice(up.message);
      if (up?.ok) setPhotoPath(up.path);
      if (up?.ok && auto) {
        const r = await safeAction(recognizeMeterAction({ roomId, utilityType: type, period, photoPath: up.path, previousValue: previous }));
        if (run !== attempt.current) return;
        if (r.ok) {
          setSuggestion(r.data);
          setValue(prefillOf(r.data)); // an unsure guess is shown as a hint, never typed in for a one-tap save
        } else {
          setNotice(r.error.message);
        }
      }
    } catch (err) {
      if (run !== attempt.current) return;
      if (err instanceof PhotoUnreadableError) {
        // nothing was uploaded; the preview of an undecodable file is blank anyway → start over with a usable photo
        reset();
        toastResult({ ok: false, error: { code: "VALIDATION_ERROR", message: err.message } }, "");
        return;
      }
      setNotice("Có lỗi khi gửi ảnh.");
    } finally {
      // whatever happened, never leave the dialog locked on "Đang đọc"
      if (run === attempt.current) setPhase((p) => (p === "reading" ? "review" : p));
    }
  };
  const reset = () => {
    attempt.current += 1;
    setPhoto(null);
    setPhase("capture");
    setValue("");
    setSuggestion(null);
    setNotice(null);
    setPhotoPath(null);
    if (fileRef.current) fileRef.current.value = "";
  };

  const num = value === "" ? NaN : Number(value);
  const usage = Number.isFinite(num) ? num - previous : null;
  const anomaly =
    usage !== null && usage >= 0
      ? detectUsageAnomaly({ utilityType: type, previousValue: previous, currentValue: num, previousUsage: lastUsage, baselineUsage: usual, occupied: true })
      : null;
  const abnormal = anomaly !== null;
  // the AI's number kept as is → "ocr" with its confidence; any correction → a manual reading (the photo stays as proof)
  const fromOcr = suggestion?.value !== null && suggestion?.value !== undefined && num === suggestion.value;

  const save = () =>
    start(async () => {
      const ok = toastResult(
        await safeAction(recordUtilityReadingAction({
          roomId,
          utilityType: type,
          period,
          previousValue: previous,
          currentValue: num,
          meterReset: false,
          source: fromOcr ? "ocr" : "manual",
          ocrConfidence: fromOcr ? suggestion!.confidence : undefined,
          photoPath: photoPath ?? undefined,
        })),
        `Đã lưu chỉ số ${room?.label.split(" · ")[0] ?? ""}`,
      );
      if (ok) onDone();
    });

  return (
    <div className="grid gap-4">
      <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
        <label className="grid gap-1.5 text-sm font-semibold">
          Phòng
          <Select
            value={roomId}
            onChange={(e) => {
              reset(); // a photo belongs to one room + meter: switching starts over
              setRoomId(e.target.value);
            }}
            disabled={phase === "reading"}
          >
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
          onChange={(v) => {
            reset();
            setType(v as UType);
          }}
          items={[
            { value: "electricity", label: "Điện", icon: Zap, tone: "coral" },
            { value: "water", label: "Nước", icon: Droplets, tone: "info" },
          ]}
        />
      </div>

      {/* Viewfinder */}
      <div className="relative aspect-[4/3] overflow-hidden rounded-3xl bg-primary">
        {photo ? (
          // eslint-disable-next-line @next/next/no-img-element -- local object URL preview of the photo just taken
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
      <input ref={fileRef} type="file" accept="image/*" capture="environment" className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => void onFile(e.target.files?.[0])} />

      {phase === "review" && noBaseline ? (
        <p role="alert" className="rounded-xl bg-warning-soft p-3 text-[14px]">
          Phòng này chưa có chỉ số {type === "water" ? "nước" : "điện"} các tháng trước. Dùng nút “Ghi chỉ số” để nhập cả số cũ và số mới.
        </p>
      ) : null}
      {phase === "review" ? (
        <div className="grid animate-fade-up gap-3 rounded-2xl border border-border bg-surface-muted p-4">
          {sample !== null ? (
            <SuggestionBadge label="Gợi ý mẫu (demo)" confidence={sampleConfidence} />
          ) : suggestion?.value !== null && suggestion?.value !== undefined ? (
            <SuggestionBadge label={suggestion.needsReview ? "AI chưa chắc" : "AI đọc được"} confidence={suggestion.confidence} />
          ) : null}
          {suggestion?.needsReview && suggestion.value !== null ? (
            <p className="text-[14px]">
              AI đoán <strong className="tabular-nums">{formatNumber(suggestion.value)}</strong> nhưng chưa chắc. Nhìn ảnh rồi tự nhập số bạn thấy.
            </p>
          ) : null}
          {suggestion?.reason ? (
            <p role="alert" className="flex items-start gap-2 rounded-xl bg-warning-soft p-3 text-[14px]">
              <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warning-strong" aria-hidden />
              {suggestion.reason}
            </p>
          ) : null}
          {notice ? (
            <p role="alert" className="flex items-start gap-2 text-sm text-muted-foreground-subtle">
              <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warning-strong" aria-hidden />
              {notice} Nhìn ảnh và nhập chỉ số bạn thấy.
            </p>
          ) : null}
          {!demo && !auto && !notice ? (
            <p className="flex items-start gap-2 text-sm text-muted-foreground-subtle">
              <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warning-strong" aria-hidden />
              {options.canOcr ? "Đọc số tự động chưa bật trên hệ thống." : "Đọc số tự động dành cho chủ trọ và quản lý."} Nhìn ảnh và nhập chỉ số bạn thấy.
            </p>
          ) : null}
          <label className="grid gap-1.5">
            <span className="flex items-baseline justify-between text-sm font-semibold">
              Chỉ số mới ({unit})
              <span className="font-normal text-muted-foreground-subtle">
                Cũ <strong className="tabular-nums text-foreground">{formatNumber(previous)}</strong>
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
                Dùng <strong className="tabular-nums text-foreground">{formatNumber(usage)}</strong> {unit}
                {anomaly ? ` · ${anomaly.message}` : ""}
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
          <Button type="button" onClick={save} loading={pending} disabled={noBaseline || usage === null || usage < 0}>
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

function SuggestionBadge({ label, confidence }: { label: string; confidence: number }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-soft px-3 py-1 text-[13px] font-bold text-brand-strong">
        <Sparkles className="size-4" aria-hidden /> {label}
      </span>
      <span className="text-[13px] text-muted-foreground-subtle">Độ tin cậy {Math.round(confidence * 100)}%</span>
      <ProgressFill percent={confidence * 100} label="Độ tin cậy" tone="brand" className="w-24" />
    </div>
  );
}
