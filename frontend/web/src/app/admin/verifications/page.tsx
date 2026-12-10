import { ShieldCheck } from "lucide-react";
import { formatDate, VERIFICATION_STATUS } from "@smarthost/shared";
import { Card } from "@/components/ui/card";
import { AdminTitle } from "@/components/admin/admin-ui";
import { StatusBadge } from "@/components/ui/badge";
import { DataTable } from "@/components/ui/table";
import { EmptyState } from "@/components/ui/states";
import { VerifiedBadge } from "@/components/ui/seal";
import { ReviewVerificationButtons } from "@/components/forms/operations-forms";
import { adminContext } from "@/lib/page";

export const metadata = { title: "Xác minh hồ sơ" };

export default async function AdminVerificationsPage() {
  const { ds } = await adminContext();
  const items = await ds.listOwnerVerifications();
  const pending = items.filter((v) => v.status === "pending").length;
  return (
    <>
      <AdminTitle title="Xác minh" icon={ShieldCheck} tone="amber" sub={pending ? `${pending} hồ sơ chờ duyệt` : undefined} />
      <Card>
        {items.length === 0 ? (
          <EmptyState icon={ShieldCheck} title="Không có hồ sơ chờ duyệt" />
        ) : (
          <DataTable
            caption="Hồ sơ xác minh"
            rows={items}
            rowKey={(v) => v.id}
            columns={[
              { key: "owner", header: "Chủ nhà", primary: true, cell: (v) => <span><span className="font-medium">{v.ownerName}</span><span className="block text-[13px] text-muted-foreground">{v.ownerEmail}</span></span> },
              { key: "biz", header: "Tên kinh doanh", cell: (v) => v.business_name ?? "—" },
              { key: "id", header: "CCCD", cell: (v) => (v.id_number_last4 ? <span className="whitespace-nowrap">•••• {v.id_number_last4}</span> : "—") },
              { key: "sent", header: "Ngày gửi", cell: (v) => formatDate(v.submitted_at) },
              {
                key: "status",
                header: "Trạng thái",
                cell: (v) =>
                  v.status === "approved" && v.reviewed_at ? (
                    <VerifiedBadge tone="primary" className="whitespace-normal md:whitespace-nowrap" label={`Chủ nhà đã xác minh: ${v.ownerName}, ngày ${formatDate(v.reviewed_at)}`}>
                      Đã xác minh · {formatDate(v.reviewed_at)}
                    </VerifiedBadge>
                  ) : (
                    <span>
                      <StatusBadge status={v.status} map={VERIFICATION_STATUS} />
                      {v.rejection_reason ? <span className="mt-1 block text-[13px] text-danger-strong">{v.rejection_reason}</span> : null}
                    </span>
                  ),
              },
              { key: "act", header: "", cell: (v) => (v.status === "pending" ? <ReviewVerificationButtons verificationId={v.id} /> : null) },
            ]}
          />
        )}
      </Card>
    </>
  );
}
