"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Pencil } from "lucide-react";
import type { RoomServicePick } from "@smarthost/schemas";
import { FormActions, FormDialog } from "@/components/forms/form-dialog";
import { ServicePicker } from "@/components/forms/room-extras";
import { toastResult } from "@/components/forms/use-action-form";
import { safeAction } from "@/lib/safe-action";
import { saveRoomServicesAction, type RoomSetupService } from "@/lib/server/room-actions";

/** Which services one room is billed for, each with an optional price of its own (blank = price list). */
export function RoomServicesDialog(props: { roomId: string; roomCode: string; services: RoomSetupService[]; current: RoomServicePick[] }) {
  return (
    <FormDialog
      triggerLabel="Sửa"
      triggerAriaLabel={`Sửa dịch vụ phòng ${props.roomCode}`}
      title={`Dịch vụ phòng ${props.roomCode}`}
      description="Áp dụng cho hóa đơn lập sau khi lưu. Hóa đơn đã lập không đổi."
      variant="ghost"
      triggerSize="sm"
      icon={<Pencil aria-hidden />}
      size="lg"
    >
      {(close) => <RoomServicesForm {...props} onDone={close} />}
    </FormDialog>
  );
}

function RoomServicesForm({ roomId, services, current, onDone }: { roomId: string; services: RoomSetupService[]; current: RoomServicePick[]; onDone: () => void }) {
  const router = useRouter();
  // a service switched off in Cài đặt is not offered here and stays attached as it was
  const [picks, setPicks] = React.useState<RoomServicePick[]>(() => current.filter((p) => services.some((s) => s.id === p.serviceId)));
  const [pending, start] = React.useTransition();
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    start(async () => {
      if (toastResult(await safeAction(saveRoomServicesAction({ roomId, services: picks })), "Đã lưu dịch vụ của phòng")) {
        router.refresh();
        onDone();
      }
    });
  };
  return (
    <form onSubmit={submit} noValidate>
      <ServicePicker services={services} value={picks} onChange={setPicks} idPrefix="room-services" />
      <FormActions pending={pending} submitLabel="Lưu dịch vụ" onCancel={onDone} />
    </form>
  );
}
