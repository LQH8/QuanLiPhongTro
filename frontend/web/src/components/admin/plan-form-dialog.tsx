"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Pencil } from "lucide-react";
import type { z } from "zod";
import { subscriptionPlanInputSchema, type SubscriptionPlanInput } from "@smarthost/schemas";
import type { SubscriptionPlan } from "@smarthost/types";
import { FormField } from "@/components/ui/form-field";
import { Checkbox, Input, Label, Textarea } from "@/components/ui/input";
import { FormActions, FormDialog } from "@/components/forms/form-dialog";
import { numberOrNull, numberValue, unwrapDataErrors, useActionForm } from "@/components/forms/use-action-form";
import { safeAction } from "@/lib/safe-action";
import { createPlanAction, updatePlanAction } from "@/lib/server/admin-actions";

const editSchema = subscriptionPlanInputSchema.omit({ code: true });

/** SUPER_ADMIN: create a plan, or edit price / limits / AI quota of one. Server re-validates and audit-logs. */
export function PlanFormDialog({ plan }: { plan?: SubscriptionPlan }) {
  return plan ? (
    <FormDialog
      triggerLabel="Sửa gói"
      triggerAriaLabel={`Sửa gói ${plan.name}`}
      title={`Sửa gói ${plan.name}`}
      description="Giá mới áp dụng cho kỳ gia hạn tiếp theo của chủ nhà."
      variant="outline"
      triggerSize="sm"
      icon={<Pencil />}
      size="lg"
    >
      {(close) => <PlanForm plan={plan} onDone={close} />}
    </FormDialog>
  ) : (
    <FormDialog triggerLabel="Tạo gói" title="Tạo gói dịch vụ" description="Để trống giới hạn = không giới hạn." size="lg">
      {(close) => <PlanForm onDone={close} />}
    </FormDialog>
  );
}

function PlanForm({ plan, onDone }: { plan?: SubscriptionPlan; onDone: () => void }) {
  const router = useRouter();
  const [featuresText, setFeaturesText] = React.useState((plan?.features ?? []).join("\n"));
  const features = () =>
    featuresText
      .split("\n")
      .map((f) => f.trim())
      .filter(Boolean);
  const action = plan
    ? async (values: SubscriptionPlanInput) => {
        // the code is fixed after creation — never sent on edit
        const data: Partial<SubscriptionPlanInput> = { ...values, features: features() };
        delete data.code;
        return unwrapDataErrors(await safeAction(updatePlanAction({ planId: plan.id, data })));
      }
    : async (values: SubscriptionPlanInput) => safeAction(createPlanAction({ ...values, features: features() }));
  const { form, onSubmit, pending, errorOf } = useActionForm<SubscriptionPlanInput, { id: string }>(
    (plan ? editSchema : subscriptionPlanInputSchema) as unknown as z.ZodType<unknown, SubscriptionPlanInput>,
    action,
    {
      successMessage: plan ? "Đã lưu gói dịch vụ" : "Đã tạo gói dịch vụ",
      onSuccess: () => {
        onDone();
        router.refresh();
      },
      defaultValues: {
        code: plan?.code ?? "",
        name: plan?.name ?? "",
        description: plan?.description ?? "",
        priceMonthlyAmount: plan?.price_monthly_amount ?? 0,
        priceYearlyAmount: plan?.price_yearly_amount ?? 0,
        maxProperties: plan?.max_properties ?? null,
        maxRooms: plan?.max_rooms ?? null,
        maxEmployees: plan?.max_employees ?? null,
        aiMonthlyQuota: plan?.ai_monthly_quota ?? null,
        features: [],
        isActive: plan?.is_active ?? true,
        sortOrder: plan?.sort_order ?? 0,
      },
    },
  );
  const r = form.register;
  const id = plan ? `plan-${plan.id.slice(0, 8)}` : "plan-new";
  const limit = (name: "maxProperties" | "maxRooms" | "maxEmployees" | "aiMonthlyQuota", label: string) => (
    <FormField id={`${id}-${name}`} label={label} hint="Trống = không giới hạn" error={errorOf(name)}>
      <Input type="number" inputMode="numeric" min={0} {...r(name, numberOrNull)} />
    </FormField>
  );
  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-4 sm:grid-cols-2">
      <FormField id={`${id}-code`} label="Mã gói" required={!plan} hint={plan ? "Mã gói cố định sau khi tạo" : "VD: pro_plus"} error={errorOf("code")}>
        <Input {...r("code")} disabled={!!plan} autoComplete="off" />
      </FormField>
      <FormField id={`${id}-name`} label="Tên gói" required error={errorOf("name")}>
        <Input {...r("name")} />
      </FormField>
      <FormField id={`${id}-desc`} label="Mô tả ngắn" error={errorOf("description")} className="sm:col-span-2">
        <Input {...r("description")} />
      </FormField>
      <FormField id={`${id}-pm`} label="Giá tháng (VND)" required error={errorOf("priceMonthlyAmount")}>
        <Input type="number" inputMode="numeric" min={0} step={1000} {...r("priceMonthlyAmount", numberValue)} />
      </FormField>
      <FormField id={`${id}-py`} label="Giá năm (VND)" required hint="0 = không bán theo năm" error={errorOf("priceYearlyAmount")}>
        <Input type="number" inputMode="numeric" min={0} step={1000} {...r("priceYearlyAmount", numberValue)} />
      </FormField>
      {limit("maxProperties", "Số khu trọ tối đa")}
      {limit("maxRooms", "Số phòng tối đa")}
      {limit("maxEmployees", "Số nhân viên tối đa")}
      {limit("aiMonthlyQuota", "Lượt AI mỗi tháng")}
      <FormField id={`${id}-features`} label="Tính năng (mỗi dòng một ý)" error={errorOf("features")} className="sm:col-span-2">
        <Textarea rows={4} value={featuresText} onChange={(e) => setFeaturesText(e.target.value)} />
      </FormField>
      <FormField id={`${id}-sort`} label="Thứ tự hiển thị" error={errorOf("sortOrder")}>
        <Input type="number" inputMode="numeric" min={0} {...r("sortOrder", numberValue)} />
      </FormField>
      <div className="flex items-center gap-2 self-end pb-2">
        <Checkbox id={`${id}-active`} {...r("isActive")} />
        <Label htmlFor={`${id}-active`}>Đang bán (hiện trên trang bảng giá)</Label>
      </div>
      <div className="sm:col-span-2">
        <FormActions pending={pending} submitLabel={plan ? "Lưu gói" : "Tạo gói"} onCancel={onDone} />
      </div>
    </form>
  );
}
