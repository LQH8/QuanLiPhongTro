"use client";

import { CalendarPlus, Check, DoorOpen, X } from "lucide-react";
import { contractRequestResponseSchema, type ContractRequestResponseInput } from "@smarthost/schemas";
import { CONTRACT_REQUEST_TYPE_LABEL, formatDate } from "@smarthost/shared";
import type { ContractRequestListItem } from "@smarthost/types";
import { Card } from "@/components/ui/card";
import { FormField } from "@/components/ui/form-field";
import { Textarea } from "@/components/ui/input";
import { FormActions, FormDialog } from "@/components/forms/form-dialog";
import { useActionForm } from "@/components/forms/use-action-form";
import { respondContractRequestAction } from "@/lib/server/lifecycle-actions";

/**
 * Pending renter requests (Yêu cầu gia hạn / Báo chuyển đi) on the owner's contracts page. Accepting only records the
 * answer and notifies the renter — the owner then renews or ends the contract with the existing actions.
 */
export function ContractRequestsCard({ requests }: { requests: ContractRequestListItem[] }) {
  if (!requests.length) return null;
  return (
    <Card className="mb-5 p-4 sm:p-5" aria-labelledby="contract-requests-title">
      <h2 id="contract-requests-title" className="font-display text-[17px] font-bold text-primary">
        Yêu cầu từ người thuê <span className="ml-1 rounded-full bg-warning-soft px-2 py-0.5 text-[13px] text-warning-strong">{requests.length}</span>
      </h2>
      <ul className="mt-3 divide-y divide-border">
        {requests.map((r) => {
          const Icon = r.type === "renewal" ? CalendarPlus : DoorOpen;
          return (
            <li key={r.id} className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-info-soft text-info-strong" aria-hidden>
                <Icon className="size-5" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-semibold">
                  {CONTRACT_REQUEST_TYPE_LABEL[r.type]} · Phòng {r.roomCode}
                </p>
                <p className="text-[13px] text-muted-foreground-subtle">
                  {r.tenantName} · {r.contractNo} · mong muốn {formatDate(r.desired_date)} · hợp đồng đến {formatDate(r.contractEndDate)}
                </p>
                {r.note ? <p className="mt-1 text-[15px] text-foreground">“{r.note}”</p> : null}
              </div>
              <div className="flex gap-2">
                <RespondDialog request={r} decision="accepted" />
                <RespondDialog request={r} decision="declined" />
              </div>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

function RespondDialog({ request, decision }: { request: ContractRequestListItem; decision: "accepted" | "declined" }) {
  const accept = decision === "accepted";
  const what = `${CONTRACT_REQUEST_TYPE_LABEL[request.type].toLowerCase()} phòng ${request.roomCode}`;
  return (
    <FormDialog
      triggerLabel={accept ? "Đồng ý" : "Từ chối"}
      triggerAriaLabel={`${accept ? "Đồng ý" : "Từ chối"} yêu cầu ${what}`}
      title={accept ? "Đồng ý yêu cầu" : "Từ chối yêu cầu"}
      description={`${CONTRACT_REQUEST_TYPE_LABEL[request.type]} · ${request.tenantName} · phòng ${request.roomCode}`}
      variant={accept ? "primary" : "outline"}
      triggerSize="sm"
      icon={accept ? <Check /> : <X />}
      size="sm"
    >
      {(close) => <RespondForm request={request} decision={decision} onDone={close} />}
    </FormDialog>
  );
}

function RespondForm({ request, decision, onDone }: { request: ContractRequestListItem; decision: "accepted" | "declined"; onDone: () => void }) {
  const accept = decision === "accepted";
  const { form, onSubmit, pending, errorOf } = useActionForm<ContractRequestResponseInput, { id: string }>(contractRequestResponseSchema, respondContractRequestAction, {
    successMessage: accept ? "Đã đồng ý — người thuê sẽ nhận thông báo" : "Đã từ chối — người thuê sẽ nhận thông báo",
    onSuccess: onDone,
    defaultValues: { requestId: request.id, decision },
  });
  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-4">
      {accept ? (
        <p className="rounded-xl bg-info-soft px-3 py-2 text-[13px] text-info-strong">
          {request.type === "renewal"
            ? "Đồng ý chỉ ghi nhận câu trả lời. Sau đó bấm “Gia hạn” trên hợp đồng để đổi ngày kết thúc."
            : "Đồng ý chỉ ghi nhận câu trả lời. Khi khách trả phòng, bấm “Chấm dứt” trên hợp đồng."}
        </p>
      ) : null}
      <FormField id={`cr-note-${request.id}-${decision}`} label="Lời nhắn cho người thuê" error={errorOf("note")}>
        <Textarea {...form.register("note")} placeholder={accept ? "Ví dụ: Mình sẽ gửi hợp đồng mới trong tuần này" : "Ví dụ: Phòng đã có người đặt từ tháng sau"} />
      </FormField>
      <FormActions pending={pending} submitLabel={accept ? "Đồng ý" : "Từ chối yêu cầu"} onCancel={onDone} />
    </form>
  );
}
