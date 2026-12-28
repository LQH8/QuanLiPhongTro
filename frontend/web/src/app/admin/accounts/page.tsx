import { ShieldCheck, UserRound, Users, Wrench, Building2, ClipboardList } from "lucide-react";
import { formatDate, ROLE_LABEL, type StatusMeta } from "@smarthost/shared";
import type { AppRole, EmployeeAccountListItem } from "@smarthost/types";
import { FilterChips } from "@/components/owner/filter-chips";
import { StatusBadge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/states";
import { DataTable } from "@/components/ui/table";
import { Card } from "@/components/ui/card";
import { IconTile, type TileTone } from "@/components/ui/icon-tile";
import { Stagger } from "@/components/motion/stagger";
import { AdminTitle } from "@/components/admin/admin-ui";
import { OwnersTable } from "../owners-table";
import { adminContext, sp, type SearchParams } from "@/lib/page";

export const metadata = { title: "Tài khoản" };

const ROLE_LOOK: Record<AppRole, { icon: typeof Users; tone: TileTone; note: string }> = {
  SUPER_ADMIN: { icon: ShieldCheck, tone: "navy", note: "Vận hành nền tảng, duyệt hồ sơ" },
  OWNER: { icon: Building2, tone: "teal", note: "Toàn quyền khu trọ của mình" },
  MANAGER: { icon: ClipboardList, tone: "sky", note: "Làm thay chủ nhà ở mọi khu trọ" },
  STAFF: { icon: Wrench, tone: "amber", note: "Ghi điện nước, sửa chữa ở khu được giao" },
  TENANT: { icon: UserRound, tone: "green", note: "Xem hóa đơn, trả tiền, báo hỏng" },
};

const EMPLOYEE_STATUS: Record<EmployeeAccountListItem["status"], StatusMeta> = {
  active: { label: "Đang làm", tone: "success" },
  invited: { label: "Chưa nhận lời mời", tone: "warning" },
  disabled: { label: "Đã khóa", tone: "danger" },
};

export default async function AdminAccountsPage({ searchParams }: { searchParams: SearchParams }) {
  const { ds } = await adminContext();
  const showTeam = sp(await searchParams, "show") === "employees";
  const [owners, employees, counts] = await Promise.all([ds.listOwners(), ds.listEmployeeAccounts(), ds.getRoleCounts()]);
  return (
    <>
      <AdminTitle title="Tài khoản" icon={UserRound} tone="teal" sub="Người thuê chỉ hiện số lượng, thông tin của họ thuộc về chủ nhà." />
      <Stagger as="ul" className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-5" aria-label="Vai trò trên nền tảng">
        {(Object.keys(ROLE_LABEL) as AppRole[]).map((role) => {
          const look = ROLE_LOOK[role];
          return (
            <li key={role} className="flex items-start gap-3 rounded-2xl border border-border bg-surface p-4 shadow-card">
              <IconTile icon={look.icon} tone={look.tone} size="sm" />
              <span className="min-w-0">
                <span className="block text-[15px] font-bold">
                  {ROLE_LABEL[role]} <span className="tabular-nums text-muted-foreground-subtle">({counts[role] ?? 0})</span>
                </span>
                <span className="block text-[13px] text-muted-foreground-subtle">{look.note}</span>
              </span>
            </li>
          );
        })}
      </Stagger>
      <FilterChips
        label="Lọc tài khoản"
        className="mb-4"
        items={[
          { href: "/admin/accounts", label: "Chủ nhà", count: owners.length, active: !showTeam },
          { href: "/admin/accounts?show=employees", label: "Quản lý và nhân viên", count: employees.length, active: showTeam },
        ]}
      />
      <Card>
        {!showTeam ? (
          <OwnersTable owners={owners} withActions />
        ) : employees.length === 0 ? (
          <EmptyState icon={Users} title="Chưa chủ nhà nào có nhân viên" />
        ) : (
          <DataTable
            caption="Quản lý và nhân viên của các chủ nhà"
            rows={employees}
            rowKey={(e) => e.id}
            columns={[
              {
                key: "name",
                header: "Họ tên",
                primary: true,
                cell: (e) => (
                  <span>
                    <span className="block font-semibold">{e.fullName}</span>
                    <span className="block text-[13px] text-muted-foreground-subtle [overflow-wrap:anywhere]">{e.email ?? "Chưa có email"}</span>
                  </span>
                ),
              },
              { key: "role", header: "Vai trò", cell: (e) => ROLE_LABEL[e.role] },
              { key: "owner", header: "Làm cho", cell: (e) => <span className="font-semibold">{e.ownerName}</span> },
              { key: "scope", header: "Phạm vi", cell: (e) => (e.role === "MANAGER" ? `Mọi khu (${e.propertyCount})` : `${e.propertyCount} khu được giao`) },
              { key: "status", header: "Trạng thái", cell: (e) => <StatusBadge status={e.status} map={EMPLOYEE_STATUS} /> },
              { key: "created", header: "Ngày thêm", hideOnMobile: true, cell: (e) => formatDate(e.createdAt) },
            ]}
          />
        )}
      </Card>
    </>
  );
}
