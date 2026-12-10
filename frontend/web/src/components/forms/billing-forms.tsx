"use client";

import { useState, useTransition } from "react";
import { useWatch } from "react-hook-form";
import { Ban, Send, TriangleAlert } from "lucide-react";
import {
  cashPaymentSchema,
  generateInvoicesSchema,
  utilityReadingInputSchema,
  type CashPaymentInput,
  type UtilityReadingInput,
} from "@smarthost/schemas";
import type { z } from "zod";
import { addDays, formatPeriod, formatVND, todayVN, UTILITY_LABEL } from "@smarthost/shared";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { FormField } from "@/components/ui/form-field";
import { Checkbox, Input, Label, Select, Textarea } from "@/components/ui/input";
import {
  generateInvoicesAction,
  issueInvoiceAction,
  recordCashPaymentAction,
  recordUtilityReadingAction,
  voidInvoiceAction,
} from "@/lib/server/owner-actions";
import { cn } from "@/lib/utils";
import { FormActions, FormDialog } from "./form-dialog";
import { numberValue, toastResult, useActionForm } from "./use-action-form";

export function RecordReadingDialog({ rooms, period }: { rooms: Array<{ id: string; label: string; lastElectricity?: number; lastWater?: number }>; period: string }) {
  return (
    <FormDialog triggerLabel="Ghi chỉ số" title={`Ghi chỉ số ${formatPeriod(period)}`} description="Chỉ số mới phải lớn hơn hoặc bằng chỉ số cũ, trừ khi đã thay đồng hồ.">
      {(close) => <ReadingForm rooms={rooms} period={period} onDone={close} />}
    </FormDialog>
  );
}

function ReadingForm({ rooms, period, onDone }: { rooms: Array<{ id: string; label: string; lastElectricity?: number; lastWater?: number }>; period: string; onDone: () => void }) {
  const first = rooms[0];
  const { form, onSubmit, pending, errorOf } = useActionForm<UtilityReadingInput, { id: string }>(utilityReadingInputSchema, recordUtilityReadingAction, {
    successMessage: "Đã lưu chỉ số",
    onSuccess: onDone,
    defaultValues: { roomId: first?.id ?? "", utilityType: "electricity", period, previousValue: first?.lastElectricity ?? 0, meterReset: false, source: "manual" },
  });
  const r = form.register;
  const [roomId, type, prev, cur] = useWatch({ control: form.control, name: ["roomId", "utilityType", "previousValue", "currentValue"] });
  const syncPrev = (id: string, t: string) => {
    const room = rooms.find((x) => x.id === id);
    form.setValue("previousValue", (t === "water" ? room?.lastWater : room?.lastElectricity) ?? 0);
  };
  const usage = typeof cur === "number" && typeof prev === "number" && !Number.isNaN(cur) ? cur - prev : null;
  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-4 sm:grid-cols-2">
      <FormField id="u-room" label="Phòng" required error={errorOf("roomId")}>
        <Select {...r("roomId", { onChange: (e: React.ChangeEvent<HTMLSelectElement>) => syncPrev(e.target.value, type) })}>
          {rooms.map((x) => (
            <option key={x.id} value={x.id}>
              {x.label}
            </option>
          ))}
        </Select>
      </FormField>
      <FormField id="u-type" label="Loại" required error={errorOf("utilityType")}>
        <Select {...r("utilityType", { onChange: (e: React.ChangeEvent<HTMLSelectElement>) => syncPrev(roomId, e.target.value) })}>
          <option value="electricity">Điện (kWh)</option>
          <option value="water">Nước (m³)</option>
        </Select>
      </FormField>
      <FormField id="u-prev" label="Chỉ số cũ" required error={errorOf("previousValue")}>
        <Input type="number" step="0.01" inputMode="decimal" {...r("previousValue", numberValue)} />
      </FormField>
      <FormField id="u-cur" label="Chỉ số mới" required error={errorOf("currentValue")}>
        <Input type="number" step="0.01" inputMode="decimal" {...r("currentValue", numberValue)} />
      </FormField>
      <div className="flex items-center gap-2 sm:col-span-2">
        <Checkbox id="u-reset" {...r("meterReset")} />
        <Label htmlFor="u-reset" className="font-normal">Đã thay đồng hồ mới trong kỳ (chỉ số bắt đầu lại từ 0)</Label>
      </div>
      {usage !== null ? (
        <p className="rounded-md bg-surface-muted px-3 py-2 text-sm sm:col-span-2" aria-live="polite">
          Tiêu thụ: <strong className="tabular-nums">{usage.toLocaleString("vi-VN")}</strong> {UTILITY_LABEL[type === "water" ? "water" : "electricity"].unit}
        </p>
      ) : null}
      <div className="sm:col-span-2">
        <FormActions pending={pending} submitLabel="Lưu chỉ số" onCancel={onDone} />
      </div>
    </form>
  );
}

