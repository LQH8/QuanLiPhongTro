"use client";

import * as React from "react";
import { maintenanceRequestInputSchema, maintenanceUpdateSchema, type MaintenanceRequestInput } from "@smarthost/schemas";
import type { z } from "zod";
import { MAINTENANCE_CATEGORIES, MAINTENANCE_PRIORITIES, type ActionResult } from "@smarthost/types";
import { MAINTENANCE_CATEGORY_LABEL, MAINTENANCE_PRIORITY, MAINTENANCE_STATUS } from "@smarthost/shared";
import { StatusIcon } from "@/components/ui/badge";
import { IconTile } from "@/components/ui/icon-tile";
import { FormField } from "@/components/ui/form-field";
import { MAINTENANCE_CATEGORY_LOOK } from "@/components/owner/maintenance-category";
import { cn } from "@/lib/utils";
import { Input, Select, Textarea } from "@/components/ui/input";
import { safeAction } from "@/lib/safe-action";
import { updateMaintenanceAction } from "@/lib/server/owner-actions";
import { createMaintenanceRequestAction } from "@/lib/server/portal-actions";
import { FormActions, FormDialog } from "./form-dialog";
import { changedMaintenance } from "./maintenance-changes";
import { RepairPhotoPicker, uploadRepairPhotos, type RepairPhoto } from "./repair-photo-picker";
import { numberOrNull, useActionForm } from "./use-action-form";

type UpdateInput = z.input<typeof maintenanceUpdateSchema>;

/** What is stored now: the form starts from it and sends only what the user changed. */
export interface MaintenanceCurrent {
  status: string;
  assigneeId: string | null;
  assigneeName: string | null;
  costAmount: number | null;
  note: string | null;
}

interface UpdateProps {
  requestId: string;
  current: MaintenanceCurrent;
  employees: Array<{ id: string; name: string }>;
}

export function UpdateMaintenanceDialog({ requestId, current, employees }: UpdateProps) {
  return (
    <FormDialog triggerLabel="Cập nhật" title="Cập nhật yêu cầu sửa chữa" variant="outline" triggerSize="sm" icon={false} size="sm">
      {(close) => <MaintenanceUpdateForm requestId={requestId} current={current} employees={employees} onDone={close} />}
    </FormDialog>
  );
}

function MaintenanceUpdateForm({ requestId, current, employees, onDone }: UpdateProps & { onDone: () => void }) {
  // "Mới" is not a choice here: nothing is selected until the user picks the next status
  const status = current.status === "open" ? undefined : (current.status as UpdateInput["status"]);
  // the person in charge may be locked, or not readable by this role: keep them selectable so saving never drops them
  const people =
    current.assigneeId && !employees.some((e) => e.id === current.assigneeId)
      ? [{ id: current.assigneeId, name: current.assigneeName ?? "Người đang phụ trách" }, ...employees]
      : employees;
  const save = (v: UpdateInput) => safeAction(updateMaintenanceAction(changedMaintenance(v, current)));
  const { form, onSubmit, pending, errorOf } = useActionForm<UpdateInput, { id: string }>(maintenanceUpdateSchema, save, {
    successMessage: "Đã cập nhật yêu cầu",
    onSuccess: onDone,
    defaultValues: { requestId, status, assignedEmployeeId: current.assigneeId, costAmount: current.costAmount, note: current.note ?? "" },
  });
  const r = form.register;
  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-4">
      <fieldset>
        <legend className="mb-2 text-sm font-semibold text-foreground">
          Trạng thái{current.status === "open" ? <span className="font-normal text-muted-foreground-subtle"> (đang: {MAINTENANCE_STATUS.open.label})</span> : null}
        </legend>
        <div className="grid grid-cols-2 gap-2">
          {(["assigned", "in_progress", "resolved", "closed", "cancelled"] as const).map((st) => (
            <label
              key={st}
              className="motion-press flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border border-border bg-surface px-3 text-[14px] font-semibold has-checked:border-secondary has-checked:bg-secondary-soft has-checked:text-secondary-hover has-focus-visible:outline-2 has-focus-visible:outline-ring"
            >
              <input type="radio" value={st} {...r("status", { setValueAs: (v: string | null) => v || undefined })} className="sr-only" />
              <StatusIcon tone={MAINTENANCE_STATUS[st].tone} />
              {MAINTENANCE_STATUS[st].label}
            </label>
          ))}
        </div>
        {errorOf("status") ? <p className="mt-1 text-[13px] text-danger-strong">{errorOf("status")}</p> : null}
      </fieldset>
      <FormField id="m-assignee" label="Người phụ trách" error={errorOf("assignedEmployeeId")}>
        <Select
          {...r("assignedEmployeeId", {
            setValueAs: (v: string) => (v ? v : null),
            // giving a new request to someone is what "Đã phân công" means
            onChange: (e: React.ChangeEvent<HTMLSelectElement>) => {
              if (e.target.value && !form.getValues("status")) form.setValue("status", "assigned", { shouldValidate: true });
            },
          })}
        >
          <option value="">Chưa phân công</option>
          {people.map((e) => (
            <option key={e.id} value={e.id}>
              {e.name}
            </option>
          ))}
        </Select>
      </FormField>
      <FormField id="m-cost" label="Chi phí (đồng)" error={errorOf("costAmount")}>
        <Input type="number" step={1000} inputMode="numeric" {...r("costAmount", numberOrNull)} />
      </FormField>
      <FormField id="m-note" label="Ghi chú" hint="Người báo sửa chữa cũng đọc được ghi chú này" error={errorOf("note")}>
        <Textarea {...r("note")} />
      </FormField>
      <FormActions pending={pending} submitLabel="Lưu" onCancel={onDone} />
    </form>
  );
}

