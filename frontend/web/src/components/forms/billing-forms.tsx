"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useWatch } from "react-hook-form";
import { Ban, Droplets, Send, TriangleAlert, Undo2, Wallet, Zap } from "lucide-react";
import {
  cashPaymentSchema,
  generateInvoicesSchema,
  utilityReadingInputSchema,
  type CashPaymentInput,
  type UtilityReadingInput,
} from "@smarthost/schemas";
import type { mutations } from "@smarthost/api-client";
import type { z } from "zod";
import { addDays, detectUsageAnomaly, formatDate, formatPeriod, formatVND, todayVN, UTILITY_LABEL } from "@smarthost/shared";
import { Button, buttonVariants } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { FormField } from "@/components/ui/form-field";
import { Checkbox, Input, Label, Select, Textarea } from "@/components/ui/input";
import { safeAction } from "@/lib/safe-action";
import {
  generateInvoicesAction,
  issueInvoiceAction,
  issueInvoicesAction,
  recordCashPaymentAction,
  recordUtilityReadingAction,
  reversePaymentAction,
  voidInvoiceAction,
} from "@/lib/server/owner-actions";
import { cn } from "@/lib/utils";
import { DraftInvoiceDialog, SupplementaryInvoiceDialog, type DraftInvoiceValues } from "./draft-invoice-dialog";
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
    // no earlier reading → the old value stays empty and must be typed (never a silent 0 that bills the whole meter)
    defaultValues: { roomId: first?.id ?? "", utilityType: "electricity", period, previousValue: first?.lastElectricity, meterReset: false, source: "manual" },
  });
  const r = form.register;
  const [roomId, type, prev, cur] = useWatch({ control: form.control, name: ["roomId", "utilityType", "previousValue", "currentValue"] });
  const syncPrev = (id: string, t: string) => {
    const room = rooms.find((x) => x.id === id);
    form.setValue("previousValue", (t === "water" ? room?.lastWater : room?.lastElectricity) as number);
  };
  const selected = rooms.find((x) => x.id === roomId);
  const hasBaseline = (type === "water" ? selected?.lastWater : selected?.lastElectricity) !== undefined;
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
      <FormField
        id="u-prev"
        label="Chỉ số cũ"
        required
        error={errorOf("previousValue")}
        hint={hasBaseline ? "Lấy từ lần ghi gần nhất" : "Chưa có lần ghi nào trước đó: nhập số trên đồng hồ khi bắt đầu tính"}
      >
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
    <FormDialog variant="accent" triggerLabel="Lập hóa đơn tháng" title="Lập hóa đơn hàng tháng" description="Tạo hóa đơn nháp cho các hợp đồng đang hiệu lực. Chạy lại không tạo trùng." size="sm">
      {(close) => <GenerateForm period={period} properties={properties} onDone={close} />}
    </FormDialog>
  );
}

type GenerateResult = mutations.GenerateInvoicesResult;

function generateMessage(d: GenerateResult): string {
  const left = d.missingReadings.filter((m) => !m.billed).length + d.unconfirmed.length;
  if (d.created > 0) return `Đã lập ${d.created} hóa đơn nháp${left ? `, còn ${left} phòng chưa lập` : ""}`;
  if (left > 0) return `Chưa lập hóa đơn nào: ${left} phòng ${d.unconfirmed.length ? "chưa ghi hoặc chưa duyệt chỉ số" : "chưa ghi chỉ số"}`;
  return d.skipped > 0 ? "Không có hóa đơn mới: các phòng đã có hóa đơn kỳ này" : "Không có hợp đồng nào cần lập hóa đơn kỳ này";
}

