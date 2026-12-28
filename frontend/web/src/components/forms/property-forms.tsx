"use client";

import { buildingInputSchema, buildingUpdateSchema, propertyInputSchema, type BuildingInput, type BuildingUpdateInput, type PropertyInput } from "@smarthost/schemas";
import { FormField } from "@/components/ui/form-field";
import { Input, Select, Textarea } from "@/components/ui/input";
import { useTransition } from "react";
import { Archive, ArchiveRestore, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { safeAction } from "@/lib/safe-action";
import { archivePropertyAction, createBuildingAction, createPropertyAction, restorePropertyAction, updateBuildingAction, updatePropertyAction } from "@/lib/server/owner-actions";
import { FormActions, FormDialog } from "./form-dialog";
import { numberValue, toastResult, unwrapDataErrors, useActionForm } from "./use-action-form";

export function CreatePropertyDialog() {
  return (
    <FormDialog triggerLabel="Thêm khu trọ" title="Thêm khu nhà trọ" description="Khu trọ gồm một hoặc nhiều tòa nhà.">
      {(close) => <PropertyForm onDone={close} />}
    </FormDialog>
  );
}

export interface PropertyEditValues {
  propertyId: string;
  name: string;
  address: string;
  ward: string | null;
  district: string | null;
  province: string;
  description: string | null;
}

export function EditPropertyDialog({ property }: { property: PropertyEditValues }) {
  return (
    <FormDialog
      triggerLabel="Sửa"
      triggerAriaLabel={`Sửa khu trọ ${property.name}`}
      title={`Sửa khu trọ ${property.name}`}
      variant="secondary"
      icon={<Pencil />}
    >
      {(close) => <PropertyForm onDone={close} edit={property} />}
    </FormDialog>
  );
}

function PropertyForm({ onDone, edit }: { onDone: () => void; edit?: PropertyEditValues }) {
  const action = edit
    ? async (values: PropertyInput) => unwrapDataErrors(await safeAction(updatePropertyAction({ propertyId: edit.propertyId, data: values })))
    : createPropertyAction;
  const { form, onSubmit, pending, errorOf } = useActionForm<PropertyInput, { id: string }>(propertyInputSchema, action, {
    successMessage: edit ? "Đã lưu khu trọ" : "Đã thêm khu trọ",
    onSuccess: onDone,
    defaultValues: edit
      ? {
          name: edit.name,
          address: edit.address,
          ward: edit.ward ?? "",
          district: edit.district ?? "",
          province: edit.province,
          description: edit.description ?? "",
        }
      : { province: "Hà Nội" },
  });
  const r = form.register;
  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-4 sm:grid-cols-2">
      <FormField id="p-name" label="Tên khu trọ" required error={errorOf("name")} className="sm:col-span-2">
        <Input {...r("name")} placeholder="VD: Nhà trọ Cầu Giấy" />
      </FormField>
      <FormField id="p-address" label="Địa chỉ" required error={errorOf("address")} className="sm:col-span-2">
        <Input {...r("address")} placeholder="Số nhà, ngõ, đường" />
      </FormField>
      <FormField id="p-ward" label="Phường/Xã" error={errorOf("ward")}>
        <Input {...r("ward")} />
      </FormField>
      <FormField id="p-district" label="Quận/Huyện" error={errorOf("district")}>
        <Input {...r("district")} />
      </FormField>
      <FormField id="p-province" label="Tỉnh/Thành phố" required error={errorOf("province")} className="sm:col-span-2">
        <Input {...r("province")} />
      </FormField>
      <FormField id="p-desc" label="Mô tả" error={errorOf("description")} className="sm:col-span-2">
        <Textarea {...r("description")} />
      </FormField>
      <div className="sm:col-span-2">
        <FormActions pending={pending} submitLabel={edit ? "Lưu thay đổi" : "Lưu khu trọ"} onCancel={onDone} />
      </div>
    </form>
  );
}

export function CreateBuildingDialog({ properties }: { properties: Array<{ id: string; name: string }> }) {
  return (
    <FormDialog triggerLabel="Thêm tòa nhà" title="Thêm tòa nhà" description="Hệ thống tự tạo các tầng theo số tầng bạn nhập.">
      {(close) => <BuildingForm properties={properties} onDone={close} />}
    </FormDialog>
  );
}

