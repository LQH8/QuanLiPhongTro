"use client";

import { useRouter } from "next/navigation";
import { Crown } from "lucide-react";
import { ownerPlanSchema, type OwnerPlanInput } from "@smarthost/schemas";
import { formatDate, formatVND } from "@smarthost/shared";
import { FormActions, FormDialog } from "@/components/forms/form-dialog";
import { numberValue, useActionForm } from "@/components/forms/use-action-form";
import { FormField } from "@/components/ui/form-field";
import { Input, Select, Textarea } from "@/components/ui/input";
import { setOwnerPlanAction } from "@/lib/server/admin-actions";

export interface PlanOption {
  id: string;
  name: string;
  priceMonthlyAmount: number;
}

interface Props {
  ownerId: string;
  ownerName: string;
  currentPlanId: string | null;
  currentEndsAt: string | null;
  plans: PlanOption[];
}

/** SUPER_ADMIN: put a landlord on a plan after they paid outside the app (no automatic subscription payment yet). */
export function AssignPlanButton(props: Props) {
  return (
    <FormDialog
      triggerLabel="Đổi gói"
      triggerAriaLabel={`Đổi gói cho ${props.ownerName}`}
      title={`Đổi gói cho ${props.ownerName}`}
      description="Gói mới có hiệu lực ngay và thay gói đang dùng. Chủ nhà nhận được thông báo; thao tác được ghi vào nhật ký."
      variant="outline"
      triggerSize="sm"
      icon={<Crown />}
      size="sm"
    >
      {(close) => <AssignPlanForm {...props} onDone={close} />}
    </FormDialog>
  );
}

function AssignPlanForm({ ownerId, currentPlanId, currentEndsAt, plans, onDone }: Props & { onDone: () => void }) {
  const router = useRouter();
  const { form, onSubmit, pending, errorOf } = useActionForm<OwnerPlanInput, { id: string }>(ownerPlanSchema, setOwnerPlanAction, {
    successMessage: "Đã đổi gói",
    onSuccess: () => {
      router.refresh();
      onDone();
    },
    defaultValues: { ownerId, planId: currentPlanId && plans.some((p) => p.id === currentPlanId) ? currentPlanId : "", months: 1, reason: "" },
  });
  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-4">
      {currentEndsAt ? <p className="text-[14px] text-muted-foreground-subtle">Gói đang dùng có hạn đến {formatDate(currentEndsAt)}.</p> : null}
      <FormField id="ap-plan" label="Gói" required error={errorOf("planId")}>
        <Select {...form.register("planId")}>
          <option value="">Chọn gói</option>
          {plans.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name} · {p.priceMonthlyAmount ? `${formatVND(p.priceMonthlyAmount)}/tháng` : "miễn phí"}
            </option>
          ))}
        </Select>
      </FormField>
      <FormField id="ap-months" label="Số tháng" required hint="Tính từ hôm nay, không cộng dồn thời gian còn lại của gói cũ" error={errorOf("months")}>
        <Input type="number" inputMode="numeric" min={1} max={36} {...form.register("months", numberValue)} />
      </FormField>
      <FormField id="ap-reason" label="Lý do" required hint="VD: Đã chuyển khoản gói Pro 6 tháng" error={errorOf("reason")}>
        <Textarea rows={2} {...form.register("reason")} />
      </FormField>
      <FormActions pending={pending} submitLabel="Đổi gói" onCancel={onDone} />
    </form>
  );
}
