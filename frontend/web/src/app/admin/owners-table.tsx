import { Lock } from "lucide-react";
import { formatDate, VERIFICATION_STATUS } from "@smarthost/shared";
import type { OwnerAccountListItem } from "@smarthost/types";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { DataTable, type Column } from "@/components/ui/table";
import { VerifiedBadge } from "@/components/ui/seal";
import { AssignPlanButton, type PlanOption } from "@/components/admin/assign-plan";
import { LockAccountButton } from "@/components/admin/review-actions";
import { initials } from "@/lib/utils";

/** `plans` = the plans an admin may assign (owners page); without it only the lock action is shown. */
export function OwnersTable({ owners, withActions = false, plans }: { owners: OwnerAccountListItem[]; withActions?: boolean; plans?: PlanOption[] }) {
  const now = new Date().toISOString();
  const columns: Column<OwnerAccountListItem>[] = [
    {
      key: "name",
      header: "Chủ nhà",
      primary: true,
      cell: (o) => (
        <span className="flex items-center gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary-soft text-[14px] font-bold text-primary" aria-hidden>
            {initials(o.fullName)}
          </span>
          <span className="min-w-0">
            <span className="flex flex-wrap items-center gap-2 font-semibold">
              {o.fullName}
              {o.lockedAt ? (
                <Badge tone="danger">
                  <Lock aria-hidden className="size-3.5" /> Đã khóa
                </Badge>
              ) : null}
            </span>
            <span className="block text-[13px] text-muted-foreground">{o.email ?? o.phone ?? "Chưa có liên hệ"}</span>
            {o.lockedAt && o.lockedReason ? (
              <span className="block text-[13px] text-danger-strong">
                Khóa {formatDate(o.lockedAt)}: {o.lockedReason}
              </span>
            ) : null}
          </span>
        </span>
      ),
    },
    {
      key: "plan",
      header: "Gói",
      cell: (o) =>
        o.planCode ? (
          <span>
            <Badge tone="info">{o.planCode}</Badge>
            {o.planEndsAt ? (
              <span className={o.planEndsAt < now ? "block text-[13px] font-semibold text-danger-strong" : "block text-[13px] text-muted-foreground"}>
                {o.planEndsAt < now ? "Hết hạn" : "Đến"} {formatDate(o.planEndsAt)}
              </span>
            ) : null}
          </span>
        ) : (
          <Badge>Chưa có gói</Badge>
        ),
    },
    { key: "scale", header: "Quy mô", cell: (o) => <span className="tabular-nums">{`${o.propertyCount} khu · ${o.roomCount} phòng`}</span> },
    {
      key: "verify",
      header: "Xác minh",
      cell: (o) =>
        o.verificationStatus === "approved" ? (
          <VerifiedBadge tone="brand" shine={false}>Đã xác minh</VerifiedBadge>
        ) : o.verificationStatus === "none" ? (
          <Badge>Chưa gửi</Badge>
        ) : (
          <StatusBadge status={o.verificationStatus} map={VERIFICATION_STATUS} />
        ),
    },
    { key: "created", header: "Ngày tạo", hideOnMobile: true, cell: (o) => formatDate(o.createdAt) },
  ];
  if (withActions) {
    columns.push({
      key: "act",
      header: "",
      cell: (o) => (
        <span className="flex flex-wrap justify-end gap-2">
          {plans ? <AssignPlanButton ownerId={o.ownerId} ownerName={o.fullName} currentPlanId={o.planId ?? null} currentEndsAt={o.planEndsAt ?? null} plans={plans} /> : null}
          <LockAccountButton ownerId={o.ownerId} ownerName={o.fullName} locked={!!o.lockedAt} />
        </span>
      ),
    });
  }
  return <DataTable caption="Danh sách chủ nhà" rows={owners} rowKey={(o) => o.ownerId} columns={columns} />;
}
