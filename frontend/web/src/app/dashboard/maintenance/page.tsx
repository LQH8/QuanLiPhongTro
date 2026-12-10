import { Wrench } from "lucide-react";
import { MAINTENANCE_STATUSES, type MaintenanceStatus } from "@smarthost/types";
import { can, formatRelative, formatVND, MAINTENANCE_CATEGORY_LABEL, MAINTENANCE_PRIORITY, MAINTENANCE_STATUS } from "@smarthost/shared";
import { Card } from "@/components/ui/card";
import { IconTile } from "@/components/ui/icon-tile";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState } from "@/components/ui/states";
import { StatusBadge } from "@/components/ui/badge";
import { CreateMaintenanceRequestDialog, UpdateMaintenanceDialog } from "@/components/forms/operations-forms";
import { FilterChips } from "@/components/owner/filter-chips";
import { RoomChip } from "@/components/owner/room-chip";
import { Stagger } from "@/components/motion/stagger";
import { ownerContext, sp, type SearchParams } from "@/lib/page";

export const metadata = { title: "Sửa chữa" };

export default async function MaintenancePage({ searchParams }: { searchParams: SearchParams }) {
  const { user, ds, ownerId } = await ownerContext("maintenance.view");
  const params = await searchParams;
  const raw = sp(params, "status");
  const status = raw && (MAINTENANCE_STATUSES as readonly string[]).includes(raw) ? (raw as MaintenanceStatus) : undefined;
  const canManage = can(user.roles, "maintenance.manage");
  const [all, employees, rooms] = await Promise.all([
    ds.listMaintenanceRequests(ownerId),
    canManage ? ds.listEmployees(ownerId) : Promise.resolve([]),
    canManage ? ds.listRooms(ownerId) : Promise.resolve([]),
  ]);
  const requests = status ? all.filter((m) => m.status === status) : all;
  const activeEmployees = employees.filter((e) => e.status === "active").map((e) => ({ id: e.id, name: e.full_name }));
  const createBtn = canManage && rooms.length ? <CreateMaintenanceRequestDialog rooms={rooms.map((r) => ({ id: r.id, label: `${r.code} · ${r.buildingName}` }))} /> : null;
  return (
    <>
      <PageHeader title="Sửa chữa" actions={createBtn} />
      <FilterChips
        label="Lọc theo trạng thái"
        className="mb-4"
        items={[
          { href: "/dashboard/maintenance", label: "Tất cả", count: all.length, active: !status },
          ...MAINTENANCE_STATUSES.filter((s) => s === status || all.some((m) => m.status === s)).map((s) => ({
            href: `/dashboard/maintenance?status=${s}`,
            label: MAINTENANCE_STATUS[s].label,
            count: all.filter((m) => m.status === s).length,
            active: status === s,
          })),
        ]}
      />
      {requests.length === 0 ? (
        <Card>
          <EmptyState icon={Wrench} title="Không có việc sửa chữa" />
        </Card>
      ) : (
        <Stagger as="ul" className="grid gap-3 lg:grid-cols-2">
          {requests.map((m) => {
            const done = ["resolved", "closed", "cancelled"].includes(m.status);
            return (
              <li key={m.id}>
                <Card className="flex h-full flex-col gap-3 p-4">
                  <div className="flex items-start gap-3">
                    <IconTile icon={Wrench} tone={done ? "gray" : "red"} />
                    <div className="min-w-0 flex-1">
                      <p className="text-[17px] font-semibold leading-snug">{m.title}</p>
                      <p className="mt-0.5 text-[13px] text-muted-foreground-subtle">
                        {MAINTENANCE_CATEGORY_LABEL[m.category]} · {formatRelative(m.created_at)}
                      </p>
                    </div>
                    <RoomChip code={m.roomCode} tone="gray" className="h-10 min-w-12 text-sm" />
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge status={m.status} map={MAINTENANCE_STATUS} />
                    <StatusBadge status={m.priority} map={MAINTENANCE_PRIORITY} />
                  </div>
                  <div className="mt-auto flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3 text-[15px]">
                    <span className="min-w-0 text-muted-foreground-subtle">
                      {m.tenantName ? <span className="text-foreground">{m.tenantName}</span> : null}
                      {m.tenantName ? " · " : ""}
                      {m.assigneeName ? `Thợ: ${m.assigneeName}` : "Chưa giao"}
                      {m.cost_amount ? <span className="font-semibold tabular-nums text-foreground"> · {formatVND(m.cost_amount)}</span> : null}
                    </span>
                    {canManage && !["closed", "cancelled"].includes(m.status) ? (
                      <UpdateMaintenanceDialog requestId={m.id} currentStatus={m.status} employees={activeEmployees} />
                    ) : null}
                  </div>
                </Card>
              </li>
            );
          })}
        </Stagger>
      )}
    </>
  );
}