type GenerateInput = z.input<typeof generateInvoicesSchema>;

export function GenerateInvoicesDialog({ period, properties }: { period: string; properties: Array<{ id: string; name: string }> }) {
  return (
    <FormDialog triggerLabel="Lập hóa đơn tháng" title="Lập hóa đơn hàng tháng" description="Tạo hóa đơn nháp cho các hợp đồng đang hiệu lực. Chạy lại không tạo trùng." size="sm">
      {(close) => <GenerateForm period={period} properties={properties} onDone={close} />}
    </FormDialog>
  );
}

function GenerateForm({ period, properties, onDone }: { period: string; properties: Array<{ id: string; name: string }>; onDone: () => void }) {
  const { form, onSubmit, pending, errorOf } = useActionForm<GenerateInput, { created: number; skipped: number }>(generateInvoicesSchema, generateInvoicesAction, {
    successMessage: "Đã lập hóa đơn",
    onSuccess: onDone,
    defaultValues: { period },
  });
  const r = form.register;
  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-4">
      <FormField id="g-period" label="Kỳ hóa đơn" required hint="Ngày 1 của tháng" error={errorOf("period")}>
        <Input type="date" {...r("period")} />
      </FormField>
      <FormField id="g-prop" label="Khu trọ" error={errorOf("propertyId")}>
        <Select {...r("propertyId", { setValueAs: (v: string) => (v ? v : undefined) })}>
          <option value="">Tất cả khu trọ</option>
          {properties.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </Select>
      </FormField>
      <FormActions pending={pending} submitLabel="Lập hóa đơn" onCancel={onDone} />
    </form>
  );
}

export function InvoiceActions({ invoiceId, status, outstanding, dueDays = 5 }: { invoiceId: string; status: string; outstanding: number; dueDays?: number }) {
  const [pending, start] = useTransition();
  const [voidOpen, setVoidOpen] = useState(false);
  const [reason, setReason] = useState("");
  const canPay = ["issued", "partially_paid", "overdue"].includes(status) && outstanding > 0;
  return (
    <div className="flex flex-wrap gap-2">
      {status === "draft" ? (
        <Button
          loading={pending}
          onClick={() => start(async () => void toastResult(await issueInvoiceAction({ invoiceId, dueDate: addDays(todayVN(), dueDays) }), "Đã phát hành hóa đơn"))}
        >
          <Send /> Phát hành
        </Button>
      ) : null}
      {canPay ? <CashPaymentDialog invoiceId={invoiceId} outstanding={outstanding} /> : null}
      {status === "draft" || status === "issued" ? (
        <Dialog open={voidOpen} onOpenChange={setVoidOpen}>
          <DialogTrigger asChild>
            <Button variant="outline">
              <Ban /> Hủy hóa đơn
            </Button>
          </DialogTrigger>
          <DialogContent title="Hủy hóa đơn" description="Chỉ hủy được khi chưa có khoản thanh toán nào. Thao tác được ghi nhật ký." size="sm">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                start(async () => {
                  if (toastResult(await voidInvoiceAction({ invoiceId, reason }), "Đã hủy hóa đơn")) setVoidOpen(false);
                });
              }}
            >
              <FormField id="v-reason" label="Lý do hủy" required>
                <Textarea value={reason} onChange={(e) => setReason(e.target.value)} required minLength={1} />
              </FormField>
              <div className="mt-6 flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setVoidOpen(false)}>
                  Không
                </Button>
                <Button type="submit" variant="destructive" loading={pending} disabled={!reason.trim()}>
                  Xác nhận hủy
                </Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>
      ) : null}
    </div>
  );
}

