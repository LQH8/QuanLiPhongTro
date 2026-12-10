import { Wallet } from "lucide-react";
import { formatDateTime, formatVND, PAYMENT_METHOD_LABEL } from "@smarthost/shared";
import { Card } from "@/components/ui/card";
import { AdminTitle } from "@/components/admin/admin-ui";
import { DataTable } from "@/components/ui/table";
import { adminContext } from "@/lib/page";

export const metadata = { title: "Giao dịch" };

export default async function AdminTransactionsPage() {
  const { ds } = await adminContext();
  const payments = await ds.listPlatformPayments();
  return (
    <>
      <AdminTitle title="Giao dịch" icon={Wallet} tone="green" sub={`${payments.length} giao dịch gần nhất`} />
      <Card>
        <DataTable
          caption="Giao dịch toàn hệ thống"
          rows={payments}
          rowKey={(p) => p.id}
          columns={[
            { key: "t", header: "Thời gian", primary: true, cell: (p) => formatDateTime(p.paid_at) },
            { key: "owner", header: "Chủ nhà", cell: (p) => p.ownerName ?? "—" },
            { key: "inv", header: "Hóa đơn", cell: (p) => p.invoiceNo },
            { key: "m", header: "Hình thức", cell: (p) => PAYMENT_METHOD_LABEL[p.method] },
            { key: "a", header: "Số tiền", align: "right", cell: (p) => <span className="font-semibold tabular-nums text-success-strong">{formatVND(p.amount)}</span> },
          ]}
        />
      </Card>
    </>
  );
}