export function EditBuildingDialog({ building }: { building: BuildingUpdateInput }) {
  return (
    <FormDialog triggerLabel="Sửa" triggerAriaLabel={`Sửa ${building.name}`} title={`Sửa ${building.name}`} variant="ghost" icon={<Pencil />} size="sm">
      {(close) => <EditBuildingForm building={building} onDone={close} />}
    </FormDialog>
  );
}

function EditBuildingForm({ building, onDone }: { building: BuildingUpdateInput; onDone: () => void }) {
  const { form, onSubmit, pending, errorOf } = useActionForm<BuildingUpdateInput, { id: string }>(buildingUpdateSchema, updateBuildingAction, {
    successMessage: "Đã lưu tòa nhà",
    onSuccess: onDone,
    defaultValues: building,
  });
  const r = form.register;
  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-4">
      <FormField id="be-name" label="Tên tòa nhà" required error={errorOf("name")}>
        <Input {...r("name")} />
      </FormField>
      <FormField id="be-code" label="Mã tòa" required error={errorOf("code")} hint="Chữ, số, gạch ngang">
        <Input {...r("code")} />
      </FormField>
      <FormField id="be-floors" label="Số tầng" required error={errorOf("floorsCount")} hint="Tăng số này để thêm tầng ở trên cùng. Chỉ bớt được tầng chưa có phòng.">
        <Input type="number" min={1} max={100} inputMode="numeric" {...r("floorsCount", numberValue)} />
      </FormField>
      <FormActions pending={pending} submitLabel="Lưu tòa nhà" onCancel={onDone} />
    </form>
  );
}

function BuildingForm({ properties, onDone }: { properties: Array<{ id: string; name: string }>; onDone: () => void }) {
  const { form, onSubmit, pending, errorOf } = useActionForm<BuildingInput, { id: string }>(buildingInputSchema, createBuildingAction, {
    successMessage: "Đã thêm tòa nhà",
    onSuccess: onDone,
    defaultValues: { propertyId: properties[0]?.id ?? "", floorsCount: 1 },
  });
  const r = form.register;
  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-4 sm:grid-cols-2">
      <FormField id="b-prop" label="Khu trọ" required error={errorOf("propertyId")} className="sm:col-span-2">
        <Select {...r("propertyId")}>
          {properties.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </Select>
      </FormField>
      <FormField id="b-name" label="Tên tòa nhà" required error={errorOf("name")}>
        <Input {...r("name")} placeholder="VD: Tòa A" />
      </FormField>
      <FormField id="b-code" label="Mã tòa" required error={errorOf("code")} hint="Chữ, số, gạch ngang">
        <Input {...r("code")} placeholder="CG-A" />
      </FormField>
      <FormField id="b-floors" label="Số tầng" required error={errorOf("floorsCount")}>
        <Input type="number" min={1} max={100} inputMode="numeric" {...r("floorsCount", numberValue)} />
      </FormField>
      <div className="sm:col-span-2">
        <FormActions pending={pending} submitLabel="Lưu tòa nhà" onCancel={onDone} />
      </div>
    </form>
  );
}

export function RestorePropertyButton({ propertyId, name }: { propertyId: string; name: string }) {
  const [pending, start] = useTransition();
  return (
    <Button
      variant="secondary"
      loading={pending}
      onClick={() => start(async () => void toastResult(await safeAction(restorePropertyAction({ propertyId })), `Đã khôi phục ${name}`))}
    >
      <ArchiveRestore /> Khôi phục
    </Button>
  );
}

/** "Lưu trữ khu trọ" — hides an active property from daily screens (no delete). Confirm first. */
export function ArchivePropertyButton({ propertyId, name }: { propertyId: string; name: string }) {
  return (
    <ConfirmDialog
      trigger={
        <Button variant="ghost" className="text-muted-foreground-subtle">
          <Archive /> Lưu trữ
        </Button>
      }
      title={`Lưu trữ ${name}?`}
      description="Khu trọ sẽ chuyển sang trạng thái “Đã lưu trữ” và không hiện trong việc hằng ngày. Dữ liệu phòng, hợp đồng, hóa đơn vẫn được giữ nguyên."
      confirmLabel="Lưu trữ khu trọ"
      onConfirm={async () => toastResult(await safeAction(archivePropertyAction({ propertyId })), "Đã lưu trữ khu trọ")}
    />
  );
}
