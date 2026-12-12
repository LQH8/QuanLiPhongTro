"use client";

import { maintenanceRequestInputSchema, maintenanceUpdateSchema, type MaintenanceRequestInput } from "@smarthost/schemas";
import type { z } from "zod";
import { MAINTENANCE_CATEGORIES, MAINTENANCE_PRIORITIES } from "@smarthost/types";
import { MAINTENANCE_CATEGORY_LABEL, MAINTENANCE_PRIORITY, MAINTENANCE_STATUS } from "@smarthost/shared";
import { Check, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { StatusIcon } from "@/components/ui/badge";
import { IconTile } from "@/components/ui/icon-tile";
import { FormField } from "@/components/ui/form-field";
import { MAINTENANCE_CATEGORY_LOOK } from "@/components/owner/maintenance-category";
import { cn } from "@/lib/utils";
import { Input, Select, Textarea } from "@/components/ui/input";
import { updateMaintenanceAction } from "@/lib/server/owner-actions";
import { createMaintenanceRequestAction } from "@/lib/server/portal-actions";
import { reviewVerificationAction } from "@/lib/server/admin-actions";
import { FormActions, FormDialog } from "./form-dialog";
import { numberOrNull, toastResult, useActionForm } from "./use-action-form";

type UpdateInput = z.input<typeof maintenanceUpdateSchema>;

export function UpdateMaintenanceDialog({ requestId, currentStatus, employees }: { requestId: string; currentStatus: string; employees: Array<{ id: string; name: string }> }) {
  return (
    <FormDialog triggerLabel="Cập nhật" title="Cập nhật yêu cầu sửa chữa" variant="outline" triggerSize="sm" icon={false} size="sm">
      {(close) => <MaintenanceUpdateForm requestId={requestId} currentStatus={currentStatus} employees={employees} onDone={close} />}
    </FormDialog>
  );
}

function MaintenanceUpdateForm({ requestId, currentStatus, employees, onDone }: { requestId: string; currentStatus: string; employees: Array<{ id: string; name: string }>; onDone: () => void }) {
  const next = currentStatus === "open" ? "assigned" : currentStatus === "assigned" ? "in_progress" : "resolved";
  const { form, onSubmit, pending, errorOf } = useActionForm<UpdateInput, { id: string }>(maintenanceUpdateSchema, updateMaintenanceAction, {
    successMessage: "Đã cập nhật yêu cầu",
    onSuccess: onDone,
    defaultValues: { requestId, status: next as UpdateInput["status"], assignedEmployeeId: employees[0]?.id ?? null },
  });
  const r = form.register;
  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-4">
      <fieldset>
        <legend className="mb-2 text-sm font-semibold text-foreground">
          Trạng thái <span className="text-danger-strong">*</span>
        </legend>
        <div className="grid grid-cols-2 gap-2">
          {(["assigned", "in_progress", "resolved", "closed", "cancelled"] as const).map((st) => (
            <label
              key={st}
              className="motion-press flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border border-border bg-surface px-3 text-[14px] font-semibold has-checked:border-secondary has-checked:bg-secondary-soft has-checked:text-secondary-hover has-focus-visible:outline-2 has-focus-visible:outline-ring"
            >
              <input type="radio" value={st} {...r("status")} className="sr-only" />
              <StatusIcon tone={MAINTENANCE_STATUS[st].tone} />
              {MAINTENANCE_STATUS[st].label}
            </label>
          ))}
        </div>
        {errorOf("status") ? <p className="mt-1 text-[13px] text-danger-strong">{errorOf("status")}</p> : null}
      </fieldset>
      <FormField id="m-assignee" label="Người phụ trách" error={errorOf("assignedEmployeeId")}>
        <Select {...r("assignedEmployeeId", { setValueAs: (v: string) => (v ? v : null) })}>
          <option value="">Chưa phân công</option>
          {employees.map((e) => (
            <option key={e.id} value={e.id}>
              {e.name}
            </option>
          ))}
        </Select>
      </FormField>
      <FormField id="m-cost" label="Chi phí (đồng)" error={errorOf("costAmount")}>
        <Input type="number" step={1000} inputMode="numeric" {...r("costAmount", numberOrNull)} />
      </FormField>
      <FormField id="m-note" label="Ghi chú" error={errorOf("note")}>
        <Textarea {...r("note")} />
      </FormField>
      <FormActions pending={pending} submitLabel="Lưu" onCancel={onDone} />
    </form>
  );
}

export function CreateMaintenanceRequestDialog({ rooms }: { rooms: Array<{ id: string; label: string }> }) {
  return (
    <FormDialog triggerLabel="Gửi yêu cầu sửa chữa" title="Yêu cầu sửa chữa" description="Mô tả rõ sự cố để kỹ thuật viên chuẩn bị đúng dụng cụ.">
      {(close) => <MaintenanceRequestForm rooms={rooms} onDone={close} />}
    </FormDialog>
  );
}

function MaintenanceRequestForm({ rooms, onDone }: { rooms: Array<{ id: string; label: string }>; onDone: () => void }) {
  const { form, onSubmit, pending, errorOf } = useActionForm<MaintenanceRequestInput, { id: string }>(maintenanceRequestInputSchema, createMaintenanceRequestAction, {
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
        <FormActions pending={pending} submitLabel="Gửi yêu cầu" onCancel={onDone} />
      </div>
    </form>
  );
}

export function ReviewVerificationButtons({ verificationId }: { verificationId: string }) {
  return (
    <div className="flex flex-wrap justify-end gap-2">
      <ConfirmDialog
        tone="primary"
        trigger={
          <Button size="sm">
            <Check /> Duyệt
          </Button>
        }
        title="Duyệt hồ sơ xác minh?"
        description="Chủ nhà sẽ được gắn dấu “Đã xác minh” và nhận thông báo."
        confirmLabel="Duyệt hồ sơ"
        onConfirm={async () => toastResult(await reviewVerificationAction({ verificationId, decision: "approved" }), "Đã duyệt hồ sơ")}
      />
      <ConfirmDialog
        trigger={
          <Button size="sm" variant="outline">
            <X /> Từ chối
          </Button>
        }
        title="Từ chối hồ sơ xác minh"
        description="Lý do sẽ được gửi cho chủ nhà để bổ sung giấy tờ."
        reasonLabel="Lý do từ chối"
        confirmLabel="Từ chối"
        onConfirm={async (reason) => toastResult(await reviewVerificationAction({ verificationId, decision: "rejected", rejectionReason: reason }), "Đã từ chối hồ sơ")}
      />
    </div>
  );
}