function CashPaymentDialog({ invoiceId, outstanding }: { invoiceId: string; outstanding: number }) {
  return (
    <FormDialog triggerLabel="Ghi nhận tiền mặt" title="Ghi nhận thanh toán tiền mặt" description={`Còn phải thu: ${formatVND(outstanding)}`} variant="secondary" icon={false} size="sm">
      {(close) => <CashForm invoiceId={invoiceId} outstanding={outstanding} onDone={close} />}
    </FormDialog>
  );
}

function CashForm({ invoiceId, outstanding, onDone }: { invoiceId: string; outstanding: number; onDone: () => void }) {
  // One idempotency key per opened form → a double submit cannot record the payment twice.
  const [key] = useState(() => crypto.randomUUID());
  const { form, onSubmit, pending, errorOf } = useActionForm<CashPaymentInput, { id: string }>(cashPaymentSchema, recordCashPaymentAction, {
    successMessage: "Đã ghi nhận thanh toán",
    onSuccess: onDone,
    defaultValues: { invoiceId, amount: outstanding, idempotencyKey: key, paidAt: new Date().toISOString() },
  });
  const r = form.register;
  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-4">
      <FormField id="cp-amount" label="Số tiền (đồng)" required error={errorOf("amount")}>
        <Input type="number" step={1000} inputMode="numeric" {...r("amount", numberValue)} />
      </FormField>
      <FormField id="cp-notes" label="Ghi chú" error={errorOf("notes")}>
        <Textarea {...r("notes")} placeholder="Người nộp, biên nhận số…" />
      </FormField>
      <FormActions pending={pending} submitLabel="Xác nhận đã thu" onCancel={onDone} />
    </form>
  );
}

/** Enter in a meter field → the same meter of the next room; past the last room → the first empty field left. */
function focusNextMeter(from: HTMLInputElement) {
  const all = Array.from(document.querySelectorAll<HTMLInputElement>("input[data-meter-input]"));
  const after = all.slice(all.indexOf(from) + 1);
  const next =
    after.find((x) => x.dataset.utility === from.dataset.utility) ??
    all.find((x) => x !== from && x.dataset.utility !== from.dataset.utility && x.value === "");
  if (!next) return;
  next.focus();
  next.select();
}

/** Usage above twice last month's (only when last month's usage is known) is flagged — never blocked. */
function isAbnormal(usage: number | null, previousUsage: number | undefined) {
  return usage !== null && previousUsage !== undefined && previousUsage > 0 && usage > 2 * previousUsage;
}

/**
 * Fast entry: one meter, one big numeric input, one save button. Uses the same server action as the dialog;
 * the page shows the saved value after revalidation. Meter replacement still goes through RecordReadingDialog.
 *
 * Keyboard flow: Enter saves (same submit as the button) and jumps to the next room's field at once; an empty
 * field is skipped; a value below the old reading stays put so the error is seen. The old reading is the faint
 * ghost in the empty field; usage (new − old) updates live; abnormal usage shakes the cell once and turns amber
 * with a short inline note.
 */
