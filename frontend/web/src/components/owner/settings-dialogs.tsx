"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FormDialog } from "@/components/forms/form-dialog";
import { toastResult } from "@/components/forms/use-action-form";
import { BankAccountForm, ServicesForm, UtilityRatesForm, type SetupRate, type SetupServiceRow } from "@/components/public/setup-forms";
import { safeAction } from "@/lib/safe-action";
import { saveBankAccountAction } from "@/lib/server/setup-actions";

/** Cài đặt reuses the first-run setup forms in dialogs, so both places save through the same actions. */
export function EditRatesDialog({ electricity, water }: { electricity: SetupRate | null; water: SetupRate | null }) {
  return (
    <FormDialog triggerLabel="Sửa giá" triggerAriaLabel="Sửa giá điện nước" title="Sửa giá điện nước" variant="secondary" triggerSize="sm" icon={<Pencil aria-hidden />} size="lg">
      {(close) => <UtilityRatesForm electricity={electricity} water={water} onSaved={close} />}
    </FormDialog>
  );
}

export function EditServicesDialog({ services }: { services: SetupServiceRow[] }) {
  return (
    <FormDialog
      triggerLabel="Sửa dịch vụ"
      title="Sửa dịch vụ hằng tháng"
      description="Muốn đổi riêng cho một phòng, mở phòng đó rồi bấm Sửa ở mục Dịch vụ."
      variant="secondary"
      triggerSize="sm"
      icon={<Pencil aria-hidden />}
      size="lg"
    >
      {(close) => <ServicesForm services={services} applyByDefault={services.length === 0} onSaved={close} />}
    </FormDialog>
  );
}

export function AddBankAccountDialog({ hasAccount }: { hasAccount: boolean }) {
  return (
    <FormDialog triggerLabel="Thêm tài khoản" title="Tài khoản nhận tiền" variant="secondary" triggerSize="sm" size="lg">
      {(close) => <BankAccountForm hasAccount={hasAccount} onSaved={close} />}
    </FormDialog>
  );
}

export function MakeDefaultAccountButton({ account }: { account: { bankBin: string; bankCode: string; bankName: string; accountNumber: string; accountName: string } }) {
  const router = useRouter();
  const [pending, start] = React.useTransition();
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      className="mt-3"
      loading={pending}
      aria-label={`Đặt ${account.bankCode} ${account.accountNumber.slice(-4)} làm mặc định`}
      onClick={() =>
        start(async () => {
          if (toastResult(await safeAction(saveBankAccountAction({ ...account, isDefault: true })), "Đã đổi tài khoản mặc định")) router.refresh();
        })
      }
    >
      Đặt làm mặc định
    </Button>
  );
}
