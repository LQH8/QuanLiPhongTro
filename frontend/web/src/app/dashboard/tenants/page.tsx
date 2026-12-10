import Link from "next/link";
import { Users } from "lucide-react";
import { can, formatVND } from "@smarthost/shared";
import { Card } from "@/components/ui/card";
import { Avatar } from "@/components/ui/avatar";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState } from "@/components/ui/states";
import { Badge } from "@/components/ui/badge";
import { Pagination, paginate } from "@/components/ui/pagination";
import { CreateTenantDialog } from "@/components/forms/people-forms";
import { FilterBar } from "@/components/shared/filter-bar";
import { ContactButtons } from "@/components/owner/contact-buttons";
import { FilterChips } from "@/components/owner/filter-chips";
import { ownerContext, sp, type SearchParams } from "@/lib/page";

export const metadata = { title: "Người thuê" };

export default async function TenantsPage({ searchParams }: { searchParams: SearchParams }) {
  const { user, ds, ownerId } = await ownerContext("tenant.view");
  const params = await searchParams;
  const q = sp(params, "q");
  const status = sp(params, "status") === "inactive" ? "inactive" : sp(params, "status") === "active" ? "active" : undefined;
  const tenants = await ds.listTenants(ownerId, { search: q, status });
  const page = paginate(tenants, sp(params, "page"));
  const createBtn = can(user.roles, "tenant.manage") ? <CreateTenantDialog /> : null;
  const href = (s?: string) => {
    const p = new URLSearchParams();
    if (q) p.set("q", q);
    if (s) p.set("status", s);
    const str = p.toString();
    return str ? `/dashboard/tenants?${str}` : "/dashboard/tenants";
  };
  return (
    <>
      <PageHeader title="Khách thuê" actions={createBtn} />
      <FilterChips
        label="Lọc khách thuê"
        className="mb-4"
        items={[
          { href: href(), label: "Tất cả", active: !status },
          { href: href("active"), label: "Đang thuê", active: status === "active" },
          { href: href("inactive"), label: "Đã chuyển đi", active: status === "inactive" },
        ]}
      />
      <Card>
        <FilterBar
          action="/dashboard/tenants"
          search={{ name: "q", placeholder: "Tìm tên, số điện thoại…", defaultValue: q }}
          extra={status ? <input type="hidden" name="status" value={status} /> : null}
        />
        {tenants.length === 0 ? (
          <EmptyState icon={Users} title="Chưa có khách thuê" action={createBtn} />
        ) : (
          <>
            <ul className="divide-y divide-border px-2 py-1" aria-label="Danh sách khách thuê">
              {page.items.map((t) => (
                <li key={t.id} className="flex flex-col gap-3 px-3 py-3.5 sm:flex-row sm:items-center">
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <Avatar name={t.full_name} className="size-11 text-[15px]" />
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span className="truncate text-[17px] font-semibold">{t.full_name}</span>
                        {t.activeContractId ? <Badge tone="success">Đang thuê</Badge> : <Badge>Không có hợp đồng</Badge>}
                      </p>
                      <p className="text-[15px] text-muted-foreground-subtle">
                        <span className="tabular-nums">{t.phone}</span>
                        {t.roomCode ? ` · Phòng ${t.roomCode}` : ""}
                        {t.id_number_last4 ? <span className="hidden md:inline"> · CCCD •••• {t.id_number_last4}</span> : null}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-3 sm:justify-end">
                    {t.outstandingAmount ? (
                      <span className="text-right">
                        <span className="block text-[13px] text-muted-foreground-subtle">Còn nợ</span>
                        <span className="font-semibold tabular-nums text-danger-strong">{formatVND(t.outstandingAmount)}</span>
                      </span>
                    ) : null}
                    <div className="flex items-center gap-2">
                      <ContactButtons phone={t.phone} name={t.full_name} />
                      {t.activeContractId ? (
                        <Link href="/dashboard/contracts" className="hidden min-h-10 items-center rounded-lg px-3 text-sm font-semibold text-secondary hover:bg-surface-muted lg:inline-flex">
                          Hợp đồng
                        </Link>
                      ) : null}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
            <Pagination {...page} basePath="/dashboard/tenants" params={{ q, status }} />
          </>
        )}
      </Card>
    </>
  );
}
