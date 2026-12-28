"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Settings2 } from "lucide-react";
import { propertyListingSchema, type PropertyListingInput } from "@smarthost/schemas";
import type { ViewingStatus } from "@smarthost/types";
import { FormActions, FormDialog } from "@/components/forms/form-dialog";
import { toastResult, useActionForm } from "@/components/forms/use-action-form";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Checkbox, Input, Textarea } from "@/components/ui/input";
import { safeAction } from "@/lib/safe-action";
import { savePropertyListingAction, updateViewingStatusAction } from "@/lib/server/vacancy-actions";

interface Listing {
  propertyId: string;
  name: string;
  active: boolean;
  phone: string;
  intro: string;
}

export function ListingDialog({ listing, exists }: { listing: Listing; exists: boolean }) {
  return (
    <FormDialog
      triggerLabel={exists ? "Sửa link" : "Mở link"}
      triggerAriaLabel={`${exists ? "Sửa" : "Mở"} link phòng trống ${listing.name}`}
      title={`Link phòng trống: ${listing.name}`}
      description="Ai có link đều xem được địa chỉ, giá và phòng đang trống. Thông tin khách đang thuê không hiển thị."
      variant={exists ? "outline" : "primary"}
      icon={<Settings2 />}
      size="md"
    >
      {(close) => <ListingForm listing={listing} exists={exists} onDone={close} />}
    </FormDialog>
  );
}

function ListingForm({ listing, exists, onDone }: { listing: Listing; exists: boolean; onDone: () => void }) {
  const router = useRouter();
  const { form, onSubmit, pending, errorOf } = useActionForm<PropertyListingInput, { slug: string }>(propertyListingSchema, savePropertyListingAction, {
    successMessage: "Đã lưu link phòng trống",
    onSuccess: () => {
      onDone();
      router.refresh();
    },
    defaultValues: { propertyId: listing.propertyId, active: exists ? listing.active : true, phone: listing.phone, intro: listing.intro },
  });
  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-4">
      <label className="flex items-start gap-2 text-[15px] font-semibold">
        <Checkbox {...form.register("active")} className="mt-0.5" /> Cho phép người có link xem phòng trống
      </label>
      <FormField id="pl-phone" label="Số điện thoại hiển thị" required error={errorOf("phone")}>
        <Input {...form.register("phone")} type="tel" inputMode="tel" autoComplete="tel" />
      </FormField>
      <FormField id="pl-intro" label="Giới thiệu ngắn" hint="Ví dụ: gần trường, có chỗ để xe, giờ giấc tự do" error={errorOf("intro")}>
        <Textarea {...form.register("intro")} rows={3} maxLength={500} />
      </FormField>
      <FormActions pending={pending} submitLabel="Lưu link" onCancel={onDone} />
    </form>
  );
}

const NEXT: Record<ViewingStatus, Array<{ to: ViewingStatus; label: string }>> = {
  new: [{ to: "confirmed", label: "Đã chốt giờ" }, { to: "cancelled", label: "Hủy" }],
  confirmed: [{ to: "done", label: "Đã xem" }, { to: "cancelled", label: "Hủy" }],
  done: [],
  cancelled: [],
};

export function ViewingStatusButtons({ id, status, visitor }: { id: string; status: ViewingStatus; visitor: string }) {
  const router = useRouter();
  const [pending, start] = React.useTransition();
  return (
    <div className="flex flex-wrap gap-2">
      {NEXT[status].map((n) => (
        <Button
          key={n.to}
          type="button"
          size="sm"
          variant={n.to === "cancelled" ? "ghost" : "soft"}
          disabled={pending}
          aria-label={`${n.label}: lịch hẹn của ${visitor}`}
          onClick={() =>
            start(async () => {
              if (toastResult(await safeAction(updateViewingStatusAction({ id, status: n.to })), "Đã cập nhật lịch hẹn")) router.refresh();
            })
          }
        >
          {n.label}
        </Button>
      ))}
    </div>
  );
}
