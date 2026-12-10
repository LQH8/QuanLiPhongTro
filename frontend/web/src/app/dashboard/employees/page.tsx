import { UserCog } from "lucide-react";
import { EMPLOYEE_STATUS, formatDate, ROLE_LABEL } from "@smarthost/shared";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState } from "@/components/ui/states";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Avatar } from "@/components/ui/avatar";
import { DataTable } from "@/components/ui/table";
import { InviteEmployeeDialog } from "@/components/forms/people-forms";
import { ownerContext } from "@/lib/page";

export const metadata = { title: "Nhân viên" };

export default async function EmployeesPage() {
  const { ds, ownerId } = await ownerContext("employee.manage");
  const [employees, properties] = await Promise.all([ds.listEmployees(ownerId), ds.listProperties(ownerId)]);
  const inviteBtn = properties.length ? <InviteEmployeeDialog properties={properties.map((p) => ({ id: p.id, name: p.name }))} /> : null;
  return (
    <>
      <PageHeader title="Nhân viên" actions={inviteBtn} />
      <Card>
        {employees.length === 0 ? (
          <EmptyState icon={UserCog} title="Chưa có nhân viên" action={inviteBtn} />
        ) : (
          <DataTable
            caption="Danh sách nhân viên"
            rows={employees}
            rowKey={(e) => e.id}
            columns={[
              { key: "name", header: "Nhân viên", primary: true, cell: (e) => <span className="flex items-center gap-2.5"><Avatar name={e.full_name} className="size-10 text-sm" /><span><span className="font-medium">{e.full_name}</span><span className="block text-[13px] text-muted-foreground-subtle">{e.email}</span></span></span> },
              { key: "role", header: "Vai trò", cell: (e) => <Badge tone={e.role === "MANAGER" ? "info" : "neutral"}>{ROLE_LABEL[e.role]}</Badge> },
              { key: "scope", header: "Phân công", cell: (e) => e.assignments.map((a) => a.propertyName + (a.buildingName ? ` · ${a.buildingName}` : "")).join(", ") || "—" },
              { key: "joined", header: "Tham gia", hideOnMobile: true, cell: (e) => (e.joined_at ? formatDate(e.joined_at) : "Chưa nhận lời mời") },
              { key: "status", header: "Trạng thái", cell: (e) => <StatusBadge status={e.status} map={EMPLOYEE_STATUS} /> },
            ]}
          />
        )}
      </Card>
    </>
  );
}
