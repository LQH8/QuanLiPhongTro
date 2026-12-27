"use client";

import { useRouter } from "next/navigation";
import { myProfileSchema, type MyProfileInput } from "@smarthost/schemas";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { updateMyProfileAction } from "@/lib/server/contract-doc-actions";
import { useActionForm } from "./use-action-form";

export function MyProfileForm({ fullName, phone, email }: { fullName: string; phone: string | null; email: string | null }) {
  const router = useRouter();
  const { form, onSubmit, pending, errorOf } = useActionForm<MyProfileInput, { id: string }>(myProfileSchema, updateMyProfileAction, {
    successMessage: "Đã lưu, chủ trọ cũng thấy thông tin mới",
    onSuccess: () => router.refresh(),
    defaultValues: { fullName, phone: phone ?? "" },
  });
  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-4">
      <FormField id="mp-name" label="Họ và tên" required error={errorOf("fullName")}>
        <Input {...form.register("fullName")} autoComplete="name" />
      </FormField>
      <FormField id="mp-phone" label="Số điện thoại" required hint="Chủ trọ gọi bạn bằng số này." error={errorOf("phone")}>
        <Input {...form.register("phone")} type="tel" inputMode="tel" autoComplete="tel" />
      </FormField>
      <p className="text-[15px] [overflow-wrap:anywhere]">
        <span className="text-muted-foreground-subtle">Email đăng nhập: </span>
        {email ?? "Chưa có"}
      </p>
      <div className="flex justify-end">
        <Button type="submit" loading={pending}>
          Lưu thông tin
        </Button>
      </div>
    </form>
  );
}
