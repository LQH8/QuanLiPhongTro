import { formatDate, VERIFICATION_STATUS } from "@smarthost/shared";
import type { OwnerAccountListItem } from "@smarthost/types";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { DataTable } from "@/components/ui/table";

export function OwnersTable({ owners }: { owners: OwnerAccountListItem[] }) {
  return (
    <DataTable
      caption="Danh sách chủ nhà"
      rows={owners}
      rowKey={(o) => o.ownerId}
      columns={[
        { key: "name", header: "Chủ nhà", primary: true, cell: (o) => <span><span className="font-medium">{o.fullName}</span><span className="block text-xs text-muted-foreground">{o.email}</span></span> },
        { key: "plan", header: "Gói", cell: (o) => (o.planCode ? <Badge tone="info">{o.planCode}</Badge> : "—") },
        { key: "scale", header: "Quy mô", cell: (o) => `${o.propertyCount} khu · ${o.roomCount} phòng` },
        { key: "verify", header: "Xác minh", cell: (o) => (o.verificationStatus === "none" ? <Badge>Chưa gửi</Badge> : <StatusBadge status={o.verificationStatus} map={VERIFICATION_STATUS} />) },
        { key: "created", header: "Ngày tạo", hideOnMobile: true, cell: (o) => formatDate(o.createdAt) },
      ]}
    />
  );
}
