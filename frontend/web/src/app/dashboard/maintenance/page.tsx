import Link from "next/link";
import { CircleCheck, Hammer, UserRound, Wrench } from "lucide-react";
import { MAINTENANCE_CATEGORIES, MAINTENANCE_STATUSES, type MaintenanceCategory, type MaintenanceStatus } from "@smarthost/types";
import { can, formatRelative, formatVND, MAINTENANCE_CATEGORY_LABEL, MAINTENANCE_PRIORITY, MAINTENANCE_STATUS } from "@smarthost/shared";
import { Card } from "@/components/ui/card";
import { IconTile } from "@/components/ui/icon-tile";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState } from "@/components/ui/states";
import { StatusBadge } from "@/components/ui/badge";
import { CreateMaintenanceRequestDialog, UpdateMaintenanceDialog } from "@/components/forms/operations-forms";
import { FilterChips } from "@/components/owner/filter-chips";
import { MAINTENANCE_CATEGORY_LOOK } from "@/components/owner/maintenance-category";
import { RoomChip } from "@/components/owner/room-chip";
import { Stagger } from "@/components/motion/stagger";
import { RepairPhotos } from "@/components/shared/repair-photos";
import { repairPhotoUrls } from "@/lib/server/repair-photos";
import { ownerContext, sp, type SearchParams } from "@/lib/page";
import { cn } from "@/lib/utils";

export const metadata = { title: "Sửa chữa" };

const OPEN = new Set<MaintenanceStatus>(["open", "assigned", "in_progress"]);

