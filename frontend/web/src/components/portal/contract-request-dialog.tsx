"use client";

import { CalendarPlus, DoorOpen } from "lucide-react";
import { contractRequestInputSchema, type ContractRequestInput } from "@smarthost/schemas";
import type { ContractRequestType } from "@smarthost/types";
import { addDays, CONTRACT_REQUEST_TYPE_LABEL, formatDate, todayVN } from "@smarthost/shared";
import { useWatch } from "react-hook-form";
import { FormField } from "@/components/ui/form-field";
import { Input, Textarea } from "@/components/ui/input";
import { FormActions, FormDialog } from "@/components/forms/form-dialog";
import { useActionForm } from "@/components/forms/use-action-form";
import { createContractRequestAction } from "@/lib/server/portal-actions";

const COPY: Record<ContractRequestType, { trigger: string; dateLabel: string; hint: string; note: string; success: string }> = {
  renewal: {
    trigger: "Yêu cầu gia hạn",
    dateLabel: "Muốn gia hạn đến ngày",
    hint: "Phải sau ngày hết hạn hiện tại.",
    note: "VD: Mình muốn thuê thêm 1 năm, giữ giá cũ nếu được.",
    success: "Đã gửi yêu cầu gia hạn cho chủ nhà",
  },
  move_out: {
    trigger: "Báo chuyển đi",
    dateLabel: "Ngày dự kiến trả phòng",
    hint: "Chủ nhà sẽ hẹn ngày kiểm tra phòng và quyết toán tiền cọc.",
    note: "VD: Mình chuyển công tác, trả phòng buổi sáng.",
    success: "Đã báo chủ nhà ngày bạn chuyển đi",
  },
};

/** Renter → owner request on the active contract. The DB function checks the caller lives on this contract. */
export function ContractRequestDialog({
  contractId,
  type,
  defaultDate,
  disabled,
  endDate,
  noticeDays,
}: {
  contractId: string;
  type: ContractRequestType;
  defaultDate: string;
  disabled?: boolean;
  /** move-out only: contract end + notice period, for the Điều 172 reminder */
  endDate?: string;
  noticeDays?: number;
}) {
  const copy = COPY[type];
  if (disabled) return null;
  return (
    <FormDialog
      triggerLabel={copy.trigger}
      title={CONTRACT_REQUEST_TYPE_LABEL[type]}
      description="Chủ nhà nhận thông báo ngay và trả lời trong cổng người thuê."
      variant={type === "renewal" ? "primary" : "outline"}
      icon={type === "renewal" ? <CalendarPlus /> : <DoorOpen />}
      size="sm"
    >
      {(close) => <ContractRequestForm contractId={contractId} type={type} defaultDate={defaultDate} endDate={endDate} noticeDays={noticeDays} onDone={close} />}
    </FormDialog>
  );
}

function ContractRequestForm({
  contractId,
  type,
  defaultDate,
  endDate,
  noticeDays = 30,
  onDone,
}: {
  contractId: string;
  type: ContractRequestType;
  defaultDate: string;
  endDate?: string;
  noticeDays?: number;
  onDone: () => void;
}) {
  const copy = COPY[type];
  const { form, onSubmit, pending, errorOf } = useActionForm<ContractRequestInput, { id: string }>(contractRequestInputSchema, createContractRequestAction, {
    successMessage: copy.success,
    onSuccess: onDone,
    defaultValues: { contractId, type, desiredDate: defaultDate, note: "" },
  });
  const r = form.register;
  const desired = useWatch({ control: form.control, name: "desiredDate" });
  const earliest = addDays(todayVN(), noticeDays);
  // leaving before the contract ends with less notice than agreed: Luật Nhà ở 2023 Đ.172 k4
  const shortNotice = type === "move_out" && !!endDate && !!desired && desired < endDate && desired < earliest;
  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-4">
      <input type="hidden" {...r("contractId")} />
      <input type="hidden" {...r("type")} />
      <FormField id={`cr-date-${type}`} label={copy.dateLabel} required hint={copy.hint} error={errorOf("desiredDate")}>
        <Input type="date" {...r("desiredDate")} />
      </FormField>
      {shortNotice ? (
        <p role="note" className="rounded-xl bg-warning-soft px-3 py-2.5 text-[14px]">
          Hợp đồng còn hiệu lực đến {formatDate(endDate!)} và cần báo trước {noticeDays} ngày (sớm nhất {formatDate(earliest)}). Trả phòng sớm hơn
          cần chủ nhà đồng ý, nếu không có thể bị coi là đơn phương chấm dứt trái quy định (Luật Nhà ở 2023 Điều 172) và ảnh hưởng tới tiền cọc.
        </p>
      ) : null}
      <FormField id={`cr-note-${type}`} label="Lời nhắn cho chủ nhà" error={errorOf("note")}>
        <Textarea rows={3} maxLength={1000} placeholder={copy.note} {...r("note")} />
      </FormField>
      <FormActions pending={pending} submitLabel="Gửi yêu cầu" onCancel={onDone} />
    </form>
  );
}
