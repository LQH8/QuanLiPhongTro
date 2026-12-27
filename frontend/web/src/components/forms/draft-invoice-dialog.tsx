"use client";

import { useFieldArray, useWatch } from "react-hook-form";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { draftInvoiceEditSchema, type DraftInvoiceEditInput } from "@smarthost/schemas";
import { formatVND } from "@smarthost/shared";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { updateDraftInvoiceAction } from "@/lib/server/owner-actions";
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

function DraftInvoiceForm({ invoiceId, values, onDone }: { invoiceId: string; values: DraftInvoiceValues; onDone: () => void }) {
  const { form, onSubmit, pending, errorOf } = useActionForm<DraftInvoiceEditInput, { id: string }>(draftInvoiceEditSchema, updateDraftInvoiceAction, {
    successMessage: "Đã lưu hóa đơn nháp",
    onSuccess: onDone,
    defaultValues: { invoiceId, extras: values.extras, discountAmount: values.discountAmount, discountReason: values.discountReason },
  });
  const r = form.register;
  const { fields, append, remove } = useFieldArray({ control: form.control, name: "extras" });
  const [extras, discount] = useWatch({ control: form.control, name: ["extras", "discountAmount"] });
  const subtotal = values.baseAmount + (extras ?? []).reduce((s, x) => s + amountOf(x?.amount), 0);
  const total = subtotal - amountOf(discount);
  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-4">
      <fieldset className="grid gap-3">
        <legend className="mb-2 text-[15px] font-semibold">Khoản thu thêm</legend>
        {fields.length === 0 ? <p className="text-[14px] text-muted-foreground-subtle">Ví dụ: tiền sửa khóa, dọn phòng, điện nước dùng thêm.</p> : null}
        {fields.map((f, i) => (
          <div key={f.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2 rounded-2xl border border-border p-3 sm:grid-cols-[minmax(0,1fr)_10rem_auto] sm:border-0 sm:p-0">
            <FormField id={`di-desc-${i}`} label="Nội dung" required error={errorOf(`extras.${i}.description`)} className="max-sm:col-span-2">
              <Input {...r(`extras.${i}.description`)} />
            </FormField>
            <FormField id={`di-amount-${i}`} label="Số tiền (đồng)" required error={errorOf(`extras.${i}.amount`)}>
              <Input type="number" inputMode="numeric" min={0} {...r(`extras.${i}.amount`, numberValue)} />
            </FormField>
            <Button type="button" variant="ghost" size="icon" className="mt-7" onClick={() => remove(i)} aria-label={`Bỏ khoản thu ${i + 1}`}>
              <Trash2 aria-hidden />
            </Button>
          </div>
        ))}
        {fields.length < MAX_EXTRAS ? (
          <div>
            <Button type="button" variant="outline" size="sm" onClick={() => append({ description: "", amount: undefined as unknown as number })}>
              <Plus aria-hidden /> Thêm khoản thu
            </Button>
          </div>
        ) : null}
      </fieldset>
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
