"use client";

import { useState, useTransition } from "react";
import { maintenanceRequestInputSchema, maintenanceUpdateSchema, type MaintenanceRequestInput } from "@smarthost/schemas";
import type { z } from "zod";
import { MAINTENANCE_CATEGORY_LABEL, MAINTENANCE_PRIORITY, MAINTENANCE_STATUS } from "@smarthost/shared";
import { Check, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { FormField } from "@/components/ui/form-field";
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
      <FormField id="m-status" label="Trạng thái" required error={errorOf("status")}>
        <Select {...r("status")}>
          {(["assigned", "in_progress", "resolved", "closed", "cancelled"] as const).map((s) => (
            <option key={s} value={s}>
              {MAINTENANCE_STATUS[s].label}
            </option>
          ))}
        </Select>
      </FormField>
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
      <FormField id="mr-cat" label="Loại sự cố" required error={errorOf("category")}>
        <Select {...r("category")}>
          {Object.entries(MAINTENANCE_CATEGORY_LABEL).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </Select>
      </FormField>
      <FormField id="mr-pri" label="Mức độ" required error={errorOf("priority")}>
        <Select {...r("priority")}>
          {Object.entries(MAINTENANCE_PRIORITY).map(([k, v]) => (
            <option key={k} value={k}>
              {v.label}
            </option>
          ))}
        </Select>
      </FormField>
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
  const [pending, start] = useTransition();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  return (
    <div className="flex flex-wrap justify-end gap-2">
      <Button size="sm" loading={pending} onClick={() => start(async () => void toastResult(await reviewVerificationAction({ verificationId, decision: "approved" }), "Đã duyệt hồ sơ"))}>
        <Check /> Duyệt
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogTrigger asChild>
          <Button size="sm" variant="outline">
            <X /> Từ chối
          </Button>
        </DialogTrigger>
        <DialogContent title="Từ chối hồ sơ xác minh" description="Lý do sẽ được gửi cho chủ nhà." size="sm">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              start(async () => {
                if (toastResult(await reviewVerificationAction({ verificationId, decision: "rejected", rejectionReason: reason }), "Đã từ chối hồ sơ")) setOpen(false);
              });
            }}
          >
            <FormField id="rv-reason" label="Lý do" required>
              <Textarea value={reason} onChange={(e) => setReason(e.target.value)} />
            </FormField>
            <div className="mt-6 flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Hủy
              </Button>
              <Button type="submit" variant="destructive" loading={pending} disabled={!reason.trim()}>
                Từ chối
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