/** What was left out and why; shown instead of closing when the owner still has something to do. */
function GenerateSummary({ result, onBack, onDone }: { result: GenerateResult; onBack: () => void; onDone: () => void }) {
  const left = result.missingReadings.filter((m) => !m.billed);
  const partial = result.missingReadings.filter((m) => m.billed);
  const rooms = (xs: Array<Pick<GenerateResult["missingReadings"][number], "roomCode" | "types">>) =>
    xs.map((m) => `${m.roomCode} (${m.types.map((t) => UTILITY_LABEL[t].label.toLowerCase()).join(", ")})`).join(" · ");
  return (
    <div role="status" className="grid gap-3 text-[15px]">
      <p className="font-semibold">{generateMessage(result)}.</p>
      {result.unconfirmed.length ? (
        <div className="rounded-xl bg-warning-soft px-3.5 py-3">
          <p className="font-semibold text-warning-strong">Chưa lập vì chỉ số chờ duyệt ({result.unconfirmed.length} phòng)</p>
          <p className="mt-1">{rooms(result.unconfirmed)}</p>
          <p className="mt-1 text-[14px] text-muted-foreground-subtle">Nhân viên ghi các chỉ số này. Duyệt ở trang Điện nước rồi bấm lập lại.</p>
        </div>
      ) : null}
      {left.length ? (
        <div className="rounded-xl bg-warning-soft px-3.5 py-3">
          <p className="font-semibold text-warning-strong">Chưa lập vì thiếu chỉ số ({left.length} phòng)</p>
          <p className="mt-1">{rooms(left)}</p>
          <p className="mt-1 text-[14px] text-muted-foreground-subtle">Ghi chỉ số rồi bấm lập lại, các phòng này sẽ được lập đủ tiền điện nước.</p>
        </div>
      ) : null}
      {partial.length ? (
        <div className="rounded-xl bg-warning-soft px-3.5 py-3">
          <p className="font-semibold text-warning-strong">Đã lập nhưng không có tiền điện nước ({partial.length} phòng)</p>
          <p className="mt-1">{rooms(partial)}</p>
        </div>
      ) : null}
      {result.lapsed.length ? (
        <div className="rounded-xl bg-danger-soft px-3.5 py-3">
          <p className="font-semibold text-danger-strong">Hợp đồng đã hết hạn, không lập được ({result.lapsed.length})</p>
          <ul className="mt-1">
            {result.lapsed.map((l) => (
              <li key={l.contractNo}>
                Phòng {l.roomCode}: {l.contractNo}, hết hạn {formatDate(l.endDate)}
              </li>
            ))}
          </ul>
          <p className="mt-1 text-[14px] text-muted-foreground-subtle">Khách còn ở thì gia hạn hợp đồng rồi lập lại. Khách đã đi thì làm trả phòng.</p>
        </div>
      ) : null}
      <div className="mt-3 flex flex-wrap justify-end gap-2">
        {left.length || result.unconfirmed.length ? (
          <Link href="/dashboard/utilities" className={buttonVariants({ variant: "outline" })}>
            {left.length ? "Ghi chỉ số" : "Duyệt chỉ số"}
          </Link>
        ) : null}
        {result.lapsed.length ? (
          <Link href="/dashboard/contracts?status=expired" className={buttonVariants({ variant: "outline" })}>
            Xem hợp đồng hết hạn
          </Link>
        ) : null}
        <Button variant="outline" onClick={onBack}>
          Lập lại
        </Button>
        <Button onClick={onDone}>Xong</Button>
      </div>
    </div>
  );
}

function GenerateForm({ period, properties, onDone }: { period: string; properties: Array<{ id: string; name: string }>; onDone: () => void }) {
  const [result, setResult] = useState<GenerateResult | null>(null);
  const { form, onSubmit, pending, errorOf } = useActionForm<GenerateInput, GenerateResult>(generateInvoicesSchema, generateInvoicesAction, {
    successMessage: generateMessage,
    onSuccess: (d) => (d.missingReadings.length || d.unconfirmed.length || d.lapsed.length ? setResult(d) : onDone()),
    defaultValues: { period },
  });
  const r = form.register;
  if (result) return <GenerateSummary result={result} onBack={() => setResult(null)} onDone={onDone} />;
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
      <div className="flex items-start gap-2">
        <Checkbox id="g-missing" className="mt-0.5" {...r("includeMissingReadings")} />
        <Label htmlFor="g-missing" className="font-normal leading-snug">
          Lập cả phòng chưa ghi chỉ số (hóa đơn sẽ không có tiền điện nước)
        </Label>
      </div>
      <FormActions pending={pending} submitLabel="Lập hóa đơn" onCancel={onDone} />
    </form>
  );
}

/** Most drafts one press may issue (server limit too): keeps the request well under the hosting time limit. */
const ISSUE_BATCH = 200;

