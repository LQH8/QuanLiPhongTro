"use client";

import { useRouter } from "next/navigation";
import { Check, Lock, LockOpen, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { toastResult } from "@/components/forms/use-action-form";
import { safeAction } from "@/lib/safe-action";
import { reviewVerificationAction, setOwnerLockAction } from "@/lib/server/admin-actions";

/** Approve / reject a landlord's verification. Both go through a confirm step; rejecting needs a reason (sent to the owner). */
export function ReviewActions({ verificationId, ownerName }: { verificationId: string; ownerName: string }) {
  return (
    <div className="flex flex-wrap justify-end gap-2">
      <ConfirmDialog
        trigger={
          <Button size="md" variant="primary">
            <Check aria-hidden /> Duyệt
          </Button>
        }
        tone="primary"
        title="Duyệt hồ sơ xác minh?"
        description={`${ownerName} sẽ được gắn dấu “Chủ nhà đã xác minh” trên hồ sơ và trang phòng.`}
        confirmLabel="Duyệt hồ sơ"
        onConfirm={async () => toastResult(await safeAction(reviewVerificationAction({ verificationId, decision: "approved" })), "Đã duyệt hồ sơ")}
      />
      <ConfirmDialog
        trigger={
          <Button size="md" variant="outline">
            <X aria-hidden /> Từ chối
          </Button>
        }
        title="Từ chối hồ sơ xác minh?"
        description={`Lý do sẽ được gửi cho ${ownerName} để bổ sung giấy tờ.`}
        reasonLabel="Lý do từ chối"
        confirmLabel="Từ chối hồ sơ"
        onConfirm={async (reason) =>
          toastResult(await safeAction(reviewVerificationAction({ verificationId, decision: "rejected", rejectionReason: reason })), "Đã từ chối hồ sơ")
        }
      />
    </div>
  );
}

/**
 * Lock / unlock a landlord account (SUPER_ADMIN). A reason is required both ways; the DB function stores it on the
 * profile and writes `account.locked` / `account.unlocked` to the audit log. Locking blocks the owner and all their
 * employees from the owner side; renters keep their portal. Nothing is deleted.
 */
export function LockAccountButton({ ownerId, ownerName, locked = false }: { ownerId: string; ownerName: string; locked?: boolean }) {
  const router = useRouter();
  return locked ? (
    <ConfirmDialog
      trigger={
        <Button size="sm" variant="outline">
          <LockOpen aria-hidden /> Mở khóa
        </Button>
      }
      tone="primary"
      title={`Mở khóa tài khoản ${ownerName}?`}
      description="Chủ nhà và nhân viên đăng nhập và làm việc lại bình thường. Lý do được ghi vào nhật ký."
      reasonLabel="Lý do mở khóa"
      confirmLabel="Mở khóa"
      onConfirm={async (reason) => {
        const ok = toastResult(await safeAction(setOwnerLockAction({ ownerId, locked: false, reason })), `Đã mở khóa ${ownerName}`);
        if (ok) router.refresh();
        return ok;
      }}
    />
  ) : (
    <ConfirmDialog
      trigger={
        <Button size="sm" variant="ghost" tone="danger" className="text-danger-strong">
          <Lock aria-hidden /> Khóa
        </Button>
      }
      title={`Khóa tài khoản ${ownerName}?`}
      description="Chủ nhà và nhân viên của họ không vào được trang quản lý nữa; người thuê vẫn xem và trả hóa đơn. Không dữ liệu nào bị xóa. Lý do được ghi vào nhật ký."
      reasonLabel="Lý do khóa"
      confirmLabel="Khóa tài khoản"
      onConfirm={async (reason) => {
        const ok = toastResult(await safeAction(setOwnerLockAction({ ownerId, locked: true, reason })), `Đã khóa ${ownerName}`);
        if (ok) router.refresh();
        return ok;
      }}
    />
  );
}
