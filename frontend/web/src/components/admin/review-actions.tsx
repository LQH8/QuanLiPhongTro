"use client";

import { Check, Lock, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { toastResult } from "@/components/forms/use-action-form";
import { reviewVerificationAction } from "@/lib/server/admin-actions";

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
        onConfirm={async () => toastResult(await reviewVerificationAction({ verificationId, decision: "approved" }), "Đã duyệt hồ sơ")}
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
          toastResult(await reviewVerificationAction({ verificationId, decision: "rejected", rejectionReason: reason }), "Đã từ chối hồ sơ")
        }
      />
    </div>
  );
}

/**
 * Lock / unlock a landlord account. The confirm dialog (with a required reason) is in place, but there is no
 * server action for account locking yet — confirming changes nothing and says so. Wire to an admin action
 * (audit-logged) when the backend exists.
 */
export function LockAccountButton({ ownerName }: { ownerName: string }) {
  return (
    <ConfirmDialog
      trigger={
        <Button size="sm" variant="ghost" className="text-danger-strong hover:bg-danger-soft">
          <Lock aria-hidden /> Khóa
        </Button>
      }
      title={`Khóa tài khoản ${ownerName}?`}
      description="Chủ nhà và nhân viên của họ sẽ không đăng nhập được; người thuê vẫn xem được hóa đơn. Lý do được ghi vào nhật ký."
      reasonLabel="Lý do khóa"
      confirmLabel="Khóa tài khoản"
      onConfirm={() => {
        toast.warning("Chưa có chức năng khóa tài khoản phía máy chủ — chưa có gì thay đổi.");
      }}
    />
  );
}