/** "Phát hành N hóa đơn nháp" — every draft in the list being looked at. Renters are notified, so it asks first. */
export function IssueDraftsButton({ drafts }: { drafts: Array<{ id: string; period: string; amount: number }> }) {
  const [failed, setFailed] = useState<mutations.IssueInvoicesResult["failed"]>([]);
  const batch = drafts.slice(0, ISSUE_BATCH);
  const byPeriod = new Map<string, number>();
  for (const d of batch) byPeriod.set(d.period, (byPeriod.get(d.period) ?? 0) + 1);
  const periods = [...byPeriod].sort(([a], [b]) => b.localeCompare(a)).map(([p, n]) => `${formatPeriod(p)} (${n})`).join(", ");
  return (
    <>
      {batch.length ? (
        <ConfirmDialog
          trigger={
            <Button variant="secondary">
              <Send /> Phát hành {batch.length} hóa đơn nháp
            </Button>
          }
          tone="primary"
          title={`Phát hành ${batch.length} hóa đơn?`}
          description={`${periods}, tổng ${formatVND(batch.reduce((s, d) => s + d.amount, 0))}. Người thuê sẽ nhận thông báo và thấy hóa đơn ngay. Hạn đóng tính theo từng hợp đồng.${drafts.length > batch.length ? ` Còn ${drafts.length - batch.length} hóa đơn nháp, phát hành ở lượt sau.` : ""}`}
          confirmLabel="Phát hành"
          onConfirm={async () => {
            const r = await safeAction(issueInvoicesAction({ invoiceIds: batch.map((d) => d.id) }));
            if (r.ok) setFailed(r.data.failed);
            return toastResult(r, r.ok ? `Đã phát hành ${r.data.issued} hóa đơn${r.data.failed.length ? `, ${r.data.failed.length} hóa đơn chưa phát hành được` : ""}` : "");
          }}
        />
      ) : null}
      <Dialog open={failed.length > 0} onOpenChange={(o) => !o && setFailed([])}>
        <DialogContent title={`${failed.length} hóa đơn chưa phát hành được`} size="sm">
          <ul className="grid gap-2 text-[15px]">
            {failed.map((f) => (
              <li key={f.invoiceNo}>
                <strong className="font-semibold">{f.invoiceNo}</strong>: {f.message}
              </li>
            ))}
          </ul>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function InvoiceActions({
  invoiceId,
  status,
  outstanding,
  paid,
  dueDays = 5,
  draft,
  supplement,
}: {
  invoiceId: string;
  status: string;
  outstanding: number;
  paid: number;
  dueDays?: number;
  /** current hand-typed lines + discount of a draft */
  draft?: DraftInvoiceValues;
  /** a sent monthly invoice: later charges go on a supplementary one */
  supplement?: { contractId: string; period: string };
}) {
  const [pending, start] = useTransition();
  const canPay = ["issued", "partially_paid", "overdue"].includes(status) && outstanding > 0;
  // same rule as void_invoice(): any invoice nothing has been paid on, overdue included
  const canVoid = ["draft", "issued", "overdue"].includes(status) && paid === 0;
  return (
    <div className="flex flex-wrap gap-2">
      {status === "draft" ? (
        <Button
          loading={pending}
          onClick={() => start(async () => void toastResult(await safeAction(issueInvoiceAction({ invoiceId, dueDate: addDays(todayVN(), dueDays) })), "Đã phát hành hóa đơn"))}
        >
          <Send /> Phát hành
        </Button>
      ) : null}
      {status === "draft" && draft ? <DraftInvoiceDialog invoiceId={invoiceId} values={draft} /> : null}
      {canPay ? <CashPaymentDialog invoiceId={invoiceId} outstanding={outstanding} /> : null}
      {supplement ? <SupplementaryInvoiceDialog {...supplement} /> : null}
      {canVoid ? (
        <ConfirmDialog
          trigger={
            <Button variant="outline">
              <Ban /> Hủy hóa đơn
            </Button>
          }
          title="Hủy hóa đơn này?"
          description="Chỉ hủy được khi chưa có khoản thanh toán nào. Hóa đơn không bị xóa mà chuyển sang “Đã hủy” và được ghi nhật ký."
          confirmLabel="Xác nhận hủy"
          reasonLabel="Lý do hủy"
          minReason={3}
          onConfirm={async (reason) => toastResult(await safeAction(voidInvoiceAction({ invoiceId, reason })), "Đã hủy hóa đơn")}
        />
      ) : null}
    </div>
  );
}

function CashPaymentDialog({ invoiceId, outstanding }: { invoiceId: string; outstanding: number }) {
  return (
    <FormDialog triggerLabel="Ghi nhận đã thu" title="Ghi nhận tiền đã thu" description={`Còn phải thu: ${formatVND(outstanding)}`} variant="secondary" icon={false} size="sm">
      {(close) => <CashForm invoiceId={invoiceId} outstanding={outstanding} onDone={close} />}
    </FormDialog>
  );
}

/**
 * "Thu tiền" straight from a list row (dashboard "Chưa đóng tiền"): the same cash-payment form as the invoice page,
 * so the amount, idempotency key and server action are identical.
 */
export function QuickCashPaymentButton({ invoiceId, outstanding, roomCode, tenantName, className }: { invoiceId: string; outstanding: number; roomCode: string; tenantName: string; className?: string }) {
  return (
    <FormDialog
      triggerLabel="Thu tiền"
      title={`Thu tiền · phòng ${roomCode}`}
      description={`${tenantName} · còn phải thu ${formatVND(outstanding)}`}
      variant="soft"
      triggerSize="sm"
      icon={<Wallet aria-hidden />}
      triggerClassName={className}
      triggerAriaLabel={`Thu tiền phòng ${roomCode}, ${tenantName}`}
      size="sm"
    >
      {(close) => <CashForm invoiceId={invoiceId} outstanding={outstanding} onDone={close} />}
    </FormDialog>
  );
}

function CashForm({ invoiceId, outstanding, onDone }: { invoiceId: string; outstanding: number; onDone: () => void }) {
  // One idempotency key per opened form → a double submit cannot record the payment twice.
  const [key] = useState(() => crypto.randomUUID());
  // Never cut the amount down silently: more than the debt is stopped here (and again by apply_payment).
  const [schema] = useState(() =>
    cashPaymentSchema.refine((v) => v.amount <= outstanding, {
      path: ["amount"],
      message: `Hóa đơn chỉ còn thiếu ${formatVND(outstanding)}. Ghi đúng số này và trả lại khách phần dư.`,
    }),
  );
  const { form, onSubmit, pending, errorOf } = useActionForm<CashPaymentInput, { id: string }>(schema, recordCashPaymentAction, {
    successMessage: "Đã ghi nhận thanh toán",
    onSuccess: onDone,
    defaultValues: { invoiceId, amount: outstanding, method: "cash", idempotencyKey: key, paidAt: new Date().toISOString() },
  });
  const r = form.register;
  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-4">
      <FormField id="cp-amount" label="Số tiền (đồng)" required error={errorOf("amount")}>
        <Input type="number" step={1000} inputMode="numeric" {...r("amount", numberValue)} />
      </FormField>
      <FormField id="cp-method" label="Khách trả bằng" required error={errorOf("method")}>
        <Select {...r("method")}>
          <option value="cash">Tiền mặt</option>
          <option value="bank_transfer">Chuyển khoản (bạn đã thấy tiền vào tài khoản)</option>
        </Select>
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

/** Shared anomaly rules (@smarthost/shared detectUsageAnomaly): flagged with a short note, never blocked. */
function anomalyOf(
  usage: number | null,
  previousValue: number,
  previousUsage: number | undefined,
  utilityType: "electricity" | "water",
  baselineUsage?: number,
) {
  if (usage === null || usage < 0) return null;
  return detectUsageAnomaly({ utilityType, previousValue, currentValue: previousValue + usage, previousUsage, baselineUsage, occupied: true });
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
  baselineUsage,
}: {
  roomId: string;
  roomCode: string;
  utilityType: "electricity" | "water";
  period: string;
  /** the latest earlier reading; undefined = none on record → the old value is typed here too */
  previousValue?: number;
  /** last period's consumption for this meter, when a reading exists */
  previousUsage?: number;
  /** the meter's usual usage (preferred anomaly reference) */
  baselineUsage?: number;
}) {
  if (previousValue === undefined) return <FirstReadingForm roomId={roomId} roomCode={roomCode} utilityType={utilityType} period={period} />;
  return <QuickReadingFields roomId={roomId} roomCode={roomCode} utilityType={utilityType} period={period} previousValue={previousValue} previousUsage={previousUsage} baselineUsage={baselineUsage} />;
}

/** A meter with no earlier reading: both values are typed; nothing is assumed. */
function FirstReadingForm({ roomId, roomCode, utilityType, period }: { roomId: string; roomCode: string; utilityType: "electricity" | "water"; period: string }) {
  const { form, onSubmit, pending, errorOf } = useActionForm<UtilityReadingInput, { id: string }>(utilityReadingInputSchema, recordUtilityReadingAction, {
    successMessage: `Đã lưu chỉ số phòng ${roomCode}`,
    defaultValues: { roomId, utilityType, period, meterReset: false, source: "manual" },
  });
  const id = `q-${roomId}-${utilityType}`;
  const label = UTILITY_LABEL[utilityType].label;
  return (
    <form onSubmit={onSubmit} noValidate className="min-w-0">
      <p className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-foreground">
        <MeterIcon type={utilityType} />
        {label} <span className="font-normal text-muted-foreground-subtle">· chưa có số cũ</span>
      </p>
      <div className="mt-1.5 grid grid-cols-[1fr_1fr_auto] gap-2">
        <Input
          type="number"
          inputMode="numeric"
          step="any"
          min={0}
          placeholder="Số cũ"
          aria-label={`Chỉ số ${label.toLowerCase()} cũ phòng ${roomCode}`}
          aria-invalid={errorOf("previousValue") ? true : undefined}
          className="h-12 text-[18px] tabular-nums"
          {...form.register("previousValue", numberValue)}
        />
        <Input
          id={id}
          type="number"
          inputMode="numeric"
          step="any"
          min={0}
          placeholder="Số mới"
          data-meter-input=""
          data-utility={utilityType}
          aria-label={`Chỉ số ${label.toLowerCase()} mới phòng ${roomCode}`}
          aria-invalid={errorOf("currentValue") ? true : undefined}
          className="h-12 text-[18px] tabular-nums"
          {...form.register("currentValue", numberValue)}
        />
        <Button type="submit" loading={pending} className="h-12 sm:h-12">
          Lưu
        </Button>
      </div>
      <p aria-live="polite" className="mt-1 min-h-5 text-[13px] text-danger-strong">
        {errorOf("previousValue") ?? errorOf("currentValue") ?? ""}
      </p>
    </form>
  );
}

function QuickReadingFields({
  roomId,
  roomCode,
  utilityType,
  period,
  previousValue,
  previousUsage,
  baselineUsage,
}: {
  roomId: string;
  roomCode: string;
  utilityType: "electricity" | "water";
  period: string;
  previousValue: number;
  previousUsage?: number;
  baselineUsage?: number;
}) {
  const { form, onSubmit, pending, errorOf } = useActionForm<UtilityReadingInput, { id: string }>(utilityReadingInputSchema, recordUtilityReadingAction, {
    successMessage: `Đã lưu chỉ số phòng ${roomCode}`,
    defaultValues: { roomId, utilityType, period, previousValue, meterReset: false, source: "manual" },
  });
  const cur = useWatch({ control: form.control, name: "currentValue" });
  const unit = UTILITY_LABEL[utilityType].unit;
  const usage = typeof cur === "number" && !Number.isNaN(cur) ? cur - previousValue : null;
  const anomaly = anomalyOf(usage, previousValue, previousUsage, utilityType, baselineUsage);
  const abnormal = anomaly !== null;
  const [shake, setShake] = useState(false);
  const id = `q-${roomId}-${utilityType}`;
  const error = errorOf("currentValue");
  const field = form.register("currentValue", numberValue);
  const usageOf = (raw: string) => (raw === "" || Number.isNaN(Number(raw)) ? null : Number(raw) - previousValue);
  return (
    <form onSubmit={onSubmit} noValidate className="min-w-0">
      <div className="flex items-baseline justify-between gap-2 text-[13px]">
        <label htmlFor={id} className="inline-flex items-center gap-1.5 font-semibold text-foreground">
          <MeterIcon type={utilityType} />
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
              if (anomalyOf(usageOf(e.target.value), previousValue, previousUsage, utilityType, baselineUsage) && !abnormal) setShake(true);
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
              {anomaly ? ` · ${anomaly.message}` : ""}
            </span>
          </span>
        ) : null}
      </p>
    </form>
  );
}

