import { FileText, IdCard, Lock, ShieldCheck } from "lucide-react";
import { formatDate, formatRelative, VERIFICATION_STATUS } from "@smarthost/shared";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { AdminTitle } from "@/components/admin/admin-ui";
import { IconTile } from "@/components/ui/icon-tile";
import { StatusBadge } from "@/components/ui/badge";
import { DataTable } from "@/components/ui/table";
import { EmptyState } from "@/components/ui/states";
import { VerifiedBadge } from "@/components/ui/seal";
import { Stagger } from "@/components/motion/stagger";
import { ReviewActions } from "@/components/admin/review-actions";
import { VerificationDocs } from "@/components/shared/verification-docs";
import { adminContext } from "@/lib/page";

export const metadata = { title: "Xác minh hồ sơ" };

export default async function AdminVerificationsPage() {
  const { ds } = await adminContext();
  const items = await ds.listOwnerVerifications();
  const pending = items.filter((v) => v.status === "pending");
  const done = items.filter((v) => v.status !== "pending");
  return (
    <>
      <AdminTitle title="Xác minh chủ nhà" icon={ShieldCheck} tone="amber" sub={pending.length ? `${pending.length} hồ sơ chờ duyệt` : "Không có hồ sơ chờ duyệt"} />

      {pending.length ? (
        <section aria-labelledby="pending-title" className="mb-6">
          <h2 id="pending-title" className="mb-3 font-display text-lg font-bold text-primary">
            Chờ duyệt
          </h2>
          <Stagger as="ul" className="grid gap-4 lg:grid-cols-2">
            {pending.map((v) => (
              <li key={v.id}>
                <Card accent="warning" className="h-full">
                  <div className="flex items-start gap-3 p-5 pb-3">
                    <IconTile icon={ShieldCheck} tone="amber" />
                    <div className="min-w-0 flex-1">
                      <p className="text-[17px] font-bold">{v.ownerName}</p>
                      <p className="text-[14px] text-muted-foreground-subtle">
                        {v.ownerEmail ?? "Chưa có email"} · gửi {formatRelative(v.submitted_at)}
                      </p>
                    </div>
                    <StatusBadge status={v.status} map={VERIFICATION_STATUS} />
                  </div>
                  <dl className="mx-5 grid grid-cols-2 gap-3 rounded-2xl bg-surface-muted p-4 text-[15px]">
                    <div className="min-w-0">
                      <dt className="text-[13px] text-muted-foreground-subtle">Tên kinh doanh</dt>
                      <dd className="truncate font-semibold">{v.business_name ?? "Không có"}</dd>
                    </div>
                    <div className="min-w-0">
                      <dt className="text-[13px] text-muted-foreground-subtle">Mã số thuế</dt>
                      <dd className="truncate font-semibold tabular-nums">{v.tax_code ?? "Không có"}</dd>
                    </div>
                    <div className="min-w-0">
                      <dt className="flex items-center gap-1 text-[13px] text-muted-foreground-subtle">
                        <IdCard className="size-3.5" aria-hidden /> CCCD
                      </dt>
                      <dd className="font-semibold tabular-nums tracking-wider">{v.id_number_last4 ? `•••• ${v.id_number_last4}` : "Chưa có"}</dd>
                    </div>
                    <div className="min-w-0">
                      <dt className="flex items-center gap-1 text-[13px] text-muted-foreground-subtle">
                        <FileText className="size-3.5" aria-hidden /> Giấy tờ
                      </dt>
                      <dd className="flex items-center gap-1 font-semibold">
                        {v.document_paths.length} tệp <Lock className="size-3.5 text-muted-foreground" aria-label="lưu riêng tư" />
                      </dd>
                    </div>
                  </dl>
                  <div className="px-5 pt-4">
                    <VerificationDocs verificationId={v.id} count={v.document_paths.length} />
                  </div>
                  <div className="p-5 pt-4">
                    <ReviewActions verificationId={v.id} ownerName={v.ownerName} />
                  </div>
                </Card>
              </li>
            ))}
          </Stagger>
        </section>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>
            <IconTile icon={FileText} tone="gray" size="sm" /> Đã xử lý
          </CardTitle>
        </CardHeader>
        {done.length === 0 ? (
          <EmptyState compact icon={ShieldCheck} title="Chưa có hồ sơ đã xử lý" />
        ) : (
          <DataTable
            caption="Hồ sơ đã xử lý"
            rows={done}
            rowKey={(v) => v.id}
            columns={[
              { key: "owner", header: "Chủ nhà", primary: true, cell: (v) => <span><span className="font-semibold">{v.ownerName}</span><span className="block text-[13px] text-muted-foreground">{v.ownerEmail}</span></span> },
              { key: "biz", header: "Tên kinh doanh", cell: (v) => v.business_name ?? "Không có" },
              { key: "id", header: "CCCD", cell: (v) => (v.id_number_last4 ? <span className="whitespace-nowrap tabular-nums">•••• {v.id_number_last4}</span> : "Chưa có") },
              { key: "sent", header: "Ngày gửi", hideOnMobile: true, cell: (v) => formatDate(v.submitted_at) },
              {
                key: "status",
                header: "Kết quả",
                cell: (v) =>
                  v.status === "approved" && v.reviewed_at ? (
                    <VerifiedBadge tone="brand" className="whitespace-normal md:whitespace-nowrap" label={`Chủ nhà đã xác minh: ${v.ownerName}, ngày ${formatDate(v.reviewed_at)}`}>
                      Đã xác minh · {formatDate(v.reviewed_at)}
                    </VerifiedBadge>
                  ) : (
                    <span>
                      <StatusBadge status={v.status} map={VERIFICATION_STATUS} />
                      {v.rejection_reason ? <span className="mt-1 block text-[13px] text-danger-strong">Lý do: {v.rejection_reason}</span> : null}
                    </span>
                  ),
              },
            ]}
          />
        )}
      </Card>
    </>
  );
}
