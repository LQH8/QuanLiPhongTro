"use client";

import { useRouter } from "next/navigation";
import { Lock, LockOpen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { safeAction } from "@/lib/safe-action";
import { setEmployeeLockedAction } from "@/lib/server/lifecycle-actions";
import { toastResult } from "./use-action-form";

/**
 * Khóa / mở khóa tài khoản nhân viên (OWNER). Locking needs a reason (stored + audited) and takes effect on the
 * employee's next request — every RLS helper requires an ACTIVE employment. Unlocking restores the same assignments.
 */
export function EmployeeLockButton({ employeeId, name, locked }: { employeeId: string; name: string; locked: boolean }) {
  const router = useRouter();
  if (locked) {
    return (
      <ConfirmDialog
        tone="primary"
        trigger={
          <Button variant="outline" size="sm" aria-label={`Mở khóa tài khoản ${name}`}>
            <LockOpen aria-hidden /> Mở khóa
          </Button>
        }
        title={`Mở khóa tài khoản ${name}?`}
        description="Nhân viên đăng nhập và làm việc lại được ngay, với đúng khu trọ được phân công trước đây. Thao tác được ghi nhật ký."
        confirmLabel="Mở khóa"
        onConfirm={async () => {
          const ok = toastResult(await safeAction(setEmployeeLockedAction({ employeeId, locked: false })), `Đã mở khóa ${name}`);
          if (ok) router.refresh();
          return ok;
        }}
      />
    );
  }
  return (
    <ConfirmDialog
      trigger={
        <Button variant="ghost" tone="danger" size="sm" className="text-danger-strong" aria-label={`Khóa tài khoản ${name}`}>
          <Lock aria-hidden /> Khóa
        </Button>
      }
      title={`Khóa tài khoản ${name}?`}
      description="Nhân viên mất quyền xem và thao tác mọi dữ liệu của bạn ngay ở lần truy cập tiếp theo. Việc sửa chữa họ đang giữ quay về “Chưa giao”. Dữ liệu họ đã nhập được giữ nguyên; bạn có thể mở khóa lại bất cứ lúc nào."
      confirmLabel="Khóa tài khoản"
      reasonLabel="Lý do khóa"
      minReason={3}
      onConfirm={async (reason) => {
        const ok = toastResult(await safeAction(setEmployeeLockedAction({ employeeId, locked: true, reason })), `Đã khóa tài khoản ${name}`);
        if (ok) router.refresh();
        return ok;
      }}
    />
  );
}
