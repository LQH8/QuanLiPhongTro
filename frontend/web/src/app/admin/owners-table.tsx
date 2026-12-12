import { formatDate, VERIFICATION_STATUS } from "@smarthost/shared";
import type { OwnerAccountListItem } from "@smarthost/types";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { DataTable, type Column } from "@/components/ui/table";
import { VerifiedBadge } from "@/components/ui/seal";
import { LockAccountButton } from "@/components/admin/review-actions";

function initials(name: string) {
  return name.trim().split(/\s+/).slice(-2).map((w) => w[0]).join("").toLocaleUpperCase("vi-VN");
}

export function OwnersTable({ owners, withActions = false }: { owners: OwnerAccountListItem[]; withActions?: boolean }) {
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
            <span className="block font-semibold">{o.fullName}</span>
            <span className="block text-[13px] text-muted-foreground">{o.email ?? o.phone ?? "Chưa có liên hệ"}</span>
          </span>
        </span>
      ),
    },
    { key: "plan", header: "Gói", cell: (o) => (o.planCode ? <Badge tone="info">{o.planCode}</Badge> : <Badge>Chưa có gói</Badge>) },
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
  if (withActions) columns.push({ key: "act", header: "", cell: (o) => <LockAccountButton ownerName={o.fullName} /> });
  return <DataTable caption="Danh sách chủ nhà" rows={owners} rowKey={(o) => o.ownerId} columns={columns} />;
}
