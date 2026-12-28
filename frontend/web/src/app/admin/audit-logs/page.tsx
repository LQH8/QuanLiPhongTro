import Link from "next/link";
import { ScrollText } from "lucide-react";
import { auditActionLabel, formatDateTime } from "@smarthost/shared";
import type { AuditLogListItem } from "@smarthost/types";
import { AdminTitle } from "@/components/admin/admin-ui";
import { FilterChips } from "@/components/owner/filter-chips";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/states";
import { DataTable } from "@/components/ui/table";
import { adminContext, sp, type SearchParams } from "@/lib/page";

export const metadata = { title: "Nhật ký hệ thống" };

const PATH = "/admin/audit-logs";
const KIND: Record<AuditLogListItem["actorKind"], string> = { system: "Tự động", admin: "Quản trị Homi", owner: "Chủ nhà", employee: "Nhân viên của chủ nhà", renter: "Người thuê" };

/** Which kind of change, by whom, on whose account. The content of landlords' records is not available here (admin_audit_logs). */
export default async function AdminAuditLogsPage({ searchParams }: { searchParams: SearchParams }) {
  const { ds } = await adminContext();
  const params = await searchParams;
  const all = sp(params, "scope") === "all";
  const beforeParam = Number(sp(params, "before"));
  const before = Number.isSafeInteger(beforeParam) && beforeParam > 0 ? beforeParam : undefined;
  const page = await ds.listAuditLogs({ limit: 100, before, platformOnly: !all });
  const href = (scope: boolean, b?: number) => {
    const s = new URLSearchParams();
    if (scope) s.set("scope", "all");
    if (b) s.set("before", String(b));
    return s.size ? `${PATH}?${s}` : PATH;
  };
  return (
    <>
      <AdminTitle title="Nhật ký" icon={ScrollText} tone="gray" sub="Chỉ đọc, không sửa được. Không hiện nội dung hóa đơn, hợp đồng hay thông tin người thuê." />
      <FilterChips
        label="Lọc nhật ký"
        className="mb-4"
        items={[
          { href: href(false), label: "Việc của quản trị", active: !all },
          { href: href(true), label: "Mọi thay đổi", active: all },
        ]}
      />
      <Card>
        {page.items.length === 0 ? (
          <EmptyState
            icon={ScrollText}
            title={before ? "Không còn mục cũ hơn" : "Chưa có nhật ký"}
            description={all ? undefined : "Duyệt hồ sơ, khóa tài khoản, gán gói và sửa bảng giá sẽ được ghi ở đây."}
          />
        ) : (
          <DataTable
            caption="Nhật ký hệ thống"
            rows={page.items}
            rowKey={(l) => String(l.id)}
            columns={[
              {
                key: "action",
                header: "Việc đã làm",
                primary: true,
                cell: (l) => (
                  <span>
                    <span className="font-semibold">
                      {auditActionLabel(l.action)}
                      {l.planCode ? ` (${l.planCode})` : ""}
                    </span>
                    {l.reason ? <span className="block text-[13px] text-muted-foreground-subtle [overflow-wrap:anywhere]">Lý do: {l.reason}</span> : null}
                  </span>
                ),
              },
              { key: "owner", header: "Tài khoản chủ nhà", cell: (l) => l.ownerName ?? "Toàn hệ thống" },
              {
                key: "actor",
                header: "Người thực hiện",
                cell: (l) => (
                  <span>
                    {l.actorName ? <span className="block font-semibold">{l.actorName}</span> : null}
                    <span className="block text-[13px] text-muted-foreground-subtle">{KIND[l.actorKind]}</span>
                  </span>
                ),
              },
              { key: "t", header: "Thời gian", cell: (l) => <span className="whitespace-nowrap tabular-nums">{formatDateTime(l.createdAt)}</span> },
            ]}
          />
        )}
      </Card>
      {before || page.nextBefore ? (
        <div className="mt-4 flex justify-center gap-2">
          {before ? (
            <Link href={href(all)} className={buttonVariants({ variant: "ghost" })}>
              Về mới nhất
            </Link>
          ) : null}
          {page.nextBefore ? (
            <Link href={href(all, page.nextBefore)} className={buttonVariants({ variant: "secondary" })}>
              Xem cũ hơn
            </Link>
          ) : null}
        </div>
      ) : null}
    </>
  );
}
