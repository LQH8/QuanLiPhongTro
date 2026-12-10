import { ScrollText } from "lucide-react";
import { formatDateTime } from "@smarthost/shared";
import { Card } from "@/components/ui/card";
import { AdminTitle } from "@/components/admin/admin-ui";
import { DataTable } from "@/components/ui/table";
import { EmptyState } from "@/components/ui/states";
import { adminContext } from "@/lib/page";

export const metadata = { title: "Nhật ký hệ thống" };

export default async function AdminAuditLogsPage() {
  const { ds } = await adminContext();
  const logs = await ds.listAuditLogs({ limit: 100 });
  return (
    <>
      <AdminTitle title="Nhật ký" icon={ScrollText} tone="gray" sub={`${logs.length} mục gần nhất`} />
      <Card>
        {logs.length === 0 ? (
          <EmptyState icon={ScrollText} title="Chưa có nhật ký" />
        ) : (
          <DataTable
            caption="Nhật ký hệ thống"
            rows={logs}
            rowKey={(l) => String(l.id)}
            columns={[
              { key: "t", header: "Thời gian", primary: true, cell: (l) => formatDateTime(l.created_at) },
              { key: "actor", header: "Người thực hiện", cell: (l) => l.actorName ?? "Hệ thống" },
              { key: "action", header: "Hành động", cell: (l) => <span className="text-[15px] font-medium">{l.action}</span> },
              { key: "entity", header: "Đối tượng", cell: (l) => <span className="text-[15px] text-muted-foreground-subtle">{l.entity_type}</span> },
            ]}
          />
        )}
      </Card>
    </>
  );
}
