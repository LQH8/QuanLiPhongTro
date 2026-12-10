"use client";

import { useWatch } from "react-hook-form";
import { roomInputSchema, type RoomInput } from "@smarthost/schemas";
import { ROOM_STATUS } from "@smarthost/shared";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input, Select, Textarea } from "@/components/ui/input";
import { createRoomAction, updateRoomStatusAction } from "@/lib/server/owner-actions";
import { FormActions, FormDialog } from "./form-dialog";
import { numberOrNull, numberValue, toastResult, useActionForm } from "./use-action-form";
import { useTransition } from "react";

export interface BuildingOption {
  id: string;
  name: string;
  propertyName: string;
  floors: Array<{ id: string; name: string }>;
}

export function CreateRoomDialog({ buildings }: { buildings: BuildingOption[] }) {
  return (
    <FormDialog triggerLabel="Thêm phòng" title="Thêm phòng" size="lg">
      {(close) => <RoomForm buildings={buildings} onDone={close} />}
    </FormDialog>
  );
}

function RoomForm({ buildings, onDone }: { buildings: BuildingOption[]; onDone: () => void }) {
  const { form, onSubmit, pending, errorOf } = useActionForm<RoomInput, { id: string }>(roomInputSchema, createRoomAction, {
    successMessage: "Đã thêm phòng",
    onSuccess: onDone,
    defaultValues: { buildingId: buildings[0]?.id ?? "", floorId: buildings[0]?.floors[0]?.id ?? null, maxOccupants: 2, amenities: [], baseRentAmount: 3_000_000, depositAmount: 3_000_000 },
  });
  const r = form.register;
  const buildingId = useWatch({ control: form.control, name: "buildingId" });
  const floors = buildings.find((b) => b.id === buildingId)?.floors ?? [];
  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-4 sm:grid-cols-2">
      <FormField id="r-building" label="Tòa nhà" required error={errorOf("buildingId")}>
        <Select {...r("buildingId")}>
          {buildings.map((b) => (
            <option key={b.id} value={b.id}>
              {b.propertyName} · {b.name}
            </option>
          ))}
        </Select>
      </FormField>
      <FormField id="r-floor" label="Tầng" error={errorOf("floorId")}>
        <Select {...r("floorId", { setValueAs: (v: string) => (v ? v : null) })}>
          <option value="">Không chọn</option>
          {floors.map((f) => (
            <option key={f.id} value={f.id}>
              {f.name}
            </option>
          ))}
        </Select>
      </FormField>
      <FormField id="r-code" label="Mã phòng" required error={errorOf("code")}>
        <Input {...r("code")} placeholder="A101" />
      </FormField>
      <FormField id="r-area" label="Diện tích (m²)" error={errorOf("areaM2")}>
        <Input type="number" step="0.5" inputMode="decimal" {...r("areaM2", numberOrNull)} />
      </FormField>
      <FormField id="r-rent" label="Giá thuê (đồng/tháng)" required error={errorOf("baseRentAmount")}>
        <Input type="number" step={50000} inputMode="numeric" {...r("baseRentAmount", numberValue)} />
      </FormField>
      <FormField id="r-deposit" label="Tiền cọc (đồng)" required error={errorOf("depositAmount")}>
        <Input type="number" step={50000} inputMode="numeric" {...r("depositAmount", numberValue)} />
      </FormField>
      <FormField id="r-max" label="Số người tối đa" required error={errorOf("maxOccupants")}>
        <Input type="number" min={1} max={20} inputMode="numeric" {...r("maxOccupants", numberValue)} />
      </FormField>
      <FormField id="r-amen" label="Tiện nghi" hint="Phân cách bằng dấu phẩy" error={errorOf("amenities")}>
        <Input
          {...r("amenities", { setValueAs: (v: unknown) => (Array.isArray(v) ? v : String(v ?? "").split(",").map((s) => s.trim()).filter(Boolean)) })}
          placeholder="Điều hòa, Nóng lạnh, Ban công"
        />
      </FormField>
      <FormField id="r-desc" label="Mô tả" error={errorOf("description")} className="sm:col-span-2">
        <Textarea {...r("description")} />
      </FormField>
      <div className="sm:col-span-2">
        <FormActions pending={pending} submitLabel="Lưu phòng" onCancel={onDone} />
      </div>
    </form>
  );
}

/** Owner-side room status change (occupied is only set by contract activation). */
export function RoomStatusControl({ roomId, current }: { roomId: string; current: string }) {
  const [pending, start] = useTransition();
  const options = (["vacant", "reserved", "maintenance"] as const).filter((s) => s !== current);
  if (current === "occupied") return null;
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((status) => (
        <Button
          key={status}
          variant="outline"
          size="sm"
          loading={pending}
          onClick={() => start(async () => void toastResult(await updateRoomStatusAction({ roomId, status }), "Đã cập nhật trạng thái phòng"))}
        >
          Chuyển sang “{ROOM_STATUS[status].label}”
        </Button>
      ))}
    </div>
  );
}
