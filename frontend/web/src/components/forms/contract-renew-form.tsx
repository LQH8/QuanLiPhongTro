"use client";

import { useWatch } from "react-hook-form";
import { CalendarPlus } from "lucide-react";
import { renewContractSchema, type RenewContractInput } from "@smarthost/schemas";
import { formatDate, formatVND } from "@smarthost/shared";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input, Textarea } from "@/components/ui/input";
import { renewContractAction } from "@/lib/server/lifecycle-actions";
import { FormActions, FormDialog } from "./form-dialog";
import { numberOrNull, useActionForm } from "./use-action-form";

/** end date + n months, clamped to the month's last day (31/01 + 1 month → 28/02 or 29/02). */
export function addMonthsToDate(date: string, months: number): string {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  const first = new Date(Date.UTC(y, m - 1 + months, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  first.setUTCDate(Math.min(d, last));
  return first.toISOString().slice(0, 10);
}

export interface RenewableContract {
  id: string;
  contractNo: string;
  roomCode: string;
  endDate: string;
  rentAmount: number;
  depositAmount: number;
}

/** Gia hạn hợp đồng: new end date (+6 / +12 months shortcuts), optional new rent / deposit. Same contract, audited. */
export function RenewContractDialog({ contract }: { contract: RenewableContract }) {
  return (
    <FormDialog
      triggerLabel="Gia hạn"
      triggerAriaLabel={`Gia hạn hợp đồng ${contract.contractNo} (phòng ${contract.roomCode})`}
      title={`Gia hạn hợp đồng ${contract.contractNo}`}
      description={`Phòng ${contract.roomCode} · đang hiệu lực đến ${formatDate(contract.endDate)}`}
      variant="ghost"
      triggerSize="sm"
      icon={<CalendarPlus />}
      size="sm"
    >
      {(close) => <RenewForm contract={contract} onDone={close} />}
    </FormDialog>
  );
}

function RenewForm({ contract, onDone }: { contract: RenewableContract; onDone: () => void }) {
  const { form, onSubmit, pending, errorOf } = useActionForm<RenewContractInput, { id: string }>(renewContractSchema, renewContractAction, {
    successMessage: "Đã gia hạn hợp đồng",
    onSuccess: onDone,
    defaultValues: {
      contractId: contract.id,
      newEndDate: addMonthsToDate(contract.endDate, 12),
      rentAmount: contract.rentAmount,
      depositAmount: contract.depositAmount,
    },
  });
  const r = form.register;
  const [end, rent] = useWatch({ control: form.control, name: ["newEndDate", "rentAmount"] });
  const rentChanged = typeof rent === "number" && !Number.isNaN(rent) && rent !== contract.rentAmount;
  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-4">
      <FormField id="rn-end" label="Ngày kết thúc mới" required error={errorOf("newEndDate")} hint={`Phải sau ${formatDate(contract.endDate)}`}>
        <Input type="date" min={contract.endDate} {...r("newEndDate")} />
      </FormField>
      <div className="-mt-2 flex flex-wrap gap-2" role="group" aria-label="Gia hạn nhanh">
        {[6, 12, 24].map((n) => {
          const value = addMonthsToDate(contract.endDate, n);
          return (
            <Button key={n} type="button" size="sm" variant={end === value ? "soft" : "outline"} aria-pressed={end === value} onClick={() => form.setValue("newEndDate", value, { shouldValidate: true })}>
              +{n} tháng
            </Button>
          );
        })}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField id="rn-rent" label="Tiền phòng/tháng (đồng)" error={errorOf("rentAmount")} hint={`Hiện tại ${formatVND(contract.rentAmount)}`}>
          <Input type="number" inputMode="numeric" step={50000} min={0} {...r("rentAmount", numberOrNull)} />
        </FormField>
        <FormField id="rn-deposit" label="Tiền cọc (đồng)" error={errorOf("depositAmount")} hint={`Hiện tại ${formatVND(contract.depositAmount)}`}>
          <Input type="number" inputMode="numeric" step={50000} min={0} {...r("depositAmount", numberOrNull)} />
        </FormField>
      </div>
      {rentChanged ? (
        <p className="rounded-xl bg-info-soft px-3 py-2 text-[13px] text-info-strong" aria-live="polite">
          Giá mới áp dụng cho các hóa đơn lập sau khi gia hạn; hóa đơn đã lập giữ nguyên.
        </p>
      ) : null}
      <FormField id="rn-note" label="Ghi chú" error={errorOf("note")}>
        <Textarea {...r("note")} placeholder="Ví dụ: gia hạn theo đề nghị của khách" />
      </FormField>
      <FormActions pending={pending} submitLabel="Gia hạn hợp đồng" onCancel={onDone} />
    </form>
  );
}
