"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useFieldArray, useWatch, type Control, type FieldValues, type UseFormRegister } from "react-hook-form";
import { FilePlus2, Pencil, Plus, Trash2 } from "lucide-react";
import { draftInvoiceEditSchema, supplementaryInvoiceSchema, type DraftInvoiceEditInput, type SupplementaryInvoiceInput } from "@smarthost/schemas";
import { formatPeriod, formatVND, type DraftInvoiceItem } from "@smarthost/shared";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Checkbox, Input, Label } from "@/components/ui/input";
import { safeAction } from "@/lib/safe-action";
import { createSupplementaryInvoiceAction, moveOutExtraUsageAction, updateDraftInvoiceAction } from "@/lib/server/owner-actions";
import { FormActions, FormDialog } from "./form-dialog";
import { numberValue, useActionForm } from "./use-action-form";

const MAX_EXTRAS = 10;

export interface DraftInvoiceValues {
  /** rent + meters + services: generated, not editable here */
  baseAmount: number;
  extras: Array<{ description: string; amount: number }>;
  discountAmount: number;
  discountReason: string;
}

/** "Sửa khoản" on a draft: extra charges and a discount, with the new total shown while typing. */
export function DraftInvoiceDialog({ invoiceId, values }: { invoiceId: string; values: DraftInvoiceValues }) {
  return (
    <FormDialog
      triggerLabel="Sửa khoản"
      title="Thêm khoản thu hoặc giảm tiền"
      description="Tiền phòng, điện nước và dịch vụ giữ nguyên. Chỉ sửa được khi hóa đơn còn là bản nháp."
      variant="secondary"
      icon={<Pencil />}
    >
      {(close) => <DraftInvoiceForm invoiceId={invoiceId} values={values} onDone={close} />}
    </FormDialog>
  );
}

const amountOf = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);

/** Hand-typed charges ("extras"), shared by the draft editor and the supplementary invoice. */
function ExtraLines({ control, register, errorOf }: { control: Control<FieldValues>; register: UseFormRegister<FieldValues>; errorOf: (name: string) => string | undefined }) {
  const { fields, append, remove } = useFieldArray({ control, name: "extras" });
  return (
    <fieldset className="grid gap-3">
      <legend className="mb-2 text-[15px] font-semibold">Khoản thu thêm</legend>
      {fields.length === 0 ? <p className="text-[14px] text-muted-foreground-subtle">Ví dụ: tiền sửa khóa, dọn phòng, điện nước dùng thêm.</p> : null}
      {fields.map((f, i) => (
        <div key={f.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2 rounded-2xl border border-border p-3 sm:grid-cols-[minmax(0,1fr)_10rem_auto] sm:border-0 sm:p-0">
          <FormField id={`di-desc-${i}`} label="Nội dung" required error={errorOf(`extras.${i}.description`)} className="max-sm:col-span-2">
            <Input {...register(`extras.${i}.description`)} />
          </FormField>
          <FormField id={`di-amount-${i}`} label="Số tiền (đồng)" required error={errorOf(`extras.${i}.amount`)}>
            <Input type="number" inputMode="numeric" min={0} {...register(`extras.${i}.amount`, numberValue)} />
          </FormField>
          <Button type="button" variant="ghost" size="icon" className="mt-7" onClick={() => remove(i)} aria-label={`Bỏ khoản thu ${i + 1}`}>
            <Trash2 aria-hidden />
          </Button>
        </div>
      ))}
      {fields.length < MAX_EXTRAS ? (
        <div>
          <Button type="button" variant="outline" size="sm" onClick={() => append({ description: "", amount: undefined })}>
            <Plus aria-hidden /> Thêm khoản thu
          </Button>
        </div>
      ) : null}
    </fieldset>
  );
}

function DraftInvoiceForm({ invoiceId, values, onDone }: { invoiceId: string; values: DraftInvoiceValues; onDone: () => void }) {
  const { form, onSubmit, pending, errorOf } = useActionForm<DraftInvoiceEditInput, { id: string }>(draftInvoiceEditSchema, updateDraftInvoiceAction, {
    successMessage: "Đã lưu hóa đơn nháp",
    onSuccess: onDone,
    defaultValues: { invoiceId, extras: values.extras, discountAmount: values.discountAmount, discountReason: values.discountReason },
  });
  const r = form.register;
  const [extras, discount] = useWatch({ control: form.control, name: ["extras", "discountAmount"] });
  const subtotal = values.baseAmount + (extras ?? []).reduce((s, x) => s + amountOf(x?.amount), 0);
  const total = subtotal - amountOf(discount);
  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-4">
      <ExtraLines control={form.control as unknown as Control<FieldValues>} register={form.register as unknown as UseFormRegister<FieldValues>} errorOf={errorOf} />
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField id="di-discount" label="Giảm tiền (đồng)" error={errorOf("discountAmount")}>
          <Input type="number" inputMode="numeric" min={0} {...r("discountAmount", { setValueAs: (v: unknown) => (v === "" || v === null || v === undefined ? 0 : Number(v)) })} />
        </FormField>
        <FormField id="di-reason" label="Lý do giảm" error={errorOf("discountReason")}>
          <Input {...r("discountReason")} placeholder="VD: khách quen" />
        </FormField>
      </div>
      <p aria-live="polite" className={total < 0 ? "rounded-xl bg-danger-soft px-3.5 py-3 font-semibold text-danger-strong" : "rounded-xl bg-surface-muted px-3.5 py-3"}>
        {total < 0 ? "Số tiền giảm lớn hơn tổng hóa đơn." : <>Tổng cộng mới: <strong className="tabular-nums">{formatVND(total)}</strong></>}
      </p>
      <FormActions pending={pending} submitLabel="Lưu hóa đơn nháp" onCancel={onDone} />
    </form>
  );
}

