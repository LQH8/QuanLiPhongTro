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
      <AdminTitle title="Nhật ký" icon={ScrollText} tone="gray" sub={`${logs.length} mục gần nhất · chỉ đọc, không sửa được`} />
      <Card>
        {logs.length === 0 ? (
          <EmptyState icon={ScrollText} title="Chưa có nhật ký" description="Thao tác quan trọng (duyệt hồ sơ, đảo giao dịch, hủy hóa đơn) sẽ được ghi ở đây." />
        ) : (
          <DataTable
            caption="Nhật ký hệ thống"
            rows={logs}
            rowKey={(l) => String(l.id)}
            columns={[
              { key: "t", header: "Thời gian", primary: true, cell: (l) => formatDateTime(l.created_at) },
              { key: "actor", header: "Người thực hiện", cell: (l) => (l.actorName ? <span className="font-semibold">{l.actorName}</span> : <span className="text-muted-foreground-subtle">Hệ thống</span>) },
              { key: "action", header: "Hành động", cell: (l) => <code className="rounded-lg bg-surface-muted px-2 py-1 text-[13px] font-semibold text-primary">{l.action}</code> },
              { key: "entity", header: "Đối tượng", cell: (l) => <span className="text-[15px] text-muted-foreground-subtle">{l.entity_type}</span> },
            ]}
          />
        )}
      </Card>
    </>
  );
}
