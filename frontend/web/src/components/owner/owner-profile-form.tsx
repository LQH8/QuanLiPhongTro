"use client";

import { useRouter } from "next/navigation";
import { UserRound } from "lucide-react";
import { ownerProfileSchema, type OwnerProfileInput } from "@smarthost/schemas";
import { Input } from "@/components/ui/input";
import { FormField } from "@/components/ui/form-field";
import { FormActions, FormDialog } from "@/components/forms/form-dialog";
import { useActionForm } from "@/components/forms/use-action-form";
import { updateOwnerProfileAction } from "@/lib/server/contract-doc-actions";

export interface OwnerProfileValues {
  fullName: string;
  phone: string | null;
  address: string | null;
}

/** Name / phone / permanent address of the landlord, printed as "Bên cho thuê" (Luật Nhà ở 2023 Đ.163 k1). */
export function OwnerProfileDialog({ profile }: { profile: OwnerProfileValues }) {
  return (
    <FormDialog
      triggerLabel={profile.address ? "Sửa thông tin" : "Bổ sung địa chỉ"}
      title="Thông tin bên cho thuê"
      description="In trên văn bản hợp đồng thuê. Luật Nhà ở 2023 yêu cầu ghi họ tên và địa chỉ của các bên."
      variant={profile.address ? "outline" : "primary"}
      triggerSize="sm"
      icon={<UserRound />}
      size="md"
    >
      {(close) => <ProfileForm profile={profile} onDone={close} />}
    </FormDialog>
  );
}

function ProfileForm({ profile, onDone }: { profile: OwnerProfileValues; onDone: () => void }) {
  const router = useRouter();
  const { form, onSubmit, pending, errorOf } = useActionForm<OwnerProfileInput, { id: string }>(ownerProfileSchema, updateOwnerProfileAction, {
    successMessage: "Đã lưu thông tin bên cho thuê",
    onSuccess: () => {
      onDone();
      router.refresh();
    },
    defaultValues: { fullName: profile.fullName, phone: profile.phone ?? "", address: profile.address ?? "" },
  });
  const r = form.register;
  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-4">
      <FormField id="op-name" label="Họ và tên" required error={errorOf("fullName")}>
        <Input {...r("fullName")} autoComplete="name" />
      </FormField>
      <FormField id="op-phone" label="Số điện thoại" error={errorOf("phone")}>
        <Input {...r("phone")} type="tel" inputMode="tel" autoComplete="tel" />
      </FormField>
      <FormField id="op-address" label="Địa chỉ thường trú" required hint="Ghi như trên CCCD, ví dụ: 12 ngõ 34 Trần Duy Hưng, Trung Hòa, Hà Nội" error={errorOf("address")}>
        <Input {...r("address")} autoComplete="street-address" />
      </FormField>
      <FormActions pending={pending} submitLabel="Lưu thông tin" onCancel={onDone} />
    </form>
  );
}
