"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { FireExtinguisher } from "lucide-react";
import { FIRE_SAFETY_ITEMS, type FireSafetyItemKey } from "@smarthost/shared";
import { Checkbox, Input } from "@/components/ui/input";
import { FormField } from "@/components/ui/form-field";
import { FormActions, FormDialog } from "@/components/forms/form-dialog";
import { toastResult } from "@/components/forms/use-action-form";
import { safeAction } from "@/lib/safe-action";
import { saveFireSafetyAction } from "@/lib/server/owner-actions";

interface Props {
  propertyId: string;
  name: string;
  checklist: Partial<Record<string, boolean | string>>;
  progress: { done: number; total: number; stale: boolean };
  today: string;
}

/** The landlord's own PCCC checklist for one khu trọ. */
export function FireSafetyDialog(props: Props) {
  return (
    <FormDialog
      triggerLabel={`PCCC ${props.progress.done}/${props.progress.total}`}
      triggerAriaLabel={`PCCC ${props.progress.done}/${props.progress.total} mục đạt, ${props.name}${props.progress.stale ? ", cần kiểm tra lại" : ""}`}
      title={`Tự kiểm tra PCCC: ${props.name}`}
      description="Danh sách nhắc việc để bạn tự kiểm tra, không thay cho biên bản kiểm tra của cơ quan Công an."
      variant="outline"
      icon={<FireExtinguisher />}
      size="md"
    >
      {(close) => <ChecklistForm {...props} onDone={close} />}
    </FormDialog>
  );
}

function ChecklistForm({ propertyId, checklist, today, onDone }: Props & { onDone: () => void }) {
  const router = useRouter();
  const [pending, start] = React.useTransition();
  const [items, setItems] = React.useState(
    () => Object.fromEntries(FIRE_SAFETY_ITEMS.map((i) => [i.key, checklist[i.key] === true])) as Record<FireSafetyItemKey, boolean>,
  );
  const [checkedOn, setCheckedOn] = React.useState(today);
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    start(async () => {
      const r = await safeAction(saveFireSafetyAction({ propertyId, items, checkedOn }));
      if (toastResult(r, "Đã lưu kết quả tự kiểm tra PCCC")) {
        onDone();
        router.refresh();
      }
    });
  };
  return (
    <form onSubmit={submit} noValidate className="grid gap-4">
      <fieldset className="grid gap-1">
        <legend className="mb-1 text-[15px] font-semibold">Mục đã đạt</legend>
        {FIRE_SAFETY_ITEMS.map((i) => (
          <label key={i.key} className="flex min-h-11 items-start gap-2 py-2 text-[15px]">
            <Checkbox checked={items[i.key]} onChange={(e) => setItems((s) => ({ ...s, [i.key]: e.target.checked }))} className="mt-0.5" />
            {i.label}
          </label>
        ))}
      </fieldset>
      <FormField id="fs-date" label="Ngày kiểm tra" required>
        <Input type="date" max={today} value={checkedOn} onChange={(e) => setCheckedOn(e.target.value)} />
      </FormField>
      <FormActions pending={pending} submitLabel="Lưu kết quả" onCancel={onDone} />
    </form>
  );
}