/** Điện = coral bolt, Nước = sky drop — the same pairing everywhere meters appear. */
export function MeterIcon({ type, className }: { type: "electricity" | "water"; className?: string }) {
  return type === "water" ? (
    <span className={cn("grid size-6 place-items-center rounded-lg bg-info-soft text-info-strong", className)} aria-hidden>
      <Droplets className="size-3.5" />
    </span>
  ) : (
    <span className={cn("grid size-6 place-items-center rounded-lg bg-coral-soft text-coral-strong", className)} aria-hidden>
      <Zap className="size-3.5" />
    </span>
  );
}

/** "Đảo giao dịch": compensating reversal (reverse_payment), never a delete. Reason required, logged. */
export function ReversePaymentButton({ paymentId, amountLabel, who }: { paymentId: string; amountLabel: string; who: string }) {
  return (
    <ConfirmDialog
      trigger={
        <Button variant="ghost" tone="danger" size="icon-sm" className="text-muted-foreground-subtle" aria-label={`Đảo giao dịch ${amountLabel} của ${who}`}>
          <Undo2 />
        </Button>
      }
      title="Đảo giao dịch này?"
      description={`Khoản ${amountLabel} của ${who} sẽ được ghi đảo (không xóa). Hóa đơn liên quan quay lại số còn phải thu tương ứng. Thao tác được ghi nhật ký.`}
      confirmLabel="Đảo giao dịch"
      reasonLabel="Lý do đảo"
      minReason={5}
      onConfirm={async (reason) => toastResult(await safeAction(reversePaymentAction({ paymentId, reason })), "Đã đảo giao dịch")}
    />
  );
}
