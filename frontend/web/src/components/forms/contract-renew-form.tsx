"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { useWatch } from "react-hook-form";
import { CalendarPlus } from "lucide-react";
import { proposeAmendmentSchema, type ProposeAmendmentInput } from "@smarthost/schemas";
import { addDays, extendEndDate, formatDate, formatVND, todayVN } from "@smarthost/shared";
import type { ContractAmendment } from "@smarthost/types";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input, Textarea } from "@/components/ui/input";
import { safeAction } from "@/lib/safe-action";
import { cancelAmendmentAction, confirmPaperAmendmentAction, proposeAmendmentAction } from "@/lib/server/contract-doc-actions";
import { FormActions, FormDialog } from "./form-dialog";
import { numberValue, toastResult, useActionForm } from "./use-action-form";

export interface RenewableContract {
  id: string;
  contractNo: string;
  roomCode: string;
  endDate: string;
  rentAmount: number;
  depositAmount: number;
}

/**
 * Gia hạn = phụ lục hợp đồng (Luật Nhà ở 2023 Đ.170): the owner proposes a new end date and optionally a new rent from
 * a given day; nothing changes until the primary renter accepts in the portal or the owner records the signed paper
 * annex. With an annex still waiting, the dialog shows it and offers those two follow-ups instead.
 */
export function RenewContractDialog({ contract, pending }: { contract: RenewableContract; pending?: ContractAmendment }) {
  return (
    <FormDialog
      triggerLabel={pending ? "Phụ lục chờ duyệt" : "Gia hạn"}
      triggerAriaLabel={`${pending ? "Phụ lục gia hạn đang chờ" : "Gia hạn"} hợp đồng ${contract.contractNo} (phòng ${contract.roomCode})`}
      title={pending ? `Phụ lục gia hạn ${contract.contractNo}` : `Lập phụ lục gia hạn ${contract.contractNo}`}
      description={`Phòng ${contract.roomCode} · đang hiệu lực đến ${formatDate(contract.endDate)}`}
      variant={pending ? "soft" : "ghost"}
      triggerSize="sm"
      icon={<CalendarPlus />}
      size="sm"
    >
      {(close) => (pending ? <PendingAnnex amendment={pending} onDone={close} /> : <RenewForm contract={contract} onDone={close} />)}
    </FormDialog>
  );
}

function PendingAnnex({ amendment: a, onDone }: { amendment: ContractAmendment; onDone: () => void }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const run = (fn: () => Promise<Parameters<typeof toastResult>[0]>, msg: string) =>
    start(async () => {
      if (toastResult(await fn(), msg)) {
        onDone();
        router.refresh();
      }
    });
  return (
    <div className="grid gap-4 text-[15px]">
      <dl className="grid gap-1.5 rounded-2xl bg-surface-muted p-4">
        <div className="flex justify-between gap-3">
          <dt className="text-muted-foreground-subtle">Đến ngày</dt>
          <dd className="font-semibold tabular-nums">{formatDate(a.new_end_date)}</dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt className="text-muted-foreground-subtle">Tiền phòng</dt>
          <dd className="font-semibold tabular-nums">
            {a.new_rent_amount != null && a.rent_from ? `${formatVND(a.new_rent_amount)} từ ${formatDate(a.rent_from)}` : "Giữ nguyên"}
          </dd>
        </div>
        {a.note ? <p className="pt-1">{a.note}</p> : null}
      </dl>
      <p className="text-muted-foreground-subtle">
        Người thuê có tài khoản Homi sẽ thấy phụ lục trong cổng và tự đồng ý. Nếu đã ký phụ lục trên giấy, ghi nhận ở đây để hợp đồng được gia hạn.
      </p>
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="outline" disabled={busy} onClick={() => run(() => safeAction(cancelAmendmentAction({ amendmentId: a.id })), "Đã hủy phụ lục")}>
          Hủy phụ lục
        </Button>
        <Button type="button" loading={busy} onClick={() => run(() => safeAction(confirmPaperAmendmentAction({ amendmentId: a.id })), "Đã gia hạn theo phụ lục giấy")}>
          Người thuê đã ký bản giấy
        </Button>
      </div>
    </div>
  );
}

function RenewForm({ contract, onDone }: { contract: RenewableContract; onDone: () => void }) {
  const router = useRouter();
  const dayAfterEnd = addDays(contract.endDate, 1);
  const today = todayVN();
  const { form, onSubmit, pending, errorOf } = useActionForm<ProposeAmendmentInput, { id: string }>(proposeAmendmentSchema, proposeAmendmentAction, {
    successMessage: "Đã gửi phụ lục cho người thuê",
    onSuccess: () => {
      onDone();
      router.refresh();
    },
    defaultValues: {
      contractId: contract.id,
      newEndDate: extendEndDate(contract.endDate, 12),
      newRentAmount: contract.rentAmount,
      rentFrom: dayAfterEnd > today ? dayAfterEnd : today,
    },
  });
  const r = form.register;
  const [end, rent] = useWatch({ control: form.control, name: ["newEndDate", "newRentAmount"] });
  const rentChanged = typeof rent === "number" && !Number.isNaN(rent) && rent !== contract.rentAmount;
  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-4">
      <FormField id="rn-end" label="Ngày kết thúc mới" required error={errorOf("newEndDate")} hint={`Phải sau ${formatDate(contract.endDate)}`}>
        <Input type="date" min={contract.endDate} {...r("newEndDate")} />
      </FormField>
      <div className="-mt-2 flex flex-wrap gap-2" role="group" aria-label="Gia hạn nhanh">
        {[6, 12, 24].map((n) => {
          const value = extendEndDate(contract.endDate, n);
          return (
            <Button key={n} type="button" size="sm" variant={end === value ? "soft" : "outline"} aria-pressed={end === value} onClick={() => form.setValue("newEndDate", value, { shouldValidate: true })}>
              +{n} tháng
            </Button>
          );
        })}
      </div>
      <FormField id="rn-rent" label="Tiền phòng/tháng (đồng)" error={errorOf("newRentAmount")} hint={`Hiện tại ${formatVND(contract.rentAmount)}`}>
        <Input type="number" inputMode="numeric" step={50000} min={0} {...r("newRentAmount", numberValue)} />
      </FormField>
      {rentChanged ? (
        <FormField id="rn-from" label="Áp dụng giá mới từ ngày" error={errorOf("rentFrom")} hint="Hóa đơn của tháng có mốc này chia tiền phòng theo ngày">
          <Input type="date" min={today} {...r("rentFrom")} />
        </FormField>
      ) : null}
      <FormField id="rn-note" label="Ghi chú" error={errorOf("note")}>
        <Textarea {...r("note")} placeholder="Ví dụ: gia hạn theo đề nghị của khách" />
      </FormField>
      <p className="rounded-xl bg-info-soft px-3 py-2 text-[13px] text-info-strong">
        Hợp đồng chỉ đổi khi người thuê đồng ý phụ lục (trong cổng người thuê hoặc ký bản giấy). Tiền cọc giữ nguyên.
      </p>
      <FormActions pending={pending} submitLabel="Gửi phụ lục" onCancel={onDone} />
    </form>
  );
}