export function QuickReadingForm({
  roomId,
  roomCode,
  utilityType,
  period,
  previousValue,
  previousUsage,
}: {
  roomId: string;
  roomCode: string;
  utilityType: "electricity" | "water";
  period: string;
  previousValue: number;
  /** last period's consumption for this meter, when a reading exists */
  previousUsage?: number;
}) {
  const { form, onSubmit, pending, errorOf } = useActionForm<UtilityReadingInput, { id: string }>(utilityReadingInputSchema, recordUtilityReadingAction, {
    successMessage: `Đã lưu chỉ số phòng ${roomCode}`,
    defaultValues: { roomId, utilityType, period, previousValue, meterReset: false, source: "manual" },
  });
  const cur = useWatch({ control: form.control, name: "currentValue" });
  const unit = UTILITY_LABEL[utilityType].unit;
  const usage = typeof cur === "number" && !Number.isNaN(cur) ? cur - previousValue : null;
  const abnormal = isAbnormal(usage, previousUsage);
  const [shake, setShake] = useState(false);
  const id = `q-${roomId}-${utilityType}`;
  const error = errorOf("currentValue");
  const field = form.register("currentValue", numberValue);
  const usageOf = (raw: string) => (raw === "" || Number.isNaN(Number(raw)) ? null : Number(raw) - previousValue);
  return (
    <form onSubmit={onSubmit} noValidate className="min-w-0">
      <div className="flex items-baseline justify-between gap-2 text-[13px]">
        <label htmlFor={id} className="font-semibold text-foreground">
          {UTILITY_LABEL[utilityType].label}
        </label>
        <span className="text-muted-foreground-subtle">
          Cũ <span className="font-semibold tabular-nums text-foreground">{previousValue.toLocaleString("vi-VN")}</span>
        </span>
      </div>
      <div className="mt-1.5 flex gap-2">
        <div className={cn("min-w-0 flex-1", shake && "animate-shake")} onAnimationEnd={() => setShake(false)}>
          <Input
            id={id}
            type="number"
            inputMode="numeric"
            step="any"
            min={0}
            placeholder={String(previousValue)}
            data-meter-input=""
            data-utility={utilityType}
            aria-label={`Chỉ số ${UTILITY_LABEL[utilityType].label.toLowerCase()} mới phòng ${roomCode}`}
            aria-invalid={error ? true : undefined}
            aria-describedby={`${id}-msg`}
            className={cn(
              "h-12 w-full text-[20px] font-semibold tabular-nums placeholder:font-normal placeholder:text-muted-foreground/50 sm:h-12",
              abnormal && !error && "border-warning bg-warning-soft focus-visible:border-warning",
            )}
            {...field}
            onChange={(e) => {
              if (isAbnormal(usageOf(e.target.value), previousUsage) && !abnormal) setShake(true);
              return field.onChange(e);
            }}
            onKeyDown={(e) => {
              if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
              e.preventDefault();
              const input = e.currentTarget;
              if (input.value === "") return focusNextMeter(input);
              input.form?.requestSubmit();
              const u = usageOf(input.value);
              if (u !== null && u >= 0) focusNextMeter(input);
            }}
          />
        </div>
        <Button type="submit" loading={pending} className="h-12 sm:h-12">
          Lưu
        </Button>
      </div>
      <p id={`${id}-msg`} aria-live="polite" className="mt-1 min-h-5 text-[13px]">
        {error ? (
          <span className="text-danger-strong">{error}</span>
        ) : usage !== null ? (
          <span className={usage < 0 ? "text-danger-strong" : abnormal ? "inline-flex items-center gap-1 font-medium text-warning-strong" : "text-muted-foreground-subtle"}>
            {abnormal ? <TriangleAlert className="size-3.5 shrink-0" aria-hidden /> : null}
            <span>
              Dùng <strong className="tabular-nums text-foreground">{usage.toLocaleString("vi-VN")}</strong> {unit}
              {abnormal && previousUsage ? ` · gấp ${(usage / previousUsage).toLocaleString("vi-VN", { maximumFractionDigits: 1 })} lần tháng trước` : ""}
            </span>
          </span>
        ) : null}
      </p>
    </form>
  );
}