export default async function MaintenancePage({ searchParams }: { searchParams: SearchParams }) {
  const { user, ds, ownerId } = await ownerContext("maintenance.view");
  const params = await searchParams;
  const raw = sp(params, "status");
  const status = raw && (MAINTENANCE_STATUSES as readonly string[]).includes(raw) ? (raw as MaintenanceStatus) : undefined;
  const rawCat = sp(params, "category");
  const category = rawCat && (MAINTENANCE_CATEGORIES as readonly string[]).includes(rawCat) ? (rawCat as MaintenanceCategory) : undefined;
  const canManage = can(user.roles, "maintenance.manage");
  const [all, employees, rooms] = await Promise.all([
    ds.listMaintenanceRequests(ownerId),
    canManage ? ds.listEmployees(ownerId) : Promise.resolve([]),
    canManage ? ds.listRooms(ownerId) : Promise.resolve([]),
  ]);
  const inCategory = category ? all.filter((m) => m.category === category) : all;
  const requests = status ? inCategory.filter((m) => m.status === status) : inCategory;
  const photoUrls = await repairPhotoUrls(requests);
  // only people who can see that room (the database refuses others): managers, and staff given its property
  const propertyOf = new Map(rooms.map((r) => [r.id, r.property_id]));
  const assignable = (roomId: string) =>
    employees
      .filter((e) => e.status === "active" && (e.role === "MANAGER" || e.assignments.some((a) => a.propertyId === propertyOf.get(roomId))))
      .map((e) => ({ id: e.id, name: e.full_name }));
  const createBtn = canManage && rooms.length ? <CreateMaintenanceRequestDialog rooms={rooms.map((r) => ({ id: r.id, label: `${r.code} · ${r.buildingName}`, ownerId }))} /> : null;
  const href = (next: { status?: string; category?: string }) => {
    const p = new URLSearchParams();
    const s = "status" in next ? next.status : status;
    const c = "category" in next ? next.category : category;
    if (s) p.set("status", s);
    if (c) p.set("category", c);
    const str = p.toString();
    return str ? `/dashboard/maintenance?${str}` : "/dashboard/maintenance";
  };
  const openCount = all.filter((m) => OPEN.has(m.status)).length;
  const urgent = all.filter((m) => OPEN.has(m.status) && (m.priority === "urgent" || m.priority === "high")).length;
  const doneCount = all.filter((m) => m.status === "resolved" || m.status === "closed").length;

  return (
    <>
      <PageHeader
        title="Sửa chữa"
        eyebrow={`${openCount} việc đang mở${urgent ? ` · ${urgent} việc gấp` : ""} · ${doneCount} việc đã xong`}
        actions={createBtn}
      />

      {/* Six repair categories: colour + icon + word; tap to filter */}
      <nav aria-label="Lọc theo loại sự cố" className="mb-4 grid grid-cols-3 gap-2 sm:grid-cols-6">
        {MAINTENANCE_CATEGORIES.map((c) => {
          const look = MAINTENANCE_CATEGORY_LOOK[c];
          const count = all.filter((m) => m.category === c && OPEN.has(m.status)).length;
          const active = category === c;
          return (
            <Link
              key={c}
              href={href({ category: active ? undefined : c })}
              aria-current={active ? "page" : undefined}
              className={cn(
                "motion-press group relative flex min-h-24 flex-col items-center justify-center gap-1.5 rounded-2xl border px-1 py-3 text-center transition-[box-shadow,translate]",
                active ? "border-secondary bg-secondary-soft ring-2 ring-secondary/30" : "border-border bg-surface shadow-card hover:-translate-y-0.5 hover:shadow-lift",
              )}
            >
              <IconTile icon={look.icon} tone={look.tone} className="transition-transform group-hover:scale-110" />
              <span className="text-[13px] font-semibold leading-tight">{MAINTENANCE_CATEGORY_LABEL[c]}</span>
              {count ? (
                <span className="absolute right-2 top-2 grid min-w-5 place-items-center rounded-full bg-danger px-1 text-[11px] font-bold leading-5 text-danger-foreground">
                  {count}
                  <span className="sr-only"> việc đang mở</span>
                </span>
              ) : null}
            </Link>
          );
        })}
      </nav>

      <FilterChips
        label="Lọc theo trạng thái"
        className="mb-4"
        items={[
          { href: href({ status: undefined }), label: "Tất cả", count: inCategory.length, active: !status },
          ...MAINTENANCE_STATUSES.filter((s) => s === status || inCategory.some((m) => m.status === s)).map((s) => ({
            href: href({ status: s }),
            label: MAINTENANCE_STATUS[s].label,
            count: inCategory.filter((m) => m.status === s).length,
            active: status === s,
          })),
        ]}
      />
      {requests.length === 0 ? (
        <Card>
          <EmptyState
            icon={CircleCheck}
            title={status || category ? "Không có việc nào khớp bộ lọc" : "Không có việc sửa chữa"}
            description={status || category ? "Bỏ bớt bộ lọc để xem các việc khác." : "Yêu cầu từ người thuê sẽ hiện ở đây."}
          />
        </Card>
      ) : (
        <Stagger as="ul" className="grid gap-3 lg:grid-cols-2">
          {requests.map((m) => {
            const done = ["resolved", "closed", "cancelled"].includes(m.status);
            const look = MAINTENANCE_CATEGORY_LOOK[m.category];
            const hot = !done && (m.priority === "urgent" || m.priority === "high");
            return (
              <li key={m.id}>
                <Card interactive accent={hot ? "danger" : undefined} className={cn("flex h-full flex-col gap-3 p-4", hot && "pt-5", done && "bg-surface-muted/40")}>
                  <div className="flex items-start gap-3">
                    <IconTile icon={look.icon} tone={done ? "gray" : look.tone} />
                    <div className="min-w-0 flex-1">
                      <p className={cn("text-[17px] font-semibold leading-snug", done && "text-muted-foreground-subtle")}>{m.title}</p>
                      <p className="mt-0.5 text-[13px] text-muted-foreground-subtle">
                        {MAINTENANCE_CATEGORY_LABEL[m.category]} · {formatRelative(m.created_at)}
                      </p>
                    </div>
                    <RoomChip code={m.roomCode} tone="gray" className="h-10 min-w-12 text-sm" />
                  </div>
                  {m.description ? <p className="line-clamp-2 text-[15px] text-muted-foreground-subtle">{m.description}</p> : null}
                  <RepairPhotos paths={m.photo_paths} urls={photoUrls} title={m.title} />
                  {m.resolution_note ? (
                    <p className="whitespace-pre-line rounded-xl bg-surface-muted px-3 py-2 text-[14px]">
                      <span className="font-semibold">Ghi chú:</span> {m.resolution_note}
                    </p>
                  ) : null}
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge status={m.status} map={MAINTENANCE_STATUS} />
                    <StatusBadge status={m.priority} map={MAINTENANCE_PRIORITY} />
                  </div>
                  <div className="mt-auto flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3 text-[14px]">
                    <span className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-muted-foreground-subtle">
                      {m.tenantName ? (
                        <span className="inline-flex items-center gap-1 text-foreground">
                          <UserRound className="size-4" aria-hidden /> {m.tenantName}
                        </span>
                      ) : null}
                      <span className="inline-flex items-center gap-1">
                        <Hammer className="size-4" aria-hidden /> {m.assigneeName ?? (m.assigned_employee_id ? "Đã có người nhận" : "Chưa giao")}
                      </span>
                      {m.cost_amount ? <span className="font-semibold tabular-nums text-foreground">{formatVND(m.cost_amount)}</span> : null}
                    </span>
                    {canManage && !["closed", "cancelled"].includes(m.status) ? (
                      <UpdateMaintenanceDialog
                        requestId={m.id}
                        current={{
                          status: m.status,
                          assigneeId: m.assigned_employee_id,
                          assigneeName: m.assigneeName ?? null,
                          costAmount: m.cost_amount === null ? null : Number(m.cost_amount),
                          note: m.resolution_note ?? null,
                        }}
                        employees={assignable(m.room_id)}
                      />
                    ) : null}
                  </div>
                </Card>
              </li>
            );
          })}
        </Stagger>
      )}
      {!canManage ? (
        <p className="mt-4 flex items-center gap-2 text-[14px] text-muted-foreground-subtle">
          <Wrench className="size-4" aria-hidden /> Bạn đang xem ở chế độ chỉ đọc.
        </p>
      ) : null}
    </>
  );
}
