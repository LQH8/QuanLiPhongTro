"use client";

import * as React from "react";
import { Plus, Trash2 } from "lucide-react";
import { expenseInputSchema, voidExpenseSchema, type ExpenseInput } from "@smarthost/schemas";
import { EXPENSE_CATEGORY_LABEL, todayVN } from "@smarthost/shared";
import { EXPENSE_CATEGORIES } from "@smarthost/types";
import { FormActions, FormDialog } from "@/components/forms/form-dialog";
import { numberValue, useActionForm } from "@/components/forms/use-action-form";
import { FormField } from "@/components/ui/form-field";
import { Input, Select } from "@/components/ui/input";
import { recordExpenseAction, voidExpenseAction } from "@/lib/server/expense-actions";

type PropertyOption = { id: string; name: string };

export function ExpenseDialog({ properties }: { properties: PropertyOption[] }) {
  return (
    <FormDialog triggerLabel="Ghi chi phí" title="Ghi chi phí" description="Tiền bạn đã chi để vận hành nhà trọ. Người thuê không thấy phần này." icon={<Plus />}>
      {(close) => <ExpenseForm properties={properties} onDone={close} />}
    </FormDialog>
  );
}

function ExpenseForm({ properties, onDone }: { properties: PropertyOption[]; onDone: () => void }) {
  const [id] = React.useState(() => crypto.randomUUID()); // one form = one cost, however often it is sent
  const { form, onSubmit, pending, errorOf } = useActionForm<ExpenseInput, { id: string }>(expenseInputSchema, recordExpenseAction, {
    successMessage: "Đã ghi chi phí",
    onSuccess: onDone,
    defaultValues: { id, propertyId: properties.length === 1 ? properties[0]!.id : null, category: "utilities", amount: undefined as unknown as number, spentOn: todayVN(), note: "" },
  });
  const r = form.register;
  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField id="ex-category" label="Loại chi phí" required error={errorOf("category")}>
          <Select {...r("category")}>
            {EXPENSE_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {EXPENSE_CATEGORY_LABEL[c]}
              </option>
            ))}
          </Select>
        </FormField>
        <FormField id="ex-amount" label="Số tiền (đồng)" required error={errorOf("amount")}>
          <Input type="number" inputMode="numeric" min={0} {...r("amount", numberValue)} />
        </FormField>
        <FormField id="ex-date" label="Ngày chi" required error={errorOf("spentOn")}>
          <Input type="date" max={todayVN()} {...r("spentOn")} />
        </FormField>
        <FormField id="ex-property" label="Khu trọ" error={errorOf("propertyId")}>
          <Select {...r("propertyId", { setValueAs: (v: unknown) => (v ? v : null) })}>
            <option value="">Dùng chung mọi khu</option>
            {properties.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Select>
        </FormField>
      </div>
      <FormField id="ex-note" label="Ghi chú" hint="Tiền sửa chữa đã nhập ở mục Sửa chữa được tính sẵn, không cần ghi lại." error={errorOf("note")}>
        <Input {...r("note")} maxLength={300} placeholder="VD: hóa đơn điện tháng 12" />
      </FormField>
      <FormActions pending={pending} submitLabel="Ghi chi phí" onCancel={onDone} />
    </form>
  );
}

export function VoidExpenseDialog({ expenseId, label }: { expenseId: string; label: string }) {
  return (
    <FormDialog
      triggerLabel="Xóa"
      triggerAriaLabel={`Xóa chi phí ${label}`}
      title="Xóa chi phí"
      description={`${label}. Khoản này sẽ không còn tính vào lãi lỗ.`}
      size="sm"
      variant="ghost"
      triggerSize="sm"
      icon={<Trash2 />}
    >
      {(close) => <VoidExpenseForm expenseId={expenseId} onDone={close} />}
    </FormDialog>
  );
}

function VoidExpenseForm({ expenseId, onDone }: { expenseId: string; onDone: () => void }) {
  const { form, onSubmit, pending, errorOf } = useActionForm<{ expenseId: string; reason: string }, { id: string }>(voidExpenseSchema, voidExpenseAction, {
    successMessage: "Đã xóa chi phí",
    onSuccess: onDone,
    defaultValues: { expenseId, reason: "" },
  });
  return (
    <form onSubmit={onSubmit} noValidate>
      <FormField id="ex-reason" label="Lý do xóa" required error={errorOf("reason")}>
        <Input {...form.register("reason")} placeholder="VD: nhập nhầm số tiền" />
      </FormField>
      <FormActions pending={pending} submitLabel="Xóa chi phí" onCancel={onDone} />
    </form>
  );
}