/** `ownerId` names the storage folder of the photos (storage RLS checks it against the room). */
export interface RepairRoom {
  id: string;
  label: string;
  ownerId: string;
}

export function CreateMaintenanceRequestDialog({ rooms }: { rooms: RepairRoom[] }) {
  return (
    <FormDialog triggerLabel="Gửi yêu cầu sửa chữa" title="Yêu cầu sửa chữa" description="Mô tả rõ sự cố để kỹ thuật viên chuẩn bị đúng dụng cụ.">
      {(close) => <MaintenanceRequestForm rooms={rooms} onDone={close} />}
    </FormDialog>
  );
}

function MaintenanceRequestForm({ rooms, onDone }: { rooms: RepairRoom[]; onDone: () => void }) {
  const [photos, setPhotos] = React.useState<RepairPhoto[]>([]);
  const uploaded = React.useRef(new Map<string, string>());
  const send = async (input: MaintenanceRequestInput): Promise<ActionResult<{ id: string }>> => {
    const ownerId = rooms.find((x) => x.id === input.roomId)?.ownerId;
    // demo: nothing is uploaded, the action itself refuses the request
    if (!photos.length || !ownerId || process.env.NEXT_PUBLIC_DATA_MODE === "demo") return safeAction(createMaintenanceRequestAction(input));
    const photoPaths = await uploadRepairPhotos(ownerId, input.roomId, photos, uploaded.current);
    if (!photoPaths) return { ok: false, error: { code: "EXTERNAL_SERVICE_ERROR", message: "Không tải được ảnh lên. Thử lại, hoặc bỏ ảnh rồi gửi." } };
    return safeAction(createMaintenanceRequestAction({ ...input, photoPaths }));
  };
  const { form, onSubmit, pending, errorOf } = useActionForm<MaintenanceRequestInput, { id: string }>(maintenanceRequestInputSchema, send, {
    successMessage: "Đã gửi yêu cầu sửa chữa",
    onSuccess: onDone,
    defaultValues: { roomId: rooms[0]?.id ?? "", category: "other", priority: "normal", photoPaths: [] },
  });
  const r = form.register;
  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-4 sm:grid-cols-2">
      {rooms.length > 1 ? (
        <FormField id="mr-room" label="Phòng" required error={errorOf("roomId")} className="sm:col-span-2">
          <Select {...r("roomId")}>
            {rooms.map((x) => (
              <option key={x.id} value={x.id}>
                {x.label}
              </option>
            ))}
          </Select>
        </FormField>
      ) : null}
      <FormField id="mr-title" label="Tiêu đề" required error={errorOf("title")} className="sm:col-span-2">
        <Input {...r("title")} placeholder="VD: Vòi nước bị rỉ" />
      </FormField>
      <fieldset className="sm:col-span-2">
        <legend className="mb-2 text-sm font-semibold text-foreground">
          Loại sự cố <span className="text-danger-strong">*</span>
        </legend>
        <div className="grid grid-cols-3 gap-2">
          {MAINTENANCE_CATEGORIES.map((c) => {
            const look = MAINTENANCE_CATEGORY_LOOK[c];
            return (
              <label
                key={c}
                className="motion-press flex min-h-20 cursor-pointer flex-col items-center justify-center gap-1.5 rounded-2xl border border-border bg-surface px-1 py-2 text-center text-[13px] font-semibold has-checked:border-secondary has-checked:bg-secondary-soft has-checked:ring-2 has-checked:ring-secondary/30 has-focus-visible:outline-2 has-focus-visible:outline-ring"
              >
                <input type="radio" value={c} {...r("category")} className="sr-only" />
                <IconTile icon={look.icon} tone={look.tone} size="sm" />
                {MAINTENANCE_CATEGORY_LABEL[c]}
              </label>
            );
          })}
        </div>
        {errorOf("category") ? <p className="mt-1 text-[13px] text-danger-strong">{errorOf("category")}</p> : null}
      </fieldset>
      <fieldset className="sm:col-span-2">
        <legend className="mb-2 text-sm font-semibold text-foreground">
          Mức độ <span className="text-danger-strong">*</span>
        </legend>
        <div className="flex flex-wrap gap-2">
          {MAINTENANCE_PRIORITIES.map((p) => (
            <label
              key={p}
              className={cn(
                "motion-press inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full border border-border bg-surface px-4 text-[14px] font-semibold has-focus-visible:outline-2 has-focus-visible:outline-ring",
                p === "urgent" || p === "high" ? "has-checked:border-danger has-checked:bg-danger-soft has-checked:text-danger-strong" : "has-checked:border-secondary has-checked:bg-secondary-soft has-checked:text-secondary-hover",
              )}
            >
              <input type="radio" value={p} {...r("priority")} className="sr-only" />
              <StatusIcon tone={MAINTENANCE_PRIORITY[p].tone} />
              {MAINTENANCE_PRIORITY[p].label}
            </label>
          ))}
        </div>
        {errorOf("priority") ? <p className="mt-1 text-[13px] text-danger-strong">{errorOf("priority")}</p> : null}
      </fieldset>
      <FormField id="mr-desc" label="Mô tả" required error={errorOf("description")} className="sm:col-span-2">
        <Textarea {...r("description")} rows={4} />
      </FormField>
      <div className="sm:col-span-2">
        <RepairPhotoPicker photos={photos} onChange={setPhotos} disabled={pending} />
      </div>
      <div className="sm:col-span-2">
        <FormActions pending={pending} submitLabel="Gửi yêu cầu" onCancel={onDone} />
      </div>
    </form>
  );
}