/**
 * "Hóa đơn bổ sung": the month's invoice is already sent, so new charges go on a second one. Shows the electricity /
 * water used until the move-out day when the renter has left and it was never billed.
 */
export function SupplementaryInvoiceDialog({ contractId, period }: { contractId: string; period: string }) {
  return (
    <FormDialog
      triggerLabel="Thu thêm"
      title="Tạo hóa đơn bổ sung"
      description={`${formatPeriod(period)} đã gửi hóa đơn. Khoản mới nằm ở một hóa đơn riêng, hóa đơn cũ giữ nguyên.`}
      variant="outline"
      icon={<FilePlus2 />}
    >
      {(close) => <SupplementaryForm contractId={contractId} period={period} onDone={close} />}
    </FormDialog>
  );
}

function SupplementaryForm({ contractId, period, onDone }: { contractId: string; period: string; onDone: () => void }) {
  const router = useRouter();
  const [meters, setMeters] = useState<DraftInvoiceItem[]>([]);
  const [meterError, setMeterError] = useState<string | null>(null);
  const { form, onSubmit, pending, errorOf } = useActionForm<SupplementaryInvoiceInput, { id: string }>(supplementaryInvoiceSchema, createSupplementaryInvoiceAction, {
    successMessage: "Đã tạo hóa đơn bổ sung (nháp)",
    onSuccess: (d) => {
      onDone();
      router.push(`/dashboard/invoices/${d.id}`);
    },
    defaultValues: { contractId, period, includeMeters: false, extras: [{ description: "", amount: undefined as unknown as number }] },
  });
  useEffect(() => {
    let live = true;
    void safeAction(moveOutExtraUsageAction({ contractId, period })).then((r) => {
      if (!live) return;
      if (!r.ok) return setMeterError(r.error.message);
      if (r.data.length === 0) return;
      setMeters(r.data);
      form.setValue("includeMeters", true);
      form.setValue("extras", []);
    });
    return () => {
      live = false;
    };
  }, [contractId, period, form]);
  const [extras, withMeters] = useWatch({ control: form.control, name: ["extras", "includeMeters"] });
  const total = (extras ?? []).reduce((s, x) => s + amountOf(x?.amount), 0) + (withMeters ? meters.reduce((s, m) => s + m.amount, 0) : 0);
  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-4">
      {meters.length ? (
        <div className="rounded-2xl bg-surface-muted p-4">
          <div className="flex items-start gap-2">
            <Checkbox id="su-meters" className="mt-0.5" {...form.register("includeMeters")} />
            <Label htmlFor="su-meters" className="leading-snug">
              Điện nước dùng thêm đến ngày trả phòng
            </Label>
          </div>
          <ul className="mt-2 grid gap-1 pl-7 text-[15px]">
            {meters.map((m) => (
              <li key={m.item_type} className="flex justify-between gap-3">
                <span>{m.description}</span>
                <span className="shrink-0 font-semibold tabular-nums">{formatVND(m.amount)}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {meterError ? <p className="text-[14px] text-danger-strong">Chưa tính được điện nước dùng thêm: {meterError}</p> : null}
      <ExtraLines control={form.control as unknown as Control<FieldValues>} register={form.register as unknown as UseFormRegister<FieldValues>} errorOf={errorOf} />
      {errorOf("extras") ? <p className="text-[14px] text-danger-strong">{errorOf("extras")}</p> : null}
      <p aria-live="polite" className="rounded-xl bg-surface-muted px-3.5 py-3">
        Tổng hóa đơn bổ sung: <strong className="tabular-nums">{formatVND(total)}</strong>
      </p>
      <FormActions pending={pending} submitLabel="Tạo hóa đơn nháp" onCancel={onDone} />
    </form>
  );
}
