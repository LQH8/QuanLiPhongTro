import { Package } from "lucide-react";
import { formatVND } from "@smarthost/shared";
import { Card } from "@/components/ui/card";
import { AdminTitle } from "@/components/admin/admin-ui";
import { Badge } from "@/components/ui/badge";
import { DataTable } from "@/components/ui/table";
import { adminContext } from "@/lib/page";

export const metadata = { title: "Gói dịch vụ" };

const lim = (v: number | null) => (v === null ? "Không giới hạn" : v.toLocaleString("vi-VN"));

export default async function AdminPlansPage() {
  const { ds } = await adminContext();
  const plans = await ds.listSubscriptionPlans();
  return (
    <>
      <AdminTitle title="Gói dịch vụ" icon={Package} tone="blue" />
      <Card>
        <DataTable
          caption="Gói dịch vụ"
          rows={plans}
          rowKey={(p) => p.id}
          columns={[
            { key: "name", header: "Gói", primary: true, cell: (p) => <span className="font-semibold">{p.name}</span> },
            { key: "m", header: "Giá tháng", align: "right", cell: (p) => formatVND(p.price_monthly_amount) },
            { key: "y", header: "Giá năm", align: "right", cell: (p) => formatVND(p.price_yearly_amount) },
            { key: "rooms", header: "Phòng", cell: (p) => lim(p.max_rooms) },
            { key: "emp", header: "Nhân viên", cell: (p) => lim(p.max_employees) },
            { key: "ai", header: "AI/tháng", cell: (p) => lim(p.ai_monthly_quota) },
            { key: "on", header: "Trạng thái", cell: (p) => <Badge tone={p.is_active ? "success" : "neutral"}>{p.is_active ? "Đang bán" : "Ngừng bán"}</Badge> },
          ]}
        />
      </Card>
    </>
  );
}
